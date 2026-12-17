-- Letters between the two partners: quick notes, longer love letters, and time
-- capsules that only open on a chosen date. The body lives in its own table so
-- row-level security can keep a capsule's words unreadable until it opens,
-- while the envelope (who, when, title) is visible to both from the start.

create table public.letters (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('note', 'letter', 'capsule')),
  title text check (title is null or char_length(title) between 1 and 80),
  opens_at timestamptz not null default now(),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index letters_couple_idx on public.letters(couple_id, created_at desc);
create index letters_sender_idx on public.letters(sender_id, created_at desc);

create table public.letter_bodies (
  letter_id uuid primary key references public.letters(id) on delete cascade,
  couple_id uuid not null references public.couples(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 8000)
);

alter table public.letters enable row level security;
alter table public.letter_bodies enable row level security;

create policy "couple sees envelopes" on public.letters for select to authenticated
  using (couple_id = (select public.my_couple_id()));

-- The sender can always reread; the recipient only once the letter has opened.
create policy "words once opened" on public.letter_bodies for select to authenticated
  using (couple_id = (select public.my_couple_id()) and exists (
    select 1 from public.letters l
    where l.id = letter_id and (l.sender_id = (select auth.uid()) or l.opens_at <= now())));

revoke insert, update, delete on public.letters, public.letter_bodies from authenticated, anon;

create or replace function public.send_letter(p_kind text, p_body text, p_title text default null, p_opens_at timestamptz default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_couple uuid := public.my_couple_id();
  v_body text := btrim(coalesce(p_body, ''));
  v_title text := nullif(btrim(coalesce(p_title, '')), '');
  v_opens timestamptz := now();
  v_id uuid;
begin
  if v_couple is null then raise exception 'not_paired' using errcode = 'P0001'; end if;
  if p_kind is null or p_kind not in ('note', 'letter', 'capsule') then raise exception 'invalid_letter' using errcode = 'P0001'; end if;
  if char_length(v_body) = 0 or char_length(v_body) > (case when p_kind = 'note' then 1000 else 8000 end)
     or char_length(coalesce(v_title, '')) > 80 then
    raise exception 'invalid_letter' using errcode = 'P0001';
  end if;
  if p_kind = 'note' then v_title := null; end if;
  if p_kind = 'capsule' then
    if p_opens_at is null or p_opens_at < now() + interval '1 hour' or p_opens_at > now() + interval '30 years' then
      raise exception 'invalid_open_date' using errcode = 'P0001';
    end if;
    v_opens := p_opens_at;
  end if;
  if (select count(*) from public.letters where sender_id = auth.uid() and created_at > now() - interval '1 minute') >= 20
     or (select count(*) from public.letters where sender_id = auth.uid() and created_at > now() - interval '1 day') >= 500 then
    raise exception 'slow_down' using errcode = 'P0001';
  end if;

  insert into public.letters (couple_id, sender_id, kind, title, opens_at)
    values (v_couple, auth.uid(), p_kind, v_title, v_opens) returning id into v_id;
  insert into public.letter_bodies (letter_id, couple_id, body) values (v_id, v_couple, v_body);

  -- Letters and capsules make the universe grow a little (a few a day, never a streak).
  if p_kind <> 'note' and (select count(*) from public.letters where sender_id = auth.uid()
      and kind <> 'note' and created_at > now() - interval '1 day') <= 3 then
    perform public.add_sparks(v_couple, 3);
  end if;
  return v_id;
end $$;

create or replace function public.mark_letter_read(p_letter uuid) returns void
language sql security definer set search_path = public as $$
  update public.letters set read_at = now()
  where id = p_letter and couple_id = public.my_couple_id() and sender_id <> auth.uid()
    and opens_at <= now() and read_at is null;
$$;

-- Only the sender can take a letter back.
create or replace function public.delete_letter(p_letter uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.letters where id = p_letter and sender_id = auth.uid() and couple_id = public.my_couple_id();
  if not found then raise exception 'not_allowed' using errcode = 'P0001'; end if;
end $$;

revoke all on function public.send_letter(text, text, text, timestamptz), public.mark_letter_read(uuid), public.delete_letter(uuid) from public, anon;
grant execute on function public.send_letter(text, text, text, timestamptz), public.mark_letter_read(uuid), public.delete_letter(uuid) to authenticated;

alter publication supabase_realtime add table public.letters;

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
                from public.letters l left join public.letter_bodies b on b.letter_id = l.id)
  );
end $$;
