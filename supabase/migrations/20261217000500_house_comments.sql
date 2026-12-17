-- Dream House comments: a little thread per house, optionally pinned to one
-- thing in it (a wall, a sofa, a room). Writes go through RPCs, like the rest.
-- Either partner can mark a comment done; only its author can delete it.

alter table public.house_comments add column resolved_at timestamptz;
alter table public.house_comments add column resolved_by uuid references auth.users(id) on delete set null;

drop policy "add comment" on public.house_comments;
drop policy "author removes comment" on public.house_comments;
revoke insert, update, delete on public.house_comments from authenticated, anon;

create or replace function public.add_house_comment(p_project uuid, p_entity text, p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_couple uuid := public.my_couple_id();
  v_body text := btrim(coalesce(p_body, ''));
  v_entity text := nullif(btrim(coalesce(p_entity, '')), '');
  v_id uuid;
begin
  if v_couple is null then raise exception 'not_paired' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.house_projects where id = p_project and couple_id = v_couple) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if char_length(v_body) not between 1 and 1000 or char_length(coalesce(v_entity, '')) > 64 then
    raise exception 'invalid_comment' using errcode = 'P0001';
  end if;
  if (select count(*) from public.house_comments where author_id = auth.uid() and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'slow_down' using errcode = 'P0001';
  end if;
  insert into public.house_comments(project_id, couple_id, author_id, entity_id, body)
  values (p_project, v_couple, auth.uid(), v_entity, v_body) returning id into v_id;
  return v_id;
end $$;

create or replace function public.resolve_house_comment(p_id uuid, p_done boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.my_couple_id() is null then raise exception 'not_paired' using errcode = 'P0001'; end if;
  update public.house_comments
  set resolved_at = case when p_done then coalesce(resolved_at, now()) end,
      resolved_by = case when p_done then coalesce(resolved_by, auth.uid()) end
  where id = p_id and couple_id = public.my_couple_id();
  if not found then raise exception 'not_allowed' using errcode = 'P0001'; end if;
end $$;

create or replace function public.delete_house_comment(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.my_couple_id() is null then raise exception 'not_paired' using errcode = 'P0001'; end if;
  delete from public.house_comments where id = p_id and couple_id = public.my_couple_id() and author_id = auth.uid();
  if not found then raise exception 'not_allowed' using errcode = 'P0001'; end if;
end $$;

revoke all on function public.add_house_comment(uuid, text, text) from public, anon;
revoke all on function public.resolve_house_comment(uuid, boolean) from public, anon;
revoke all on function public.delete_house_comment(uuid) from public, anon;
grant execute on function public.add_house_comment(uuid, text, text) to authenticated;
grant execute on function public.resolve_house_comment(uuid, boolean) to authenticated;
grant execute on function public.delete_house_comment(uuid) to authenticated;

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
                      from public.parallel_entries e left join public.parallel_answers a on a.entry_id = e.id),
    -- My hearts, and my partner's only where they are matches.
    'date_likes', (select coalesce(jsonb_agg(d), '[]') from public.date_likes d),
    'planned_dates', (select coalesce(jsonb_agg(d order by d.created_at), '[]') from public.planned_dates d),
    'future_items', (select coalesce(jsonb_agg(f order by f.created_at), '[]') from public.future_items f),
    'future_steps', (select coalesce(jsonb_agg(s order by s.created_at), '[]') from public.future_steps s),
    'trackers', (select coalesce(jsonb_agg(t order by t.created_at), '[]') from public.trackers t),
    'house_comments', (select coalesce(jsonb_agg(c order by c.created_at), '[]') from public.house_comments c)
  );
end $$;
