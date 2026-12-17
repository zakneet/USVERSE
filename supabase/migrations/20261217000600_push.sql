-- Push notifications. Each device registers itself here; the `notify` Edge
-- Function sends a push to the partner's devices when something happens in the
-- shared space. A push never carries anything a partner wrote, and with
-- previews off it carries no name either.

alter table public.push_tokens drop constraint push_tokens_token_check;
alter table public.push_tokens add constraint push_tokens_token_check check (char_length(token) between 1 and 2048);
alter table public.push_tokens add column p256dh text check (char_length(p256dh) <= 200);
alter table public.push_tokens add column auth text check (char_length(auth) <= 100);
alter table public.push_tokens add column created_at timestamptz not null default now();
create index push_tokens_user_idx on public.push_tokens(user_id);
drop policy "own tokens" on public.push_tokens;
create policy "own devices" on public.push_tokens for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.push_tokens from authenticated, anon;

-- What each person wants to hear about. Everything else stays in the app.
alter table public.profiles
  add column push_love boolean not null default true,
  add column push_play boolean not null default true,
  add column push_plans boolean not null default true;
grant update (push_love, push_play, push_plans) on public.profiles to authenticated;

-- A device belongs to whoever signed in on it last.
create or replace function public.save_push_device(p_token text, p_platform text, p_p256dh text default null, p_auth text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  if p_platform is null or p_platform not in ('ios', 'android', 'web') or char_length(coalesce(p_token, '')) not between 1 and 2048 then
    raise exception 'invalid_device' using errcode = 'P0001';
  end if;
  if p_platform = 'web' and (p_token not like 'https://%' or char_length(coalesce(p_p256dh, '')) not between 80 and 200 or char_length(coalesce(p_auth, '')) not between 16 and 100) then
    raise exception 'invalid_device' using errcode = 'P0001';
  end if;
  if p_platform <> 'web' and p_token !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$' then
    raise exception 'invalid_device' using errcode = 'P0001';
  end if;
  delete from public.push_tokens where token = p_token;
  insert into public.push_tokens(token, user_id, platform, p256dh, auth)
  values (p_token, v_me, p_platform, case when p_platform = 'web' then p_p256dh end, case when p_platform = 'web' then p_auth end);
  -- Keep the ten most recent devices.
  delete from public.push_tokens where user_id = v_me and token in (
    select token from public.push_tokens where user_id = v_me order by updated_at desc offset 10);
end $$;

create or replace function public.forget_push_device(p_token text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  delete from public.push_tokens where token = p_token and user_id = auth.uid();
end $$;

revoke all on function public.save_push_device(text, text, text, text) from public, anon;
revoke all on function public.forget_push_device(text) from public, anon;
grant execute on function public.save_push_device(text, text, text, text) to authenticated;
grant execute on function public.forget_push_device(text) to authenticated;

-- One push per event and person: the Edge Function records each one here
-- before sending, so asking twice never notifies twice.
create table public.push_events (
  kind text not null check (char_length(kind) <= 32),
  ref text not null check (char_length(ref) <= 80),
  recipient uuid not null references auth.users(id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (kind, ref, recipient)
);
alter table public.push_events enable row level security;
create policy "own push log" on public.push_events for select to authenticated using (recipient = (select auth.uid()));
revoke insert, update, delete on public.push_events from authenticated, anon;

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
    'house_comments', (select coalesce(jsonb_agg(c order by c.created_at), '[]') from public.house_comments c),
    'push_devices', (select coalesce(jsonb_agg(jsonb_build_object('platform', d.platform, 'created_at', d.created_at, 'updated_at', d.updated_at)), '[]')
                     from public.push_tokens d where d.user_id = auth.uid()),
    'push_events', (select coalesce(jsonb_agg(e order by e.sent_at), '[]') from public.push_events e where e.recipient = auth.uid())
  );
end $$;
