-- USVERSE · core schema: identities, two-person pairing, couple space.
-- Every table has RLS enabled. Shared rows are scoped by couple_id and
-- resolved through public.my_couple_id(), which only ever returns the
-- caller's single active couple.

create extension if not exists pgcrypto with schema extensions;

-- ───────────────────────────────── utilities
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ───────────────────────────────── profiles
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 60),
  nickname text check (char_length(nickname) <= 40),
  pronouns text check (char_length(pronouns) <= 30),
  presentation text check (presentation in ('girl', 'boy', 'neutral')),
  avatar jsonb not null default '{}'::jsonb,
  accent text not null default 'lavender' check (char_length(accent) <= 20),
  locale text not null default 'en' check (char_length(locale) <= 10),
  timezone text not null default 'UTC' check (char_length(timezone) <= 64),
  notification_previews boolean not null default false,
  onboarded boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- Private notes never leave their owner.
create table public.private_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 8000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index private_notes_user_idx on public.private_notes(user_id, created_at desc);
create trigger private_notes_touch before update on public.private_notes
  for each row execute function public.touch_updated_at();

-- ───────────────────────────────── couples
create table public.couples (
  id uuid primary key default gen_random_uuid(),
  name text check (char_length(name) <= 60),
  started_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger couples_touch before update on public.couples
  for each row execute function public.touch_updated_at();

-- (couple_id, slot) is the primary key and slot ∈ {1,2}: a couple can
-- structurally never hold more than two members. user_id is unique: a
-- person belongs to at most one couple.
create table public.couple_members (
  couple_id uuid not null references public.couples(id) on delete cascade,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  slot smallint not null check (slot in (1, 2)),
  joined_at timestamptz not null default now(),
  primary key (couple_id, slot)
);

create or replace function public.my_couple_id() returns uuid
language sql stable security definer set search_path = public as $$
  select couple_id from public.couple_members where user_id = auth.uid()
$$;

create or replace function public.my_partner_id() returns uuid
language sql stable security definer set search_path = public as $$
  select m.user_id from public.couple_members m
  where m.couple_id = public.my_couple_id() and m.user_id <> auth.uid()
$$;

-- When a member row disappears (account deletion), close the space.
create or replace function public.close_space_when_member_leaves() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.couples where id = old.couple_id;
  return old;
end $$;
create trigger couple_members_leave after delete on public.couple_members
  for each row execute function public.close_space_when_member_leaves();

-- ───────────────────────────────── invitations (two-step consent)
-- 1. Partner A creates a code (consent #1).
-- 2. Partner B previews A's identity and claims it with explicit consent.
-- 3. Partner A sees B's identity and confirms (consent #2). Only then is
--    the couple created.
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z2-9]{6}$'),
  inviter_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '48 hours',
  claimed_by uuid references auth.users(id) on delete set null,
  claimed_at timestamptz,
  confirmed_at timestamptz,
  revoked_at timestamptz,
  couple_id uuid references public.couples(id) on delete set null
);
create index invitations_inviter_idx on public.invitations(inviter_id, created_at desc);
create index invitations_claimer_idx on public.invitations(claimed_by);

create table public.pairing_attempts (
  user_id uuid not null references auth.users(id) on delete cascade,
  attempted_at timestamptz not null default now()
);
create index pairing_attempts_idx on public.pairing_attempts(user_id, attempted_at desc);

create or replace function public.assert_pairing_rate() returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.pairing_attempts(user_id) values (auth.uid());
  if (select count(*) from public.pairing_attempts
      where user_id = auth.uid() and attempted_at > now() - interval '1 hour') > 20 then
    raise exception 'too_many_attempts' using errcode = 'P0001';
  end if;
end $$;

create or replace function public.create_invitation() returns public.invitations
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
  v_inv public.invitations;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if public.my_couple_id() is not null then raise exception 'already_paired' using errcode = 'P0001'; end if;
  update public.invitations set revoked_at = now()
    where inviter_id = auth.uid() and confirmed_at is null and revoked_at is null;
  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(v_alphabet, 1 + (get_byte(gen_random_bytes(1), 0) % 32), 1);
    end loop;
    exit when not exists (select 1 from public.invitations where code = v_code);
  end loop;
  insert into public.invitations(code, inviter_id) values (v_code, auth.uid()) returning * into v_inv;
  return v_inv;
end $$;

create or replace function public.preview_invitation(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_inv public.invitations; v_p public.profiles;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  perform public.assert_pairing_rate();
  select * into v_inv from public.invitations where code = upper(trim(p_code));
  if not found or v_inv.revoked_at is not null or v_inv.confirmed_at is not null
     or v_inv.expires_at < now()
     or (v_inv.claimed_by is not null and v_inv.claimed_by <> auth.uid()) then
    raise exception 'invalid_invitation' using errcode = 'P0001';
  end if;
  if v_inv.inviter_id = auth.uid() then raise exception 'cannot_pair_self' using errcode = 'P0001'; end if;
  select * into v_p from public.profiles where id = v_inv.inviter_id;
  return jsonb_build_object('display_name', v_p.display_name, 'nickname', v_p.nickname,
    'avatar', v_p.avatar, 'accent', v_p.accent, 'expires_at', v_inv.expires_at);
end $$;

create or replace function public.claim_invitation(p_code text, p_consent boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_inv public.invitations;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if p_consent is not true then raise exception 'consent_required' using errcode = 'P0001'; end if;
  perform public.assert_pairing_rate();
  if public.my_couple_id() is not null then raise exception 'already_paired' using errcode = 'P0001'; end if;
  select * into v_inv from public.invitations where code = upper(trim(p_code)) for update;
  if not found or v_inv.revoked_at is not null or v_inv.confirmed_at is not null
     or v_inv.expires_at < now()
     or (v_inv.claimed_by is not null and v_inv.claimed_by <> auth.uid()) then
    raise exception 'invalid_invitation' using errcode = 'P0001';
  end if;
  if v_inv.inviter_id = auth.uid() then raise exception 'cannot_pair_self' using errcode = 'P0001'; end if;
  update public.invitations set claimed_by = auth.uid(), claimed_at = now() where id = v_inv.id;
  return v_inv.id;
end $$;

-- What the inviter sees once someone claims their code.
create or replace function public.pending_claim() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_inv public.invitations; v_p public.profiles;
begin
  select * into v_inv from public.invitations
   where inviter_id = auth.uid() and claimed_by is not null
     and confirmed_at is null and revoked_at is null and expires_at > now()
   order by claimed_at desc limit 1;
  if not found then return null; end if;
  select * into v_p from public.profiles where id = v_inv.claimed_by;
  return jsonb_build_object('invitation_id', v_inv.id, 'display_name', v_p.display_name,
    'nickname', v_p.nickname, 'avatar', v_p.avatar, 'accent', v_p.accent,
    'claimed_at', v_inv.claimed_at);
end $$;

create or replace function public.confirm_pairing(p_invitation uuid, p_approve boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_inv public.invitations; v_couple uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into v_inv from public.invitations where id = p_invitation for update;
  if not found or v_inv.inviter_id <> auth.uid() or v_inv.claimed_by is null
     or v_inv.confirmed_at is not null or v_inv.revoked_at is not null or v_inv.expires_at < now() then
    raise exception 'invalid_invitation' using errcode = 'P0001';
  end if;
  if p_approve is not true then
    update public.invitations set claimed_by = null, claimed_at = null, revoked_at = now()
      where id = v_inv.id;
    return null;
  end if;
  if exists (select 1 from public.couple_members where user_id in (v_inv.inviter_id, v_inv.claimed_by)) then
    raise exception 'already_paired' using errcode = 'P0001';
  end if;
  insert into public.couples default values returning id into v_couple;
  insert into public.couple_members(couple_id, user_id, slot) values
    (v_couple, v_inv.inviter_id, 1), (v_couple, v_inv.claimed_by, 2);
  insert into public.couple_world(couple_id) values (v_couple);
  update public.invitations set confirmed_at = now(), couple_id = v_couple where id = v_inv.id;
  update public.invitations set revoked_at = now()
    where inviter_id in (v_inv.inviter_id, v_inv.claimed_by) and id <> v_inv.id and confirmed_at is null;
  return v_couple;
end $$;

-- Closing the shared space removes every shared row (cascade). Media files
-- are removed by the client beforehand through the storage API.
create or replace function public.close_couple_space(p_confirm text) returns void
language plpgsql security definer set search_path = public as $$
declare v_couple uuid := public.my_couple_id();
begin
  if p_confirm is distinct from 'CLOSE' then raise exception 'confirmation_required' using errcode = 'P0001'; end if;
  if v_couple is null then raise exception 'not_paired' using errcode = 'P0001'; end if;
  delete from public.couples where id = v_couple;
end $$;

create or replace function public.delete_my_account(p_confirm text) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if p_confirm is distinct from 'DELETE' then raise exception 'confirmation_required' using errcode = 'P0001'; end if;
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  delete from public.couples where id = public.my_couple_id();
  delete from auth.users where id = auth.uid();
end $$;

-- ───────────────────────────────── shared world (universe)
create table public.couple_world (
  couple_id uuid primary key references public.couples(id) on delete cascade,
  sparks integer not null default 0 check (sparks >= 0),
  biome text not null default 'floating-island',
  placed jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
create trigger couple_world_touch before update on public.couple_world
  for each row execute function public.touch_updated_at();

create or replace function public.add_sparks(p_couple uuid, p_amount int) returns void
language sql security definer set search_path = public as $$
  update public.couple_world set sparks = sparks + greatest(p_amount, 0) where couple_id = p_couple;
$$;
revoke execute on function public.add_sparks(uuid, int) from public, anon, authenticated;

create or replace function public.set_world_biome(p_biome text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_biome not in ('floating-island', 'dream-garden', 'space-planet', 'beach', 'magic-forest') then
    raise exception 'invalid_biome' using errcode = 'P0001';
  end if;
  update public.couple_world set biome = p_biome where couple_id = public.my_couple_id();
end $$;

-- ───────────────────────────────── new user bootstrap
create table public.memory_reminders (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default true,
  cadence text not null default 'weekly' check (cadence in ('daily', 'weekly', 'monthly')),
  hour smallint not null default 20 check (hour between 0 and 23),
  minute smallint not null default 0 check (minute between 0 and 59),
  weekday smallint not null default 7 check (weekday between 1 and 7),
  on_this_day boolean not null default true,
  updated_at timestamptz not null default now()
);
create trigger memory_reminders_touch before update on public.memory_reminders
  for each row execute function public.touch_updated_at();

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(id, display_name)
    values (new.id, coalesce(left(new.raw_user_meta_data->>'display_name', 60), ''));
  insert into public.memory_reminders(user_id) values (new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ───────────────────────────────── RLS
alter table public.profiles enable row level security;
alter table public.private_notes enable row level security;
alter table public.couples enable row level security;
alter table public.couple_members enable row level security;
alter table public.invitations enable row level security;
alter table public.pairing_attempts enable row level security;
alter table public.couple_world enable row level security;
alter table public.memory_reminders enable row level security;

create policy "read self and partner" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or id = (select public.my_partner_id()));
create policy "update self" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "own notes" on public.private_notes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "read own couple" on public.couples for select to authenticated
  using (id = (select public.my_couple_id()));
create policy "update own couple" on public.couples for update to authenticated
  using (id = (select public.my_couple_id())) with check (id = (select public.my_couple_id()));

create policy "read own couple members" on public.couple_members for select to authenticated
  using (couple_id = (select public.my_couple_id()));

create policy "read own invitations" on public.invitations for select to authenticated
  using (inviter_id = (select auth.uid()) or claimed_by = (select auth.uid()));

create policy "read own world" on public.couple_world for select to authenticated
  using (couple_id = (select public.my_couple_id()));

create policy "own reminders" on public.memory_reminders for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Only name and start date of a couple are client-editable.
revoke update on public.couples from authenticated;
grant update (name, started_on) on public.couples to authenticated;
-- Profiles: id and timestamps are not client-editable.
revoke update on public.profiles from authenticated;
grant update (display_name, nickname, pronouns, presentation, avatar, accent, locale,
  timezone, notification_previews, onboarded) on public.profiles to authenticated;
revoke all on public.pairing_attempts from anon, authenticated;
