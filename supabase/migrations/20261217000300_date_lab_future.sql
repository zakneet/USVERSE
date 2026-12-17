-- Date Lab: date ideas both partners can heart (a heart stays private until the
-- other hearts the same idea: then it is a match), and dates the couple plans.
-- Our Future: a shared board of dreams and goals, each with a checklist of steps.
-- Both partners have the same powers over everything here.

-- ───────────────────────────────── date ideas
create table public.date_likes (
  couple_id uuid not null references public.couples(id) on delete cascade,
  idea int not null check (idea between 0 and 499),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (couple_id, idea, user_id)
);

create or replace function public.i_like_idea(p_couple uuid, p_idea int) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.date_likes where couple_id = p_couple and idea = p_idea and user_id = auth.uid())
$$;
revoke all on function public.i_like_idea(uuid, int) from public, anon;
grant execute on function public.i_like_idea(uuid, int) to authenticated;

alter table public.date_likes enable row level security;
-- My hearts, and my partner's only on ideas I hearted too.
create policy "hearts and matches" on public.date_likes for select to authenticated
  using (couple_id = (select public.my_couple_id())
    and (user_id = (select auth.uid()) or public.i_like_idea(couple_id, idea)));

create or replace function public.toggle_date_like(p_idea int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_couple uuid := public.my_couple_id(); v_match boolean;
begin
  if v_couple is null then raise exception 'not_paired' using errcode = 'P0001'; end if;
  if p_idea is null or p_idea < 0 or p_idea > 499 then raise exception 'invalid_plan' using errcode = 'P0001'; end if;
  delete from public.date_likes where couple_id = v_couple and idea = p_idea and user_id = auth.uid();
  if found then return jsonb_build_object('liked', false, 'match', false); end if;
  insert into public.date_likes(couple_id, idea, user_id) values (v_couple, p_idea, auth.uid());
  v_match := exists (select 1 from public.date_likes where couple_id = v_couple and idea = p_idea and user_id <> auth.uid());
  if v_match then perform public.add_sparks(v_couple, 2); end if;
  return jsonb_build_object('liked', true, 'match', v_match);
end $$;

-- ───────────────────────────────── planned dates
create table public.planned_dates (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  title text not null check (char_length(title) between 1 and 80),
  idea int check (idea is null or idea between 0 and 499),
  notes text check (notes is null or char_length(notes) <= 1000),
  planned_on date,
  place text check (place is null or char_length(place) <= 120),
  budget numeric(12, 2) check (budget is null or (budget >= 0 and budget < 1000000000)),
  currency text check (currency is null or currency ~ '^[A-Z]{3}$'),
  status text not null default 'planned' check (status in ('planned', 'done', 'skipped')),
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index planned_dates_couple_idx on public.planned_dates(couple_id, planned_on);
alter table public.planned_dates enable row level security;
create policy "couple sees its dates" on public.planned_dates for select to authenticated
  using (couple_id = (select public.my_couple_id()));

create or replace function public.save_date(
  p_id uuid, p_title text, p_idea int default null, p_notes text default null, p_planned_on date default null,
  p_place text default null, p_budget numeric default null, p_currency text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_couple uuid := public.my_couple_id();
  v_title text := btrim(coalesce(p_title, ''));
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_place text := nullif(btrim(coalesce(p_place, '')), '');
  v_currency text := upper(nullif(btrim(coalesce(p_currency, '')), ''));
  v_id uuid;
begin
  if v_couple is null then raise exception 'not_paired' using errcode = 'P0001'; end if;
  if char_length(v_title) not between 1 and 80 or char_length(coalesce(v_notes, '')) > 1000 or char_length(coalesce(v_place, '')) > 120
     or (p_idea is not null and (p_idea < 0 or p_idea > 499))
     or (p_budget is not null and (p_budget < 0 or p_budget >= 1000000000))
     or (v_currency is not null and v_currency !~ '^[A-Z]{3}$')
     or (p_planned_on is not null and (p_planned_on < current_date - 3660 or p_planned_on > current_date + 3660)) then
    raise exception 'invalid_plan' using errcode = 'P0001';
  end if;
  if p_id is null then
    if (select count(*) from public.planned_dates where couple_id = v_couple and created_at > now() - interval '1 day') >= 50 then
      raise exception 'slow_down' using errcode = 'P0001';
    end if;
    insert into public.planned_dates(couple_id, created_by, title, idea, notes, planned_on, place, budget, currency)
    values (v_couple, auth.uid(), v_title, p_idea, v_notes, p_planned_on, v_place, round(p_budget, 2), case when p_budget is null then null else v_currency end)
    returning id into v_id;
  else
    update public.planned_dates set title = v_title, idea = p_idea, notes = v_notes, planned_on = p_planned_on, place = v_place,
      budget = round(p_budget, 2), currency = case when p_budget is null then null else v_currency end, updated_at = now()
    where id = p_id and couple_id = v_couple
    returning id into v_id;
    if v_id is null then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.set_date_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare v_couple uuid := public.my_couple_id(); v_old public.planned_dates;
begin
  if v_couple is null then raise exception 'not_paired' using errcode = 'P0001'; end if;
  if p_status is null or p_status not in ('planned', 'done', 'skipped') then raise exception 'invalid_plan' using errcode = 'P0001'; end if;
  select * into v_old from public.planned_dates where id = p_id and couple_id = v_couple for update;
  if not found then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  update public.planned_dates
  set status = p_status, done_at = case when p_status = 'done' then coalesce(v_old.done_at, now()) else v_old.done_at end, updated_at = now()
  where id = p_id;
  -- sparks only the first time a date is lived
  if p_status = 'done' and v_old.done_at is null then perform public.add_sparks(v_couple, 3); end if;
end $$;

create or replace function public.delete_date(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.my_couple_id() is null then raise exception 'not_paired' using errcode = 'P0001'; end if;
  delete from public.planned_dates where id = p_id and couple_id = public.my_couple_id();
  if not found then raise exception 'not_allowed' using errcode = 'P0001'; end if;
end $$;

-- ───────────────────────────────── our future
create table public.future_items (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  title text not null check (char_length(title) between 1 and 80),
  note text check (note is null or char_length(note) <= 500),
  category text not null default 'other' check (category in ('travel', 'home', 'adventure', 'growth', 'creative', 'celebration', 'other')),
  target_year int check (target_year is null or target_year between 2000 and 2200),
  status text not null default 'dream' check (status in ('dream', 'planning', 'done')),
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index future_items_couple_idx on public.future_items(couple_id, created_at);

create table public.future_steps (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.future_items(id) on delete cascade,
  couple_id uuid not null references public.couples(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  done boolean not null default false,
  created_at timestamptz not null default now()
);
create index future_steps_item_idx on public.future_steps(item_id, created_at);

alter table public.future_items enable row level security;
alter table public.future_steps enable row level security;
create policy "couple sees its future" on public.future_items for select to authenticated
  using (couple_id = (select public.my_couple_id()));
create policy "couple sees its steps" on public.future_steps for select to authenticated
  using (couple_id = (select public.my_couple_id()));

create or replace function public.save_future_item(p_id uuid, p_title text, p_note text default null, p_category text default 'other', p_target_year int default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_couple uuid := public.my_couple_id();
  v_title text := btrim(coalesce(p_title, ''));
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_id uuid;
begin
  if v_couple is null then raise exception 'not_paired' using errcode = 'P0001'; end if;
  if char_length(v_title) not between 1 and 80 or char_length(coalesce(v_note, '')) > 500
     or coalesce(p_category, '') not in ('travel', 'home', 'adventure', 'growth', 'creative', 'celebration', 'other')
     or (p_target_year is not null and p_target_year not between 2000 and 2200) then
    raise exception 'invalid_dream' using errcode = 'P0001';
  end if;
  if p_id is null then
    if (select count(*) from public.future_items where couple_id = v_couple) >= 300 then raise exception 'slow_down' using errcode = 'P0001'; end if;
    insert into public.future_items(couple_id, created_by, title, note, category, target_year)
    values (v_couple, auth.uid(), v_title, v_note, p_category, p_target_year) returning id into v_id;
  else
    update public.future_items set title = v_title, note = v_note, category = p_category, target_year = p_target_year, updated_at = now()
    where id = p_id and couple_id = v_couple returning id into v_id;
    if v_id is null then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.set_future_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare v_couple uuid := public.my_couple_id(); v_old public.future_items;
begin
  if v_couple is null then raise exception 'not_paired' using errcode = 'P0001'; end if;
  if p_status is null or p_status not in ('dream', 'planning', 'done') then raise exception 'invalid_dream' using errcode = 'P0001'; end if;
  select * into v_old from public.future_items where id = p_id and couple_id = v_couple for update;
  if not found then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  update public.future_items
  set status = p_status, done_at = case when p_status = 'done' then coalesce(v_old.done_at, now()) else v_old.done_at end, updated_at = now()
  where id = p_id;
  if p_status = 'done' and v_old.done_at is null then perform public.add_sparks(v_couple, 5); end if;
end $$;

create or replace function public.delete_future_item(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.my_couple_id() is null then raise exception 'not_paired' using errcode = 'P0001'; end if;
  delete from public.future_items where id = p_id and couple_id = public.my_couple_id();
  if not found then raise exception 'not_allowed' using errcode = 'P0001'; end if;
end $$;

create or replace function public.add_future_step(p_item uuid, p_title text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_couple uuid := public.my_couple_id(); v_title text := btrim(coalesce(p_title, '')); v_id uuid;
begin
  if v_couple is null then raise exception 'not_paired' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.future_items where id = p_item and couple_id = v_couple) then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  if char_length(v_title) not between 1 and 80 then raise exception 'invalid_dream' using errcode = 'P0001'; end if;
  if (select count(*) from public.future_steps where item_id = p_item) >= 30 then raise exception 'slow_down' using errcode = 'P0001'; end if;
  insert into public.future_steps(item_id, couple_id, title) values (p_item, v_couple, v_title) returning id into v_id;
  update public.future_items set updated_at = now() where id = p_item;
  return v_id;
end $$;

create or replace function public.toggle_future_step(p_step uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_done boolean;
begin
  if public.my_couple_id() is null then raise exception 'not_paired' using errcode = 'P0001'; end if;
  update public.future_steps set done = not done where id = p_step and couple_id = public.my_couple_id() returning done into v_done;
  if v_done is null then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  update public.future_items set updated_at = now() where id = (select item_id from public.future_steps where id = p_step);
  return v_done;
end $$;

create or replace function public.delete_future_step(p_step uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.my_couple_id() is null then raise exception 'not_paired' using errcode = 'P0001'; end if;
  delete from public.future_steps where id = p_step and couple_id = public.my_couple_id();
  if not found then raise exception 'not_allowed' using errcode = 'P0001'; end if;
end $$;

-- ───────────────────────────────── access
revoke insert, update, delete on public.date_likes, public.planned_dates, public.future_items, public.future_steps from authenticated, anon;
revoke all on function public.toggle_date_like(int) from public, anon;
revoke all on function public.save_date(uuid, text, int, text, date, text, numeric, text) from public, anon;
revoke all on function public.set_date_status(uuid, text) from public, anon;
revoke all on function public.delete_date(uuid) from public, anon;
revoke all on function public.save_future_item(uuid, text, text, text, int) from public, anon;
revoke all on function public.set_future_status(uuid, text) from public, anon;
revoke all on function public.delete_future_item(uuid) from public, anon;
revoke all on function public.add_future_step(uuid, text) from public, anon;
revoke all on function public.toggle_future_step(uuid) from public, anon;
revoke all on function public.delete_future_step(uuid) from public, anon;
grant execute on function public.toggle_date_like(int) to authenticated;
grant execute on function public.save_date(uuid, text, int, text, date, text, numeric, text) to authenticated;
grant execute on function public.set_date_status(uuid, text) to authenticated;
grant execute on function public.delete_date(uuid) to authenticated;
grant execute on function public.save_future_item(uuid, text, text, text, int) to authenticated;
grant execute on function public.set_future_status(uuid, text) to authenticated;
grant execute on function public.delete_future_item(uuid) to authenticated;
grant execute on function public.add_future_step(uuid, text) to authenticated;
grant execute on function public.toggle_future_step(uuid) to authenticated;
grant execute on function public.delete_future_step(uuid) to authenticated;

alter publication supabase_realtime add table public.date_likes, public.planned_dates, public.future_items, public.future_steps;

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
    'future_steps', (select coalesce(jsonb_agg(s order by s.created_at), '[]') from public.future_steps s)
  );
end $$;
