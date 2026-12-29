-- USVERSE · our pet.
-- One animal per couple, raised together on the island. It grows with the days and with
-- every bit of care. It is never ill, sad or gone, and nothing counts the days without a
-- visit: a pet is there to be glad about, not to feel guilty about.

create table public.pets (
  couple_id uuid primary key references public.couples(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 24),
  kind text not null check (kind in ('cat', 'dog')),
  coat text not null,
  collar text not null check (collar in ('red', 'pink', 'gold', 'green', 'blue', 'violet', 'white', 'black')),
  adopted_by uuid references auth.users(id) on delete set null,
  born_at timestamptz not null default now(),
  -- Every meal, bath, game and caress. It only ever goes up.
  love integer not null default 0 check (love >= 0),
  fed_at timestamptz,
  washed_at timestamptz,
  played_at timestamptz,
  stroked_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint pets_coat_check check (
    (kind = 'cat' and coat in ('calico', 'ginger', 'grey', 'tuxedo', 'siamese', 'black'))
    or (kind = 'dog' and coat in ('golden', 'corgi', 'husky', 'spots', 'choco', 'cream')))
);

alter table public.pets enable row level security;
create policy "couple pet" on public.pets for select to authenticated
  using (couple_id = (select public.my_couple_id()));
revoke insert, update, delete on public.pets from authenticated, anon;
grant select on public.pets to authenticated;

-- Either partner can bring it home; the first one does it for both.
create function public.adopt_pet(p_name text, p_kind text, p_coat text, p_collar text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_couple uuid := public.my_couple_id();
  v_name text := btrim(coalesce(p_name, ''));
begin
  if v_couple is null then raise exception 'not_paired' using errcode = 'P0001'; end if;
  if exists (select 1 from public.pets where couple_id = v_couple) then
    raise exception 'already_adopted' using errcode = 'P0001';
  end if;
  begin
    insert into public.pets (couple_id, name, kind, coat, collar, adopted_by)
      values (v_couple, v_name, p_kind, p_coat, p_collar, auth.uid());
  exception
    when check_violation or not_null_violation then raise exception 'invalid_pet' using errcode = 'P0001';
    when unique_violation then raise exception 'already_adopted' using errcode = 'P0001';
  end;
  perform public.add_sparks(v_couple, 5);
end $$;

-- Another name, another collar.
create function public.dress_pet(p_name text, p_collar text) returns void
language plpgsql security definer set search_path = public as $$
declare v_name text := btrim(coalesce(p_name, ''));
begin
  if char_length(v_name) not between 1 and 24
     or p_collar is null or p_collar not in ('red', 'pink', 'gold', 'green', 'blue', 'violet', 'white', 'black') then
    raise exception 'invalid_pet' using errcode = 'P0001';
  end if;
  update public.pets set name = v_name, collar = p_collar, updated_at = now() where couple_id = public.my_couple_id();
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
end $$;

-- The same kind of care counts once an hour. More of it is welcome, and changes nothing.
create function public.care_for_pet(p_care text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_couple uuid := public.my_couple_id();
  v_last timestamptz;
begin
  if v_couple is null then raise exception 'not_paired' using errcode = 'P0001'; end if;
  if p_care is null or p_care not in ('feed', 'wash', 'play', 'stroke') then raise exception 'invalid_care' using errcode = 'P0001'; end if;
  select case p_care when 'feed' then fed_at when 'wash' then washed_at when 'play' then played_at else stroked_at end
    into v_last from public.pets where couple_id = v_couple for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if v_last > now() - interval '1 hour' then return; end if;
  update public.pets set
      love = least(love + 1, 1000000),
      fed_at = case when p_care = 'feed' then now() else fed_at end,
      washed_at = case when p_care = 'wash' then now() else washed_at end,
      played_at = case when p_care = 'play' then now() else played_at end,
      stroked_at = case when p_care = 'stroke' then now() else stroked_at end,
      updated_at = now()
    where couple_id = v_couple;
  -- Once a day for each kind, the universe grows a little too.
  if v_last is null or v_last < now() - interval '20 hours' then perform public.add_sparks(v_couple, 1); end if;
end $$;

revoke all on function public.adopt_pet(text, text, text, text), public.dress_pet(text, text), public.care_for_pet(text) from public, anon;
grant execute on function public.adopt_pet(text, text, text, text), public.dress_pet(text, text), public.care_for_pet(text) to authenticated;

alter publication supabase_realtime add table public.pets;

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
    'game_cards', (select coalesce(jsonb_agg(c order by c.created_at), '[]') from public.game_cards c),
    -- Capsules and surprises that have not opened yet appear without their words, voice or photos.
    'letters', (select coalesce(jsonb_agg(to_jsonb(l) || jsonb_build_object('body', b.body, 'voice_path', b.voice_path,
                  'voice_ms', b.voice_ms, 'photos', b.photos) order by l.created_at), '[]')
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
    -- My check-ins, and my partner's only for weeks we both shared.
    'love_checkins', (select coalesce(jsonb_agg(c order by c.week, c.created_at), '[]') from public.love_checkins c),
    'pet', (select to_jsonb(p) from public.pets p),
    'songs', (select coalesce(jsonb_agg(s order by s.created_at), '[]') from public.songs s),
    'push_devices', (select coalesce(jsonb_agg(jsonb_build_object('platform', d.platform, 'created_at', d.created_at, 'updated_at', d.updated_at)), '[]')
                     from public.push_tokens d where d.user_id = auth.uid()),
    'push_events', (select coalesce(jsonb_agg(e order by e.sent_at), '[]') from public.push_events e where e.recipient = auth.uid())
  );
end $$;
