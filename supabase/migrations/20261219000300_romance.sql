-- Romance: voice notes and anniversary surprises in letters, a weekly love
-- check-in that is only swapped when both partners choose to share, and the
-- couple's songs, which can belong to a place.

-- ───────────────────────────────── letters: voice notes, photos, surprises
-- A surprise is a sealed letter with chosen photos; the app adds the couple's
-- numbers when it opens. Like a capsule, its words, voice and photo choice stay
-- unreadable to the partner until it opens.
alter table public.letters drop constraint letters_kind_check;
alter table public.letters add constraint letters_kind_check check (kind in ('note', 'letter', 'capsule', 'surprise'));
alter table public.letter_bodies drop constraint letter_bodies_body_check;
alter table public.letter_bodies add constraint letter_bodies_body_check check (char_length(body) <= 8000);
alter table public.letter_bodies
  add column voice_path text check (char_length(voice_path) <= 300),
  add column voice_ms integer check (voice_ms between 500 and 300000),
  add column photos uuid[] not null default '{}' check (cardinality(photos) <= 12),
  add constraint letter_bodies_voice_check check ((voice_path is null) = (voice_ms is null));
create unique index letter_bodies_voice_idx on public.letter_bodies(voice_path) where voice_path is not null;

drop function public.send_letter(text, text, text, timestamptz);
create function public.send_letter(p_kind text, p_body text, p_title text default null, p_opens_at timestamptz default null,
  p_voice_path text default null, p_voice_ms integer default null, p_photos uuid[] default null)
returns uuid language plpgsql security definer set search_path = public, storage as $$
declare
  v_couple uuid := public.my_couple_id();
  v_me uuid := auth.uid();
  v_body text := btrim(coalesce(p_body, ''));
  v_title text := nullif(btrim(coalesce(p_title, '')), '');
  v_opens timestamptz := now();
  v_photos uuid[] := coalesce(p_photos, '{}');
  v_id uuid;
begin
  if v_couple is null then raise exception 'not_paired' using errcode = 'P0001'; end if;
  if p_kind is null or p_kind not in ('note', 'letter', 'capsule', 'surprise') then raise exception 'invalid_letter' using errcode = 'P0001'; end if;
  -- Words are needed, unless a voice note says them.
  if (char_length(v_body) = 0 and p_voice_path is null)
     or char_length(v_body) > (case when p_kind = 'note' then 1000 else 8000 end)
     or char_length(coalesce(v_title, '')) > 80 then
    raise exception 'invalid_letter' using errcode = 'P0001';
  end if;
  if p_kind = 'note' then v_title := null; end if;
  if p_kind = 'capsule' then
    if p_opens_at is null or p_opens_at < now() + interval '1 hour' or p_opens_at > now() + interval '30 years' then
      raise exception 'invalid_open_date' using errcode = 'P0001';
    end if;
    v_opens := p_opens_at;
  elsif p_kind = 'surprise' then
    -- A surprise can open right away (the day has come) or on a day up to five years ahead.
    if p_opens_at is null or p_opens_at > now() + interval '5 years' then
      raise exception 'invalid_open_date' using errcode = 'P0001';
    end if;
    v_opens := greatest(p_opens_at, now());
  end if;

  if p_voice_path is not null then
    -- My own recording, uploaded for this letter and not used by another one.
    if p_voice_ms is null or p_voice_ms not between 500 and 300000
       or split_part(p_voice_path, '/', 1) <> v_couple::text
       or split_part(p_voice_path, '/', 2) <> 'letters'
       or split_part(p_voice_path, '/', 3) <> v_me::text
       or not exists (select 1 from storage.objects o where o.bucket_id = 'memories' and o.name = p_voice_path and o.owner_id = v_me::text)
       or exists (select 1 from public.letter_bodies b where b.voice_path = p_voice_path) then
      raise exception 'invalid_voice' using errcode = 'P0001';
    end if;
  elsif p_voice_ms is not null then
    raise exception 'invalid_voice' using errcode = 'P0001';
  end if;

  -- Photos: only for surprises, chosen among the photos both partners can already see.
  if cardinality(v_photos) > 0 then
    if p_kind <> 'surprise' or cardinality(v_photos) > 12
       or (select count(distinct x) from unnest(v_photos) x) <> cardinality(v_photos)
       or exists (select 1 from unnest(v_photos) x where not exists (
            select 1 from public.memory_items i join public.memory_folders f on f.id = i.folder_id
            where i.id = x and i.couple_id = v_couple and i.kind = 'photo' and not f.is_private)) then
      raise exception 'invalid_photos' using errcode = 'P0001';
    end if;
  end if;

  if (select count(*) from public.letters where sender_id = v_me and created_at > now() - interval '1 minute') >= 20
     or (select count(*) from public.letters where sender_id = v_me and created_at > now() - interval '1 day') >= 500 then
    raise exception 'slow_down' using errcode = 'P0001';
  end if;

  insert into public.letters (couple_id, sender_id, kind, title, opens_at)
    values (v_couple, v_me, p_kind, v_title, v_opens) returning id into v_id;
  insert into public.letter_bodies (letter_id, couple_id, body, voice_path, voice_ms, photos)
    values (v_id, v_couple, v_body, p_voice_path, p_voice_ms, v_photos);

  -- Letters, capsules and surprises make the universe grow a little (a few a day, never a streak).
  if p_kind <> 'note' and (select count(*) from public.letters where sender_id = v_me
      and kind <> 'note' and created_at > now() - interval '1 day') <= 3 then
    perform public.add_sparks(v_couple, case when p_kind = 'surprise' then 5 else 3 end);
  end if;
  return v_id;
end $$;
revoke all on function public.send_letter(text, text, text, timestamptz, text, integer, uuid[]) from public, anon;
grant execute on function public.send_letter(text, text, text, timestamptz, text, integer, uuid[]) to authenticated;

-- A letter's voice note can be played by its sender, and by the partner once the letter has opened.
create or replace function public.letter_voice_open(p_path text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.letter_bodies b join public.letters l on l.id = b.letter_id
    where b.voice_path = p_path and l.couple_id = public.my_couple_id()
      and (l.sender_id = auth.uid() or l.opens_at <= now()));
$$;
revoke all on function public.letter_voice_open(text) from public, anon;
grant execute on function public.letter_voice_open(text) to authenticated;

-- Path layout, new: <couple_id>/letters/<user_id>/<file>, read through the letter it belongs to.
drop policy "couple reads media" on storage.objects;
create policy "couple reads media" on storage.objects for select to authenticated
  using (bucket_id = 'memories'
    and (storage.foldername(name))[1] = (select public.my_couple_id())::text
    and (case (storage.foldername(name))[2]
           when 'private' then (storage.foldername(name))[3] = (select auth.uid())::text
           when 'parallel' then public.parallel_path_open(name)
           when 'letters' then public.letter_voice_open(name)
           else true end));

drop policy "couple uploads media" on storage.objects;
create policy "couple uploads media" on storage.objects for insert to authenticated
  with check (bucket_id = 'memories'
    and (storage.foldername(name))[1] = (select public.my_couple_id())::text
    and ((storage.foldername(name))[2] not in ('private', 'parallel', 'letters')
         or (storage.foldername(name))[3] = (select auth.uid())::text));

create or replace function public.my_orphaned_media() returns setof text
language sql stable security definer set search_path = public, storage as $$
  select o.name from storage.objects o
  where o.bucket_id = 'memories'
    and o.owner_id = (select auth.uid())::text
    and o.created_at < now() - interval '1 hour'
    and not exists (select 1 from public.memory_items i where i.storage_path = o.name)
    and not exists (select 1 from public.parallel_answers a where a.photo_path = o.name)
    and not exists (select 1 from public.letter_bodies b where b.voice_path = o.name)
  order by o.created_at
  limit 500;
$$;

-- ───────────────────────────────── love check-in
-- Once a week, each partner can say what makes them feel loved right now and what
-- they would love to give. Nothing is scored. A check-in stays private unless its
-- author shares it, and the partner only sees it once both have shared that week.
create table public.love_checkins (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  week date not null check (extract(isodow from week) = 1),
  receive text[] not null check (cardinality(receive) between 1 and 2 and receive <@ array['words', 'time', 'gifts', 'service', 'touch']),
  give text[] not null default '{}' check (cardinality(give) <= 2 and give <@ array['words', 'time', 'gifts', 'service', 'touch']),
  note text check (char_length(note) <= 280),
  shared boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, week)
);
create index love_checkins_couple_idx on public.love_checkins(couple_id, week desc);

-- True when both partners shared their check-in for that week (helper for the policy, which cannot read its own table).
create or replace function public.love_week_swapped(p_week date) returns boolean
language sql stable security definer set search_path = public as $$
  select count(*) = 2 from public.love_checkins
  where couple_id = public.my_couple_id() and week = p_week and shared;
$$;
revoke all on function public.love_week_swapped(date) from public, anon;
grant execute on function public.love_week_swapped(date) to authenticated;

alter table public.love_checkins enable row level security;
create policy "own or swapped love check-ins" on public.love_checkins for select to authenticated
  using (user_id = (select auth.uid())
         or (couple_id = (select public.my_couple_id()) and shared and public.love_week_swapped(week)));
revoke insert, update, delete on public.love_checkins from authenticated, anon;
grant select on public.love_checkins to authenticated;

-- The Monday of this week, in the person's own time zone.
create or replace function public.my_love_week() returns date
language sql stable security definer set search_path = public as $$
  select date_trunc('week', now() at time zone coalesce((select timezone from public.profiles where id = auth.uid()), 'UTC'))::date;
$$;

create or replace function public.save_love_checkin(p_receive text[], p_give text[] default null, p_note text default null, p_share boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_couple uuid := public.my_couple_id();
  v_week date := public.my_love_week();
  v_give text[] := coalesce(p_give, '{}');
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_langs text[] := array['words', 'time', 'gifts', 'service', 'touch'];
  v_new boolean;
begin
  if v_couple is null then raise exception 'not_paired' using errcode = 'P0001'; end if;
  if p_receive is null or cardinality(p_receive) not between 1 and 2 or not p_receive <@ v_langs
     or (select count(distinct x) from unnest(p_receive) x) <> cardinality(p_receive)
     or cardinality(v_give) > 2 or not v_give <@ v_langs
     or (select count(distinct x) from unnest(v_give) x) <> cardinality(v_give)
     or char_length(coalesce(v_note, '')) > 280 then
    raise exception 'invalid_checkin' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.love_checkins where user_id = auth.uid() and updated_at > now() - interval '2 seconds') then
    raise exception 'slow_down' using errcode = 'P0001';
  end if;
  v_new := not exists (select 1 from public.love_checkins where user_id = auth.uid() and week = v_week);
  insert into public.love_checkins (couple_id, user_id, week, receive, give, note, shared)
    values (v_couple, auth.uid(), v_week, p_receive, v_give, v_note, coalesce(p_share, false))
  on conflict (user_id, week) do update
    set couple_id = excluded.couple_id, receive = excluded.receive, give = excluded.give,
        note = excluded.note, shared = excluded.shared, updated_at = now();
  if v_new then perform public.add_sparks(v_couple, 2); end if;
  return jsonb_build_object('week', v_week, 'swapped', public.love_week_swapped(v_week));
end $$;

-- What I need to draw this week's card: my own check-in, and whether my partner has shared theirs
-- (they chose to share, so saying they are ready reveals nothing they kept private).
create or replace function public.love_week_status() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_couple uuid := public.my_couple_id();
  v_week date := public.my_love_week();
begin
  if v_couple is null then raise exception 'not_paired' using errcode = 'P0001'; end if;
  return jsonb_build_object(
    'week', v_week,
    'partner_ready', exists (select 1 from public.love_checkins where couple_id = v_couple and week = v_week
                             and user_id <> auth.uid() and shared));
end $$;

create or replace function public.delete_love_checkin(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.love_checkins where id = p_id and user_id = auth.uid();
  if not found then raise exception 'not_allowed' using errcode = 'P0001'; end if;
end $$;

revoke all on function public.my_love_week(), public.save_love_checkin(text[], text[], text, boolean), public.love_week_status(), public.delete_love_checkin(uuid) from public, anon;
grant execute on function public.my_love_week(), public.save_love_checkin(text[], text[], text, boolean), public.love_week_status(), public.delete_love_checkin(uuid) to authenticated;

-- ───────────────────────────────── our songs
create table public.songs (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  added_by uuid references auth.users(id) on delete set null,
  title text not null check (char_length(title) between 1 and 120),
  artist text check (char_length(artist) <= 120),
  url text check (char_length(url) <= 500),
  note text check (char_length(note) <= 280),
  folder_id uuid references public.memory_folders(id) on delete set null,
  is_ours boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index songs_couple_idx on public.songs(couple_id, created_at desc);
create unique index songs_one_ours_idx on public.songs(couple_id) where is_ours;

alter table public.songs enable row level security;
create policy "couple songs" on public.songs for select to authenticated
  using (couple_id = (select public.my_couple_id()));
revoke insert, update, delete on public.songs from authenticated, anon;
grant select on public.songs to authenticated;

-- Links only to well-known music services, over https.
create or replace function public.song_link_ok(p_url text) returns boolean
language sql immutable as $$
  select p_url ~ '^https://[^/?#\s]+([/?#][^\s]*)?$'
     and lower(substring(p_url from '^https://([^/?#:]+)')) = any (array[
       'open.spotify.com', 'spotify.link', 'music.apple.com', 'music.youtube.com', 'www.youtube.com', 'youtube.com',
       'm.youtube.com', 'youtu.be', 'www.deezer.com', 'deezer.com', 'link.deezer.com', 'deezer.page.link',
       'soundcloud.com', 'on.soundcloud.com', 'm.soundcloud.com', 'tidal.com', 'listen.tidal.com',
       'music.amazon.com', 'music.amazon.fr', 'music.amazon.co.uk', 'music.amazon.de', 'music.amazon.ca',
       'anghami.com', 'www.anghami.com', 'play.anghami.com']);
$$;

create or replace function public.save_song(p_id uuid, p_title text, p_artist text default null, p_url text default null,
  p_note text default null, p_folder uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_couple uuid := public.my_couple_id();
  v_title text := btrim(coalesce(p_title, ''));
  v_artist text := nullif(btrim(coalesce(p_artist, '')), '');
  v_url text := nullif(btrim(coalesce(p_url, '')), '');
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_id uuid;
begin
  if v_couple is null then raise exception 'not_paired' using errcode = 'P0001'; end if;
  if char_length(v_title) not between 1 and 120 or char_length(coalesce(v_artist, '')) > 120
     or char_length(coalesce(v_note, '')) > 280 or char_length(coalesce(v_url, '')) > 500
     or (v_url is not null and not public.song_link_ok(v_url)) then
    raise exception 'invalid_song' using errcode = 'P0001';
  end if;
  -- A song can belong to a place both partners can see.
  if p_folder is not null and not exists (select 1 from public.memory_folders f
       where f.id = p_folder and f.couple_id = v_couple and not f.is_private) then
    raise exception 'invalid_song' using errcode = 'P0001';
  end if;
  if p_id is null then
    if (select count(*) from public.songs where couple_id = v_couple and created_at > now() - interval '1 minute') >= 20 then
      raise exception 'slow_down' using errcode = 'P0001';
    end if;
    if (select count(*) from public.songs where couple_id = v_couple) >= 1000 then
      raise exception 'invalid_song' using errcode = 'P0001';
    end if;
    insert into public.songs (couple_id, added_by, title, artist, url, note, folder_id)
      values (v_couple, auth.uid(), v_title, v_artist, v_url, v_note, p_folder) returning id into v_id;
    if (select count(*) from public.songs where couple_id = v_couple and created_at > now() - interval '1 day') <= 3 then
      perform public.add_sparks(v_couple, 1);
    end if;
  else
    update public.songs set title = v_title, artist = v_artist, url = v_url, note = v_note, folder_id = p_folder, updated_at = now()
      where id = p_id and couple_id = v_couple returning id into v_id;
    if v_id is null then raise exception 'not_found' using errcode = 'P0001'; end if;
  end if;
  return v_id;
end $$;

-- "Our song": one per couple; either partner can choose it.
create or replace function public.set_our_song(p_id uuid, p_on boolean default true) returns void
language plpgsql security definer set search_path = public as $$
declare v_couple uuid := public.my_couple_id();
begin
  if v_couple is null then raise exception 'not_paired' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.songs where id = p_id and couple_id = v_couple) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  update public.songs set is_ours = false, updated_at = now() where couple_id = v_couple and is_ours and (p_on or id = p_id);
  if p_on then update public.songs set is_ours = true, updated_at = now() where id = p_id; end if;
end $$;

-- Either partner can remove a song.
create or replace function public.delete_song(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.songs where id = p_id and couple_id = public.my_couple_id();
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
end $$;

revoke all on function public.song_link_ok(text), public.save_song(uuid, text, text, text, text, uuid), public.set_our_song(uuid, boolean), public.delete_song(uuid) from public, anon;
grant execute on function public.song_link_ok(text), public.save_song(uuid, text, text, text, text, uuid), public.set_our_song(uuid, boolean), public.delete_song(uuid) to authenticated;

alter publication supabase_realtime add table public.songs;
alter publication supabase_realtime add table public.love_checkins;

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
    'songs', (select coalesce(jsonb_agg(s order by s.created_at), '[]') from public.songs s),
    'push_devices', (select coalesce(jsonb_agg(jsonb_build_object('platform', d.platform, 'created_at', d.created_at, 'updated_at', d.updated_at)), '[]')
                     from public.push_tokens d where d.user_id = auth.uid()),
    'push_events', (select coalesce(jsonb_agg(e order by e.sent_at), '[]') from public.push_events e where e.recipient = auth.uid())
  );
end $$;
