-- USVERSE · games for two.
-- A session belongs to one couple. Moves are either public (story lines, card
-- flips, bingo marks) or sealed: a sealed answer stays invisible to the partner
-- until both have answered the same slot of the same round, so answers are
-- always given independently and revealed together. Every move goes through
-- game_move(), which also bumps the session revision both phones listen to.

create table public.game_sessions (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  game text not null check (game in (
    'mind-reader', 'who-knows', 'this-or-that', 'would-you-rather', 'truth-or-dare',
    'memory-match', 'doodle-duel', 'emoji-detective', 'story-together', 'two-truths',
    'couple-trivia', 'puzzle-partners', 'future-predictions', 'love-bingo', 'secret-mission')),
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  seed integer not null default floor(random() * 2147483646)::int + 1,
  rounds integer not null check (rounds between 1 and 40),
  round integer not null default 0 check (round >= 0),
  status text not null default 'active' check (status in ('active', 'finished', 'abandoned')),
  rev bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz
);
create index game_sessions_couple_idx on public.game_sessions(couple_id, updated_at desc);
create trigger game_sessions_touch before update on public.game_sessions
  for each row execute function public.touch_updated_at();

create table public.game_moves (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  session_id uuid not null references public.game_sessions(id) on delete cascade,
  couple_id uuid not null references public.couples(id) on delete cascade,
  round integer not null check (round >= 0),
  slot text not null check (char_length(slot) between 1 and 60),
  player uuid not null references auth.users(id) on delete cascade,
  sealed boolean not null default false,
  payload jsonb not null check (octet_length(payload::text) <= 120000),
  created_at timestamptz not null default now()
);
create index game_moves_session_idx on public.game_moves(session_id, seq);
-- A sealed answer is final: one per person, slot and round.
create unique index game_moves_sealed_once on public.game_moves(session_id, round, slot, player) where sealed;

-- True once both partners have answered this sealed slot (or the game is over).
create or replace function public.game_slot_open(p_session uuid, p_round int, p_slot text) returns boolean
language sql stable security definer set search_path = public as $$
  select (select count(distinct player) from public.game_moves
           where session_id = p_session and round = p_round and slot = p_slot and sealed) >= 2
      or exists (select 1 from public.game_sessions where id = p_session and status = 'finished')
$$;
revoke all on function public.game_slot_open(uuid, int, text) from public, anon;
grant execute on function public.game_slot_open(uuid, int, text) to authenticated;

alter table public.game_sessions enable row level security;
alter table public.game_moves enable row level security;

create policy "couple sees its games" on public.game_sessions for select to authenticated
  using (couple_id = (select public.my_couple_id()));
create policy "couple sees moves it may see" on public.game_moves for select to authenticated
  using (
    couple_id = (select public.my_couple_id())
    and (player = (select auth.uid()) or not sealed or public.game_slot_open(session_id, round, slot))
  );
-- Writes only through the functions below.
revoke insert, update, delete on public.game_sessions, public.game_moves from authenticated, anon;

create or replace function public.start_game(p_game text, p_rounds int) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_couple uuid := public.my_couple_id(); v_id uuid;
begin
  if v_couple is null then raise exception 'not_paired' using errcode = '42501'; end if;
  if (select count(*) from public.game_sessions where couple_id = v_couple and status = 'active') >= 30 then
    raise exception 'too_many_games' using errcode = 'P0001';
  end if;
  insert into public.game_sessions(couple_id, game, rounds)
  values (v_couple, p_game, greatest(1, least(coalesce(p_rounds, 5), 40)))
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.game_move(p_session uuid, p_round int, p_slot text, p_payload jsonb, p_sealed boolean)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v public.game_sessions; v_id uuid;
begin
  select * into v from public.game_sessions where id = p_session for update;
  if not found or v.couple_id is distinct from public.my_couple_id() then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v.status <> 'active' then raise exception 'game_over' using errcode = 'P0001'; end if;
  if p_round <> v.round then raise exception 'wrong_round' using errcode = 'P0001'; end if;
  if (select count(*) from public.game_moves where session_id = p_session) >= 3000 then
    raise exception 'too_many_moves' using errcode = 'P0001';
  end if;
  if (select count(*) from public.game_moves where player = auth.uid() and created_at > now() - interval '1 minute') >= 240 then
    raise exception 'slow_down' using errcode = 'P0001';
  end if;
  begin
    insert into public.game_moves(session_id, couple_id, round, slot, player, sealed, payload)
    values (p_session, v.couple_id, p_round, p_slot, auth.uid(), coalesce(p_sealed, false), p_payload)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'already_answered' using errcode = 'P0001';
  end;
  update public.game_sessions set rev = rev + 1 where id = p_session;
  return v_id;
end $$;

-- Moves on from p_from to the next round (both may tap "next": the second tap is a no-op).
create or replace function public.game_advance(p_session uuid, p_from int) returns int
language plpgsql security definer set search_path = public as $$
declare v public.game_sessions;
begin
  select * into v from public.game_sessions where id = p_session for update;
  if not found or v.couple_id is distinct from public.my_couple_id() then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v.status <> 'active' or v.round <> p_from then return v.round; end if;
  if v.round + 1 >= v.rounds then
    update public.game_sessions set status = 'finished', finished_at = now(), rev = rev + 1 where id = p_session;
    return v.round;
  end if;
  update public.game_sessions set round = round + 1, rev = rev + 1 where id = p_session;
  return v.round + 1;
end $$;

-- Ends a game: 'finished' (both saw the result) or 'abandoned' (stop without a winner).
create or replace function public.game_end(p_session uuid, p_finished boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.game_sessions
     set status = case when p_finished then 'finished' else 'abandoned' end,
         finished_at = now(), rev = rev + 1
   where id = p_session and couple_id = public.my_couple_id() and status = 'active';
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
end $$;

-- Who has answered what, without revealing any sealed answer.
create or replace function public.game_progress(p_session uuid)
returns table(round int, slot text, player uuid)
language sql stable security definer set search_path = public as $$
  select distinct m.round, m.slot, m.player from public.game_moves m
  join public.game_sessions s on s.id = m.session_id
  where m.session_id = p_session and s.couple_id = public.my_couple_id()
$$;

revoke all on function public.start_game(text, int), public.game_move(uuid, int, text, jsonb, boolean),
  public.game_advance(uuid, int), public.game_end(uuid, boolean), public.game_progress(uuid) from public, anon;
grant execute on function public.start_game(text, int), public.game_move(uuid, int, text, jsonb, boolean),
  public.game_advance(uuid, int), public.game_end(uuid, boolean), public.game_progress(uuid) to authenticated;

-- A finished game grows the shared universe (a few per day, no grind).
create or replace function public.game_sparks() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'finished' and old.status = 'active'
     and (select count(*) from public.game_sessions where couple_id = new.couple_id and status = 'finished'
            and finished_at > now() - interval '1 day') <= 3 then
    perform public.add_sparks(new.couple_id, 4);
  end if;
  return new;
end $$;
create trigger game_sessions_sparks after update of status on public.game_sessions
  for each row execute function public.game_sparks();

alter publication supabase_realtime add table public.game_sessions;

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
    'game_moves', (select coalesce(jsonb_agg(m), '[]') from public.game_moves m)
  );
end $$;
