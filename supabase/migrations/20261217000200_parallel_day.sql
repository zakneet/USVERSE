-- Parallel Day: both partners get the same small mission each day and do it in
-- their own day, each in their own time zone. An entry (who answered which day)
-- is visible to both, so each knows the other has done it. The answer itself
-- stays sealed until both have answered that day, then both see it together.

create table public.parallel_entries (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  day date not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (couple_id, day, user_id)
);
create index parallel_entries_day_idx on public.parallel_entries(couple_id, day desc);

create table public.parallel_answers (
  entry_id uuid primary key references public.parallel_entries(id) on delete cascade,
  couple_id uuid not null references public.couples(id) on delete cascade,
  day date not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text check (body is null or char_length(body) between 1 and 280),
  photo_path text check (photo_path is null or char_length(photo_path) <= 300),
  check (body is not null or photo_path is not null)
);
create index parallel_answers_photo_idx on public.parallel_answers(photo_path) where photo_path is not null;

-- True once both partners have answered this day.
create or replace function public.parallel_day_open(p_couple uuid, p_day date) returns boolean
language sql stable security definer set search_path = public as $$
  select (select count(distinct user_id) from public.parallel_entries where couple_id = p_couple and day = p_day) >= 2
$$;
revoke all on function public.parallel_day_open(uuid, date) from public, anon;
grant execute on function public.parallel_day_open(uuid, date) to authenticated;

alter table public.parallel_entries enable row level security;
alter table public.parallel_answers enable row level security;

create policy "couple sees who answered" on public.parallel_entries for select to authenticated
  using (couple_id = (select public.my_couple_id()));
create policy "answers once both answered" on public.parallel_answers for select to authenticated
  using (couple_id = (select public.my_couple_id())
    and (user_id = (select auth.uid()) or public.parallel_day_open(couple_id, day)));

revoke insert, update, delete on public.parallel_entries, public.parallel_answers from authenticated, anon;

-- ───────────────────────────────── photos
-- Parallel Day photos live at <couple>/parallel/<user>/<day>/<file> in the private
-- bucket. The partner can open them only once that day is revealed.
create or replace function public.parallel_path_open(p_name text) returns boolean
language plpgsql stable security definer set search_path = public, storage as $$
declare v_parts text[] := storage.foldername(p_name);
begin
  if v_parts[3] = (select auth.uid())::text then return true; end if;
  if coalesce(v_parts[4], '') !~ '^\d{4}-\d{2}-\d{2}$' then return false; end if;
  return public.parallel_day_open(v_parts[1]::uuid, v_parts[4]::date);
exception when others then
  return false;
end $$;
revoke all on function public.parallel_path_open(text) from public, anon;
grant execute on function public.parallel_path_open(text) to authenticated;

drop policy "couple reads media" on storage.objects;
create policy "couple reads media" on storage.objects for select to authenticated
  using (bucket_id = 'memories'
    and (storage.foldername(name))[1] = (select public.my_couple_id())::text
    and (case (storage.foldername(name))[2]
           when 'private' then (storage.foldername(name))[3] = (select auth.uid())::text
           when 'parallel' then public.parallel_path_open(name)
           else true end));

drop policy "couple uploads media" on storage.objects;
create policy "couple uploads media" on storage.objects for insert to authenticated
  with check (bucket_id = 'memories'
    and (storage.foldername(name))[1] = (select public.my_couple_id())::text
    and ((storage.foldername(name))[2] not in ('private', 'parallel')
         or (storage.foldername(name))[3] = (select auth.uid())::text));

-- Parallel Day photos are referenced by answers, not memory items: keep them out
-- of the janitor's orphan list while their answer exists.
create or replace function public.my_orphaned_media() returns setof text
language sql stable security definer set search_path = public, storage as $$
  select o.name from storage.objects o
  where o.bucket_id = 'memories'
    and o.owner_id = (select auth.uid())::text
    and o.created_at < now() - interval '1 hour'
    and not exists (select 1 from public.memory_items i where i.storage_path = o.name)
    and not exists (select 1 from public.parallel_answers a where a.photo_path = o.name)
  order by o.created_at
  limit 500;
$$;

-- ───────────────────────────────── answering
-- p_day is the person's own calendar day. Today and yesterday (in their time zone)
-- are accepted, so a partner on the other side of the world can still catch up.
-- An answer can be changed until the day is revealed.
create or replace function public.answer_parallel_day(p_day date, p_body text default null, p_photo_path text default null)
returns jsonb language plpgsql security definer set search_path = public, storage as $$
declare
  v_couple uuid := public.my_couple_id();
  v_me uuid := auth.uid();
  v_tz text;
  v_today date;
  v_body text := nullif(btrim(coalesce(p_body, '')), '');
  v_photo text := nullif(p_photo_path, '');
  v_entry public.parallel_entries;
  v_open boolean;
begin
  if v_couple is null then raise exception 'not_paired' using errcode = 'P0001'; end if;
  select coalesce(timezone, 'UTC') into v_tz from public.profiles where id = v_me;
  begin
    v_today := (now() at time zone v_tz)::date;
  exception when others then
    v_today := (now() at time zone 'UTC')::date;
  end;
  if p_day is null or p_day not in (v_today, v_today - 1) then
    raise exception 'invalid_day' using errcode = 'P0001';
  end if;
  if (v_body is null and v_photo is null) or char_length(coalesce(v_body, '')) > 280 then
    raise exception 'invalid_answer' using errcode = 'P0001';
  end if;
  if v_photo is not null and (
       v_photo not like v_couple::text || '/parallel/' || v_me::text || '/' || p_day::text || '/%'
       or not exists (select 1 from storage.objects o where o.bucket_id = 'memories' and o.name = v_photo and o.owner_id = v_me::text)) then
    raise exception 'invalid_answer' using errcode = 'P0001';
  end if;
  if public.parallel_day_open(v_couple, p_day) then
    raise exception 'already_revealed' using errcode = 'P0001';
  end if;

  select * into v_entry from public.parallel_entries where couple_id = v_couple and day = p_day and user_id = v_me for update;
  if found then
    if v_entry.updated_at > now() - interval '2 seconds' then raise exception 'slow_down' using errcode = 'P0001'; end if;
    update public.parallel_entries set updated_at = now() where id = v_entry.id;
    update public.parallel_answers set body = v_body, photo_path = v_photo where entry_id = v_entry.id;
  else
    insert into public.parallel_entries(couple_id, day, user_id) values (v_couple, p_day, v_me) returning * into v_entry;
    insert into public.parallel_answers(entry_id, couple_id, day, user_id, body, photo_path)
    values (v_entry.id, v_couple, p_day, v_me, v_body, v_photo);
  end if;

  v_open := public.parallel_day_open(v_couple, p_day);
  if v_open then perform public.add_sparks(v_couple, 4); end if;
  return jsonb_build_object('revealed', v_open);
end $$;

revoke all on function public.answer_parallel_day(date, text, text) from public, anon;
grant execute on function public.answer_parallel_day(date, text, text) to authenticated;

alter publication supabase_realtime add table public.parallel_entries;

-- ───────────────────────────────── export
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
    'nudges', (select coalesce(jsonb_agg(n), '[]') from public.nudges n),
    'game_sessions', (select coalesce(jsonb_agg(g), '[]') from public.game_sessions g),
    'game_moves', (select coalesce(jsonb_agg(m), '[]') from public.game_moves m),
    -- Capsules that have not opened yet appear without their words.
    'letters', (select coalesce(jsonb_agg(to_jsonb(l) || jsonb_build_object('body', b.body) order by l.created_at), '[]')
                from public.letters l left join public.letter_bodies b on b.letter_id = l.id),
    -- A partner's answer appears only for days both of you answered.
    'parallel_days', (select coalesce(jsonb_agg(jsonb_build_object('day', e.day, 'user_id', e.user_id, 'answered_at', e.updated_at,
                        'body', a.body, 'photo_path', a.photo_path) order by e.day, e.created_at), '[]')
                      from public.parallel_entries e left join public.parallel_answers a on a.entry_id = e.id)
  );
end $$;
