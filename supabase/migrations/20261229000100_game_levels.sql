-- USVERSE · easy, medium and hard.
-- * The question games start at a level. Easy is the deck as it was; medium is for kisses,
--   hugs and flirting; hard is intimate, and only starts when both partners said yes in
--   their own profile (games_spicy), checked here so a phone cannot skip it.
-- * Couples can write their own cards for a level.
-- * p_deck says which decks the app that starts the game knows. Games already started,
--   and games started by an app not yet updated, keep the decks they had.

alter table public.game_sessions drop constraint if exists game_sessions_mood_check;
alter table public.game_sessions add constraint game_sessions_mood_check
  check (mood in ('mix', 'fun', 'deep', 'romantic', 'spicy', 'easy', 'medium', 'hard'));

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
  if p_bank in ('truth', 'dare', 'who', 'wyr', 'tot', 'future', 'mission') and p_body ->> 'level' in ('medium', 'hard') then
    v := v || jsonb_build_object('level', p_body ->> 'level');
  end if;
  return v;
end $$;

drop function if exists public.start_game(text, int, text);
create function public.start_game(p_game text, p_rounds int, p_mood text default 'mix', p_deck int default 2) returns uuid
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
  if v_mood not in ('mix', 'fun', 'deep', 'romantic', 'spicy', 'easy', 'medium', 'hard') then raise exception 'invalid_mood' using errcode = 'P0001'; end if;
  if (select count(*) from public.game_sessions where couple_id = v_couple and status = 'active') >= 30 then
    raise exception 'too_many_games' using errcode = 'P0001';
  end if;
  select bool_and(p.games_spicy) and count(*) = 2 into v_spicy
  from public.profiles p join public.couple_members m on m.user_id = p.id where m.couple_id = v_couple;
  v_spicy := coalesce(v_spicy, false);
  if v_mood in ('spicy', 'hard') and not v_spicy then raise exception 'spicy_off' using errcode = 'P0001'; end if;
  if p_game in ('remember-when', 'photo-match', 'finish-sentence') then
    v_story := public.story_material(p_game, v_couple);
    v_rounds := least(v_rounds, (v_story->>'max')::int);
    v_mood := 'mix';
  end if;
  select coalesce(sum(s.round), 0) into v_start from public.game_sessions s
  where s.couple_id = v_couple and s.game = p_game and s.mood = v_mood;
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'bank', g.bank, 'body', g.body) order by g.created_at, g.id), '[]')
  into v_extra from public.game_cards g where g.couple_id = v_couple and g.bank = any (public.game_banks(p_game));
  insert into public.game_sessions(couple_id, game, rounds, mood, spicy, deck_start, extra, story, deck_v)
  values (v_couple, p_game, v_rounds, v_mood, v_spicy, least(v_start, 1000000), v_extra, v_story, case when p_deck >= 3 then 3 else 2 end)
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.start_game(text, int, text, int) from public, anon;
grant execute on function public.start_game(text, int, text, int) to authenticated;
