-- USVERSE · places & memory folders, affection, check-ins, calendar.

-- A memory folder is born at a place, on a date. Both partners can add to it
-- and rename it; a private folder is only ever visible to its creator.
create table public.memory_folders (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  place_name text check (char_length(place_name) <= 120),
  place_detail text check (char_length(place_detail) <= 160),
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  visited_on date not null default current_date,
  emoji text check (char_length(emoji) <= 16),
  tint text check (char_length(tint) <= 20),
  cover_item_id uuid,
  is_private boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((latitude is null) = (longitude is null))
);
create index memory_folders_couple_idx on public.memory_folders(couple_id, visited_on desc);
create trigger memory_folders_touch before update on public.memory_folders
  for each row execute function public.touch_updated_at();

create table public.memory_items (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  folder_id uuid not null references public.memory_folders(id) on delete cascade,
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('photo', 'video', 'audio', 'note', 'sticker')),
  storage_path text check (char_length(storage_path) <= 300),
  mime text check (char_length(mime) <= 80),
  caption text check (char_length(caption) <= 500),
  body text check (char_length(body) <= 4000),
  sticker text check (char_length(sticker) <= 40),
  width integer, height integer, duration_ms integer,
  taken_at timestamptz,
  created_at timestamptz not null default now(),
  check ((kind in ('photo', 'video', 'audio')) = (storage_path is not null)),
  check (storage_path is null or split_part(storage_path, '/', 1) = couple_id::text)
);
create index memory_items_folder_idx on public.memory_items(folder_id, created_at);
create index memory_items_couple_idx on public.memory_items(couple_id, created_at desc);

alter table public.memory_folders
  add constraint memory_folders_cover_fk foreign key (cover_item_id)
  references public.memory_items(id) on delete set null;

-- Items must belong to a folder of the same couple.
create or replace function public.memory_item_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_folder public.memory_folders;
begin
  select * into v_folder from public.memory_folders where id = new.folder_id;
  if not found or v_folder.couple_id <> new.couple_id then
    raise exception 'folder_mismatch' using errcode = 'P0001';
  end if;
  if v_folder.is_private and v_folder.created_by <> new.author_id then
    raise exception 'private_folder' using errcode = 'P0001';
  end if;
  perform public.add_sparks(new.couple_id, 3);
  return new;
end $$;
create trigger memory_items_guard before insert on public.memory_items
  for each row execute function public.memory_item_guard();

create or replace function public.folder_sparks() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.add_sparks(new.couple_id, 10);
  return new;
end $$;
create trigger memory_folders_sparks after insert on public.memory_folders
  for each row execute function public.folder_sparks();

alter table public.memory_folders enable row level security;
alter table public.memory_items enable row level security;

create policy "see shared or own folders" on public.memory_folders for select to authenticated
  using (couple_id = (select public.my_couple_id())
         and (not is_private or created_by = (select auth.uid())));
create policy "create folders" on public.memory_folders for insert to authenticated
  with check (couple_id = (select public.my_couple_id()) and created_by = (select auth.uid()));
create policy "edit visible folders" on public.memory_folders for update to authenticated
  using (couple_id = (select public.my_couple_id())
         and (not is_private or created_by = (select auth.uid())))
  with check (couple_id = (select public.my_couple_id()));
create policy "creator deletes folder" on public.memory_folders for delete to authenticated
  using (couple_id = (select public.my_couple_id()) and created_by = (select auth.uid()));

-- Only creators may flip privacy; others can rename, re-date and decorate.
revoke update on public.memory_folders from authenticated;
grant update (title, place_name, place_detail, latitude, longitude, visited_on, emoji, tint,
  cover_item_id) on public.memory_folders to authenticated;
create or replace function public.set_folder_privacy(p_folder uuid, p_private boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.memory_folders set is_private = p_private
   where id = p_folder and created_by = auth.uid() and couple_id = public.my_couple_id();
  if not found then raise exception 'not_allowed' using errcode = 'P0001'; end if;
end $$;

create policy "see items of visible folders" on public.memory_items for select to authenticated
  using (couple_id = (select public.my_couple_id()) and exists (
    select 1 from public.memory_folders f where f.id = folder_id
      and (not f.is_private or f.created_by = (select auth.uid()))));
create policy "add items" on public.memory_items for insert to authenticated
  with check (couple_id = (select public.my_couple_id()) and author_id = (select auth.uid()));
create policy "author edits item" on public.memory_items for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy "author deletes item" on public.memory_items for delete to authenticated
  using (author_id = (select auth.uid()));
revoke update on public.memory_items from authenticated;
grant update (caption, body, sticker, taken_at) on public.memory_items to authenticated;

-- ───────────────────────────────── affection: one-tap gestures
create table public.nudges (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  sender_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('hug', 'kiss', 'thinking', 'proud', 'miss', 'flower', 'laugh')),
  created_at timestamptz not null default now(),
  seen_at timestamptz
);
create index nudges_couple_idx on public.nudges(couple_id, created_at desc);

create or replace function public.nudge_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.nudges where sender_id = new.sender_id
       and created_at > now() - interval '1 hour') >= 60 then
    raise exception 'slow_down' using errcode = 'P0001';
  end if;
  if (select count(*) from public.nudges where sender_id = new.sender_id
       and created_at > now() - interval '1 day') < 5 then
    perform public.add_sparks(new.couple_id, 1);
  end if;
  return new;
end $$;
create trigger nudges_guard before insert on public.nudges
  for each row execute function public.nudge_guard();

alter table public.nudges enable row level security;
create policy "see couple nudges" on public.nudges for select to authenticated
  using (couple_id = (select public.my_couple_id()));
create policy "send nudge" on public.nudges for insert to authenticated
  with check (couple_id = (select public.my_couple_id()) and sender_id = (select auth.uid()));
create policy "recipient marks seen" on public.nudges for update to authenticated
  using (couple_id = (select public.my_couple_id()) and sender_id <> (select auth.uid()))
  with check (couple_id = (select public.my_couple_id()));
revoke update on public.nudges from authenticated;
grant update (seen_at) on public.nudges to authenticated;

-- ───────────────────────────────── voluntary check-ins (emotional weather)
create table public.mood_checkins (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid references public.couples(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  mood text not null check (mood in ('sunny', 'calm', 'cloudy', 'rainy', 'stormy', 'sparkly')),
  energy smallint not null check (energy between 1 and 5),
  need text check (need in ('hug', 'laugh', 'encourage', 'play', 'talk', 'quiet', 'space')),
  shared boolean not null default false,
  created_at timestamptz not null default now()
);
create index mood_checkins_user_idx on public.mood_checkins(user_id, created_at desc);
create index mood_checkins_couple_idx on public.mood_checkins(couple_id, created_at desc);
alter table public.mood_checkins enable row level security;
create policy "own checkins" on public.mood_checkins for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid())
    and (couple_id is null or couple_id = (select public.my_couple_id())));
create policy "partner sees shared checkins" on public.mood_checkins for select to authenticated
  using (shared and couple_id = (select public.my_couple_id()));

-- ───────────────────────────────── shared calendar & milestones
create table public.couple_events (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  starts_on date not null,
  kind text not null default 'other' check (kind in ('anniversary', 'first_meeting', 'first_date',
    'birthday', 'trip', 'milestone', 'other')),
  yearly boolean not null default false,
  created_at timestamptz not null default now()
);
create index couple_events_idx on public.couple_events(couple_id, starts_on);
alter table public.couple_events enable row level security;
create policy "couple events" on public.couple_events for all to authenticated
  using (couple_id = (select public.my_couple_id()))
  with check (couple_id = (select public.my_couple_id()));

-- ───────────────────────────────── push tokens (owner only)
create table public.push_tokens (
  token text primary key check (char_length(token) <= 255),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  platform text not null check (platform in ('ios', 'android', 'web')),
  updated_at timestamptz not null default now()
);
alter table public.push_tokens enable row level security;
create policy "own tokens" on public.push_tokens for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ───────────────────────────────── private media storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('memories', 'memories', false, 104857600,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'video/mp4', 'video/quicktime',
        'audio/m4a', 'audio/mp4', 'audio/mpeg', 'audio/aac', 'audio/webm'])
on conflict (id) do nothing;

-- Path layout: <couple_id>/<folder_id>/<file>      shared with partner
--              <couple_id>/private/<user_id>/<file> owner only
create policy "couple reads media" on storage.objects for select to authenticated
  using (bucket_id = 'memories'
    and (storage.foldername(name))[1] = (select public.my_couple_id())::text
    and ((storage.foldername(name))[2] <> 'private'
         or (storage.foldername(name))[3] = (select auth.uid())::text));
create policy "couple uploads media" on storage.objects for insert to authenticated
  with check (bucket_id = 'memories'
    and (storage.foldername(name))[1] = (select public.my_couple_id())::text
    and ((storage.foldername(name))[2] <> 'private'
         or (storage.foldername(name))[3] = (select auth.uid())::text));
create policy "uploader deletes media" on storage.objects for delete to authenticated
  using (bucket_id = 'memories' and owner_id = (select auth.uid())::text);
