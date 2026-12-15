-- USVERSE · Our Dream House: authoritative collaborative project state.
--
-- The project document is a flat map  entityId -> entity  (walls, openings,
-- items, rooms, levels, roofs, areas, meta). Clients never write it
-- directly: they submit *batches* of operations through submit_house_ops().
-- The function locks the project row, so batches are applied one at a time
-- and receive a gapless, commit-ordered revision number.
--
-- Conflict rule (predictable, never silent): every entity field remembers
-- the revision and author of its last change. An operation carries the
-- revision its author had seen (base). If a field it touches was changed by
-- the *other* partner after base, the whole batch is rejected with the list
-- of conflicting fields; nothing is applied and the client shows feedback
-- and rebases onto the newer state. Concurrent edits of *different* fields
-- or different entities both succeed.

create table public.house_projects (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  style text check (char_length(style) <= 40),
  favorite boolean not null default false,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  doc jsonb not null default '{}'::jsonb,
  field_revs jsonb not null default '{}'::jsonb,
  rev bigint not null default 0,
  schema_version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index house_projects_couple_idx on public.house_projects(couple_id, updated_at desc);

create table public.house_ops (
  project_id uuid not null references public.house_projects(id) on delete cascade,
  rev bigint not null,
  couple_id uuid not null references public.couples(id) on delete cascade,
  batch_id uuid not null,
  author_id uuid references auth.users(id) on delete set null,
  ops jsonb not null,
  label text check (char_length(label) <= 80),
  created_at timestamptz not null default now(),
  primary key (project_id, rev),
  unique (project_id, batch_id)
);

create table public.house_versions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.house_projects(id) on delete cascade,
  couple_id uuid not null references public.couples(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  rev bigint not null,
  doc jsonb not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index house_versions_project_idx on public.house_versions(project_id, created_at desc);

create table public.house_comments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.house_projects(id) on delete cascade,
  couple_id uuid not null references public.couples(id) on delete cascade,
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  entity_id text check (char_length(entity_id) <= 64),
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index house_comments_project_idx on public.house_comments(project_id, created_at);

alter table public.house_projects enable row level security;
alter table public.house_ops enable row level security;
alter table public.house_versions enable row level security;
alter table public.house_comments enable row level security;

create policy "couple reads projects" on public.house_projects for select to authenticated
  using (couple_id = (select public.my_couple_id()));
create policy "couple creates projects" on public.house_projects for insert to authenticated
  with check (couple_id = (select public.my_couple_id()));
create policy "couple renames projects" on public.house_projects for update to authenticated
  using (couple_id = (select public.my_couple_id()))
  with check (couple_id = (select public.my_couple_id()));
create policy "couple deletes projects" on public.house_projects for delete to authenticated
  using (couple_id = (select public.my_couple_id()));
revoke insert, update on public.house_projects from authenticated;
grant insert (id, couple_id, name, style) on public.house_projects to authenticated;
grant update (name, style, favorite) on public.house_projects to authenticated;

create policy "couple reads ops" on public.house_ops for select to authenticated
  using (couple_id = (select public.my_couple_id()));
create policy "couple reads versions" on public.house_versions for select to authenticated
  using (couple_id = (select public.my_couple_id()));
create policy "couple deletes versions" on public.house_versions for delete to authenticated
  using (couple_id = (select public.my_couple_id()));
create policy "couple comments" on public.house_comments for select to authenticated
  using (couple_id = (select public.my_couple_id()));
create policy "add comment" on public.house_comments for insert to authenticated
  with check (couple_id = (select public.my_couple_id()) and author_id = (select auth.uid()));
create policy "author removes comment" on public.house_comments for delete to authenticated
  using (author_id = (select auth.uid()));

create or replace function public.submit_house_ops(
  p_project uuid, p_batch uuid, p_ops jsonb, p_label text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_proj public.house_projects;
  v_me text := auth.uid()::text;
  v_doc jsonb; v_revs jsonb; v_rev bigint;
  v_op jsonb; v_kind text; v_id text; v_base bigint; v_field text; v_type text;
  v_frev jsonb; v_conflicts jsonb := '[]'::jsonb; v_existing bigint;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into v_proj from public.house_projects where id = p_project for update;
  if not found or v_proj.couple_id is distinct from public.my_couple_id() then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  select rev into v_existing from public.house_ops where project_id = p_project and batch_id = p_batch;
  if found then
    return jsonb_build_object('status', 'duplicate', 'rev', v_existing);
  end if;

  if jsonb_typeof(p_ops) <> 'array' or jsonb_array_length(p_ops) = 0 or jsonb_array_length(p_ops) > 800 then
    raise exception 'invalid_ops' using errcode = '22023';
  end if;

  v_doc := v_proj.doc; v_revs := v_proj.field_revs; v_rev := v_proj.rev + 1;

  for v_op in select value from jsonb_array_elements(p_ops) loop
    v_kind := v_op->>'k';
    v_id := v_op->>'id';
    v_base := coalesce((v_op->>'base')::bigint, 0);
    if v_id is null or char_length(v_id) > 64 then raise exception 'invalid_op' using errcode = '22023'; end if;

    if v_kind = 'create' then
      v_type := v_op->'data'->>'type';
      if jsonb_typeof(v_op->'data') <> 'object' or v_type is null or v_type not in
         ('level', 'wall', 'opening', 'item', 'room', 'roof', 'area', 'stair', 'meta', 'bookmark') then
        raise exception 'invalid_entity' using errcode = '22023';
      end if;
      if v_doc ? v_id then
        v_conflicts := v_conflicts || jsonb_build_object('id', v_id, 'reason', 'exists');
        continue;
      end if;
      v_doc := jsonb_set(v_doc, array[v_id], v_op->'data', true);
      v_revs := jsonb_set(v_revs, array[v_id], jsonb_build_object('_', jsonb_build_array(v_rev, v_me)), true);

    elsif v_kind = 'update' then
      if jsonb_typeof(v_op->'patch') <> 'object' then raise exception 'invalid_op' using errcode = '22023'; end if;
      if not (v_doc ? v_id) then
        v_conflicts := v_conflicts || jsonb_build_object('id', v_id, 'reason', 'missing');
        continue;
      end if;
      for v_field in select jsonb_object_keys(v_op->'patch') loop
        if v_field = 'type' then raise exception 'invalid_op' using errcode = '22023'; end if;
        v_frev := v_revs->v_id->v_field;
        if v_frev is not null and (v_frev->>0)::bigint > v_base and v_frev->>1 <> v_me then
          v_conflicts := v_conflicts || jsonb_build_object('id', v_id, 'field', v_field,
            'reason', 'modified', 'by', v_frev->>1, 'rev', (v_frev->>0)::bigint);
        end if;
      end loop;
      v_doc := jsonb_set(v_doc, array[v_id], (v_doc->v_id) || (v_op->'patch'));
      for v_field in select jsonb_object_keys(v_op->'patch') loop
        v_revs := jsonb_set(v_revs, array[v_id, v_field], jsonb_build_array(v_rev, v_me), true);
      end loop;

    elsif v_kind = 'delete' then
      if not (v_doc ? v_id) then continue; end if;   -- already gone: idempotent
      for v_field in select jsonb_object_keys(coalesce(v_revs->v_id, '{}'::jsonb)) loop
        v_frev := v_revs->v_id->v_field;
        if (v_frev->>0)::bigint > v_base and v_frev->>1 <> v_me then
          v_conflicts := v_conflicts || jsonb_build_object('id', v_id, 'field', v_field,
            'reason', 'modified', 'by', v_frev->>1, 'rev', (v_frev->>0)::bigint);
        end if;
      end loop;
      v_doc := v_doc - v_id;
      v_revs := v_revs - v_id;
    else
      raise exception 'invalid_op' using errcode = '22023';
    end if;
  end loop;

  if jsonb_array_length(v_conflicts) > 0 then
    return jsonb_build_object('status', 'conflict', 'rev', v_proj.rev, 'conflicts', v_conflicts);
  end if;

  if pg_column_size(v_doc) > 4 * 1024 * 1024 then
    raise exception 'project_too_large' using errcode = '54000';
  end if;

  update public.house_projects
     set doc = v_doc, field_revs = v_revs, rev = v_rev, updated_at = now()
   where id = p_project;
  insert into public.house_ops(project_id, rev, couple_id, batch_id, author_id, ops, label)
    values (p_project, v_rev, v_proj.couple_id, p_batch, auth.uid(), p_ops, left(p_label, 80));
  if v_rev % 10 = 0 then perform public.add_sparks(v_proj.couple_id, 1); end if;
  return jsonb_build_object('status', 'ok', 'rev', v_rev);
end $$;

create or replace function public.save_house_version(p_project uuid, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_proj public.house_projects; v_id uuid;
begin
  select * into v_proj from public.house_projects where id = p_project;
  if not found or v_proj.couple_id is distinct from public.my_couple_id() then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  insert into public.house_versions(project_id, couple_id, name, rev, doc, created_by)
    values (p_project, v_proj.couple_id, left(coalesce(nullif(trim(p_name), ''), 'Version'), 80),
            v_proj.rev, v_proj.doc, auth.uid())
    returning id into v_id;
  return v_id;
end $$;

-- Compact the op log: keep the latest 2000 batches per project (the
-- document itself is always complete; old ops only serve catch-up).
create or replace function public.trim_house_ops(p_project uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.house_ops
   where project_id = p_project and couple_id = public.my_couple_id()
     and rev < (select rev - 2000 from public.house_projects where id = p_project);
$$;

-- ───────────────────────────────── realtime
alter publication supabase_realtime add table
  public.house_ops, public.house_comments, public.memory_folders, public.memory_items,
  public.nudges, public.mood_checkins, public.invitations, public.couple_world,
  public.house_projects, public.couple_events;

-- Private broadcast/presence channels are named  couple:<couple_id>:<scope>
create policy "couple channel read" on realtime.messages for select to authenticated
  using (split_part((select realtime.topic()), ':', 1) = 'couple'
         and split_part((select realtime.topic()), ':', 2) = (select public.my_couple_id())::text);
create policy "couple channel write" on realtime.messages for insert to authenticated
  with check (split_part((select realtime.topic()), ':', 1) = 'couple'
              and split_part((select realtime.topic()), ':', 2) = (select public.my_couple_id())::text);

-- ───────────────────────────────── data export (everything the caller may see)
create or replace function public.export_my_data() returns jsonb
language plpgsql stable security invoker set search_path = public as $$
begin
  return jsonb_build_object(
    'exported_at', now(),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = auth.uid()),
    'private_notes', (select coalesce(jsonb_agg(n), '[]') from public.private_notes n),
    'reminders', (select to_jsonb(r) from public.memory_reminders r where r.user_id = auth.uid()),
    'checkins', (select coalesce(jsonb_agg(c), '[]') from public.mood_checkins c where c.user_id = auth.uid()),
    'couple', (select to_jsonb(c) from public.couples c),
    'partner', (select to_jsonb(p) from public.profiles p where p.id <> auth.uid()),
    'world', (select to_jsonb(w) from public.couple_world w),
    'memory_folders', (select coalesce(jsonb_agg(f), '[]') from public.memory_folders f),
    'memory_items', (select coalesce(jsonb_agg(i), '[]') from public.memory_items i),
    'events', (select coalesce(jsonb_agg(e), '[]') from public.couple_events e),
    'house_projects', (select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'name', h.name,
        'style', h.style, 'rev', h.rev, 'doc', h.doc)), '[]') from public.house_projects h),
    'house_versions', (select coalesce(jsonb_agg(v), '[]') from public.house_versions v),
    'nudges', (select coalesce(jsonb_agg(n), '[]') from public.nudges n)
  );
end $$;
