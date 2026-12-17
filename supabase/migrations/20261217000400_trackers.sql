-- Shared counters ("trackers"): little tallies both partners can tap, like films
-- watched together or sushi nights. Both partners have the same powers.

create table public.trackers (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  title text not null check (char_length(title) between 1 and 40),
  emoji text not null default '✨' check (char_length(emoji) between 1 and 16),
  count int not null default 0 check (count between 0 and 1000000),
  last_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index trackers_couple_idx on public.trackers(couple_id, created_at);
alter table public.trackers enable row level security;
create policy "couple sees its counters" on public.trackers for select to authenticated
  using (couple_id = (select public.my_couple_id()));
revoke insert, update, delete on public.trackers from authenticated, anon;

create or replace function public.save_tracker(p_id uuid, p_title text, p_emoji text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_couple uuid := public.my_couple_id();
  v_title text := btrim(coalesce(p_title, ''));
  v_emoji text := btrim(coalesce(p_emoji, ''));
  v_id uuid;
begin
  if v_couple is null then raise exception 'not_paired' using errcode = 'P0001'; end if;
  if char_length(v_title) not between 1 and 40 or char_length(v_emoji) not between 1 and 16 then
    raise exception 'invalid_counter' using errcode = 'P0001';
  end if;
  if p_id is null then
    if (select count(*) from public.trackers where couple_id = v_couple) >= 30 then raise exception 'slow_down' using errcode = 'P0001'; end if;
    insert into public.trackers(couple_id, created_by, title, emoji) values (v_couple, auth.uid(), v_title, v_emoji) returning id into v_id;
  else
    update public.trackers set title = v_title, emoji = v_emoji, updated_at = now() where id = p_id and couple_id = v_couple returning id into v_id;
    if v_id is null then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  end if;
  return v_id;
end $$;

-- +1 or -1; never below zero.
create or replace function public.bump_tracker(p_id uuid, p_delta int) returns int
language plpgsql security definer set search_path = public as $$
declare v_count int;
begin
  if public.my_couple_id() is null then raise exception 'not_paired' using errcode = 'P0001'; end if;
  if p_delta is null or p_delta not in (-1, 1) then raise exception 'invalid_counter' using errcode = 'P0001'; end if;
  update public.trackers
  set count = least(1000000, greatest(0, count + p_delta)),
      last_at = case when p_delta > 0 then now() else last_at end,
      updated_at = now()
  where id = p_id and couple_id = public.my_couple_id()
  returning count into v_count;
  if v_count is null then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  return v_count;
end $$;

create or replace function public.delete_tracker(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.my_couple_id() is null then raise exception 'not_paired' using errcode = 'P0001'; end if;
  delete from public.trackers where id = p_id and couple_id = public.my_couple_id();
  if not found then raise exception 'not_allowed' using errcode = 'P0001'; end if;
end $$;

revoke all on function public.save_tracker(uuid, text, text) from public, anon;
revoke all on function public.bump_tracker(uuid, int) from public, anon;
revoke all on function public.delete_tracker(uuid) from public, anon;
grant execute on function public.save_tracker(uuid, text, text) to authenticated;
grant execute on function public.bump_tracker(uuid, int) to authenticated;
grant execute on function public.delete_tracker(uuid) to authenticated;

alter publication supabase_realtime add table public.trackers;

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
    'trackers', (select coalesce(jsonb_agg(t order by t.created_at), '[]') from public.trackers t)
  );
end $$;
