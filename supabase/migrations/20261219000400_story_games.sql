-- USVERSE · games made from the couple's own story: "Remember when…", Memory Match with
-- their photos, and "Finish my sentence".
-- The server picks the material when the game starts and keeps it on the session, so both
-- phones build the same questions from it (with the session seed). It only ever picks what
-- both partners can already see: places and photos outside private folders, letters that have
-- opened (never a sealed capsule or surprise), songs, and places, events and dates already lived.
-- Private notes are never read.

alter table public.game_sessions drop constraint game_sessions_game_check;
alter table public.game_sessions add constraint game_sessions_game_check check (game in (
  'mind-reader', 'who-knows', 'this-or-that', 'would-you-rather', 'truth-or-dare',
  'memory-match', 'doodle-duel', 'emoji-detective', 'story-together', 'two-truths',
  'couple-trivia', 'puzzle-partners', 'future-predictions', 'love-bingo', 'secret-mission',
  'remember-when', 'photo-match', 'finish-sentence'));

alter table public.game_sessions add column story jsonb not null default '{}'
  check (octet_length(story::text) <= 65536);

create or replace function public.story_material(p_game text, p_couple uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v jsonb;
  v_places jsonb;
  v_events jsonb;
  v_dates jsonb;
  v_songs jsonb;
  v_facts int;
begin
  if p_game = 'photo-match' then
    select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'path', x.storage_path)), '[]') into v from (
      select i.id, i.storage_path from public.memory_items i join public.memory_folders f on f.id = i.folder_id
      where i.couple_id = p_couple and f.couple_id = p_couple and i.kind = 'photo' and not f.is_private
      order by random() limit 8) x;
    if jsonb_array_length(v) < 4 then raise exception 'not_enough_photos' using errcode = 'P0001'; end if;
    return jsonb_build_object('photos', v, 'max', 1);
  end if;

  if p_game = 'finish-sentence' then
    with bodies as (
      select l.sender_id, l.created_at, b.body
      from public.letters l join public.letter_bodies b on b.letter_id = l.id
      where l.couple_id = p_couple and l.opens_at <= now() and char_length(b.body) > 0
    ), sentences as (
      select s.sender_id, s.created_at, btrim(t) as text
      from bodies s, regexp_split_to_table(s.body, '(?<=[.!?…؟])\s+|\n+') t
    )
    select coalesce(jsonb_agg(jsonb_build_object('by', x.sender_id, 'at', x.created_at, 'text', x.text)), '[]') into v from (
      select * from sentences
      where char_length(text) <= 220 and coalesce(array_length(regexp_split_to_array(text, '\s+'), 1), 0) between 5 and 40
      order by random() limit 30) x;
    if jsonb_array_length(v) < 3 then raise exception 'not_enough_letters' using errcode = 'P0001'; end if;
    return jsonb_build_object('sentences', v, 'max', jsonb_array_length(v));
  end if;

  if p_game = 'remember-when' then
    select coalesce(jsonb_agg(jsonb_build_object('title', x.title, 'on', x.visited_on, 'emoji', x.emoji)), '[]') into v_places from (
      select title, visited_on, emoji from public.memory_folders
      where couple_id = p_couple and not is_private and visited_on <= current_date order by random() limit 20) x;
    select coalesce(jsonb_agg(jsonb_build_object('title', x.title, 'on', x.starts_on, 'kind', x.kind)), '[]') into v_events from (
      select title, starts_on, kind from public.couple_events
      where couple_id = p_couple and kind <> 'birthday' and starts_on <= current_date order by random() limit 12) x;
    select coalesce(jsonb_agg(jsonb_build_object('title', x.title, 'on', x.planned_on)), '[]') into v_dates from (
      select title, planned_on from public.planned_dates
      where couple_id = p_couple and status = 'done' and planned_on <= current_date order by random() limit 12) x;
    select coalesce(jsonb_agg(jsonb_build_object('title', x.title, 'artist', x.artist, 'place', x.place, 'ours', x.is_ours)), '[]') into v_songs from (
      select s.title, s.artist, s.is_ours, f.title as place from public.songs s
      left join public.memory_folders f on f.id = s.folder_id and not f.is_private
      where s.couple_id = p_couple order by random() limit 12) x;
    v_facts := jsonb_array_length(v_places) + jsonb_array_length(v_events) + jsonb_array_length(v_dates);
    if v_facts < 2 then raise exception 'not_enough_story' using errcode = 'P0001'; end if;
    return jsonb_build_object(
      'began', (select coalesce(c.started_on, c.created_at::date) from public.couples c where c.id = p_couple),
      'places', v_places, 'events', v_events, 'dates', v_dates, 'songs', v_songs,
      -- one question per dated memory, plus "when did our story begin?"
      'max', v_facts + 1);
  end if;

  return '{}';
end $$;

revoke all on function public.story_material(text, uuid) from public, anon, authenticated;

create or replace function public.start_game(p_game text, p_rounds int, p_mood text default 'mix') returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_couple uuid := public.my_couple_id();
  v_id uuid;
  v_mood text := coalesce(p_mood, 'mix');
  v_spicy boolean;
  v_start int;
  v_extra jsonb;
  v_story jsonb := '{}';
  v_rounds int := greatest(1, least(coalesce(p_rounds, 5), 40));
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
  if p_game in ('remember-when', 'photo-match', 'finish-sentence') then
    v_story := public.story_material(p_game, v_couple);
    v_rounds := least(v_rounds, (v_story->>'max')::int);
    v_mood := 'mix';
  end if;
  select coalesce(sum(s.round), 0) into v_start from public.game_sessions s
  where s.couple_id = v_couple and s.game = p_game and s.mood = v_mood;
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'bank', g.bank, 'body', g.body) order by g.created_at, g.id), '[]')
  into v_extra from public.game_cards g where g.couple_id = v_couple and g.bank = any (public.game_banks(p_game));
  insert into public.game_sessions(couple_id, game, rounds, mood, spicy, deck_start, extra, story)
  values (v_couple, p_game, v_rounds, v_mood, v_spicy, least(v_start, 1000000), v_extra, v_story)
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.start_game(text, int, text) from public, anon;
grant execute on function public.start_game(text, int, text) to authenticated;
