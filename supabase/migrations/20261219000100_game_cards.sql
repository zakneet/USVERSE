-- USVERSE · richer games.
-- * A game can be started in a mood (mix, fun, deep, romantic, spicy). Spicy cards only
--   ever appear when both partners have switched them on in their own profile.
-- * Couples can write their own cards. Each new session keeps a copy of the couple's
--   cards for its game, so both phones draw the same deck even if a card is edited later.
-- * deck_start continues where the couple's previous games of the same kind and mood
--   stopped, so cards do not come back until the whole deck has been played.

alter table public.profiles add column games_spicy boolean not null default false;
grant update (games_spicy) on public.profiles to authenticated;

alter table public.game_sessions
  add column mood text not null default 'mix' check (mood in ('mix', 'fun', 'deep', 'romantic', 'spicy')),
  add column spicy boolean not null default false,
  add column deck_start integer not null default 0 check (deck_start >= 0),
  add column extra jsonb not null default '[]'::jsonb check (jsonb_typeof(extra) = 'array');

create table public.game_cards (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  author uuid references auth.users(id) on delete set null,
  bank text not null check (bank in ('truth', 'dare', 'who', 'wyr', 'tot', 'future', 'trivia', 'mind', 'doodle', 'emoji', 'mission')),
  -- {text} for most banks, {a, b} for this-or-that and would-you-rather, {q, a0..a3} for trivia (a0 is right).
  body jsonb not null check (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 1200),
  created_at timestamptz not null default now()
);
create index game_cards_couple_idx on public.game_cards(couple_id, bank, created_at);
alter table public.game_cards enable row level security;
create policy "couple reads its cards" on public.game_cards for select to authenticated using (couple_id = public.my_couple_id());
revoke insert, update, delete on public.game_cards from authenticated, anon;
grant select on public.game_cards to authenticated;
grant all on public.game_cards to service_role;

-- Which card banks each game draws from.
create or replace function public.game_banks(p_game text) returns text[]
language sql immutable set search_path = public as $$
  select case p_game
    when 'mind-reader' then array['mind']
    when 'who-knows' then array['who']
    when 'this-or-that' then array['tot']
    when 'would-you-rather' then array['wyr']
    when 'truth-or-dare' then array['truth', 'dare']
    when 'doodle-duel' then array['doodle']
    when 'emoji-detective' then array['emoji']
    when 'couple-trivia' then array['trivia']
    when 'future-predictions' then array['future']
    when 'secret-mission' then array['mission']
    else array[]::text[] end
$$;

create or replace function public.clean_card_body(p_bank text, p_body jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare v jsonb; k text; s text;
begin
  if p_body is null or jsonb_typeof(p_body) <> 'object' then raise exception 'invalid_card' using errcode = 'P0001'; end if;
  v := '{}'::jsonb;
  foreach k in array (case when p_bank in ('wyr', 'tot') then array['a', 'b'] when p_bank = 'trivia' then array['q', 'a0', 'a1', 'a2', 'a3'] else array['text'] end) loop
    s := btrim(coalesce(p_body ->> k, ''));
    if char_length(s) < 1 or char_length(s) > (case when k in ('text', 'q') then 200 else 80 end) then
      raise exception 'invalid_card' using errcode = 'P0001';
    end if;
    v := v || jsonb_build_object(k, s);
  end loop;
  return v;
end $$;

create or replace function public.add_game_card(p_bank text, p_body jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_couple uuid := public.my_couple_id(); v_id uuid; v_body jsonb;
begin
  if v_couple is null then raise exception 'not_paired' using errcode = '42501'; end if;
  if p_bank is null or p_bank not in ('truth', 'dare', 'who', 'wyr', 'tot', 'future', 'trivia', 'mind', 'doodle', 'emoji', 'mission') then
    raise exception 'invalid_card' using errcode = 'P0001';
  end if;
  v_body := public.clean_card_body(p_bank, p_body);
  if (select count(*) from public.game_cards where couple_id = v_couple and author = auth.uid() and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'slow_down' using errcode = 'P0001';
  end if;
  if (select count(*) from public.game_cards where couple_id = v_couple) >= 600 then
    raise exception 'too_many_cards' using errcode = 'P0001';
  end if;
  insert into public.game_cards(couple_id, author, bank, body) values (v_couple, auth.uid(), p_bank, v_body) returning id into v_id;
  return v_id;
end $$;

create or replace function public.update_game_card(p_id uuid, p_body jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_card public.game_cards;
begin
  select * into v_card from public.game_cards where id = p_id and couple_id = public.my_couple_id();
  if v_card.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v_card.author is distinct from auth.uid() then raise exception 'not_yours' using errcode = '42501'; end if;
  update public.game_cards set body = public.clean_card_body(v_card.bank, p_body) where id = p_id;
end $$;

-- Either partner can retire a card from the shared deck: both have the same say over what they play.
create or replace function public.delete_game_card(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.game_cards where id = p_id and couple_id = public.my_couple_id();
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
end $$;

drop function public.start_game(text, int);
create or replace function public.start_game(p_game text, p_rounds int, p_mood text default 'mix') returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_couple uuid := public.my_couple_id();
  v_id uuid;
  v_mood text := coalesce(p_mood, 'mix');
  v_spicy boolean;
  v_start int;
  v_extra jsonb;
begin
  if v_couple is null then raise exception 'not_paired' using errcode = '42501'; end if;
  if v_mood not in ('mix', 'fun', 'deep', 'romantic', 'spicy') then raise exception 'invalid_mood' using errcode = 'P0001'; end if;
  if (select count(*) from public.game_sessions where couple_id = v_couple and status = 'active') >= 30 then
    raise exception 'too_many_games' using errcode = 'P0001';
  end if;
  -- Spicy cards need a yes from both partners, checked here so a phone cannot skip it.
  select bool_and(p.games_spicy) and count(*) = 2 into v_spicy
  from public.profiles p join public.couple_members m on m.user_id = p.id where m.couple_id = v_couple;
  v_spicy := coalesce(v_spicy, false);
  if v_mood = 'spicy' and not v_spicy then raise exception 'spicy_off' using errcode = 'P0001'; end if;
  select coalesce(sum(s.round), 0) into v_start from public.game_sessions s
  where s.couple_id = v_couple and s.game = p_game and s.mood = v_mood;
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'bank', g.bank, 'body', g.body) order by g.created_at, g.id), '[]')
  into v_extra from public.game_cards g where g.couple_id = v_couple and g.bank = any (public.game_banks(p_game));
  insert into public.game_sessions(couple_id, game, rounds, mood, spicy, deck_start, extra)
  values (v_couple, p_game, greatest(1, least(coalesce(p_rounds, 5), 40)), v_mood, v_spicy, least(v_start, 1000000), v_extra)
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.start_game(text, int, text), public.add_game_card(text, jsonb), public.update_game_card(uuid, jsonb),
  public.delete_game_card(uuid), public.clean_card_body(text, jsonb), public.game_banks(text) from public, anon;
grant execute on function public.start_game(text, int, text), public.add_game_card(text, jsonb), public.update_game_card(uuid, jsonb),
  public.delete_game_card(uuid) to authenticated;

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
    'game_cards', (select coalesce(jsonb_agg(c order by c.created_at), '[]') from public.game_cards c),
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

-- Sessions started before this migration keep drawing their cards the old way, so a game
-- in progress shows the same cards on both phones after the update.
alter table public.game_sessions add column deck_v smallint not null default 1;
alter table public.game_sessions alter column deck_v set default 2;
