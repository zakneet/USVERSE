-- Dream helper proposals: generated layouts (furnish a room, ...) wait for the
-- partner's approval before they change the shared house.
create table public.house_proposals (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.house_projects(id) on delete cascade,
  couple_id uuid not null references public.couples(id) on delete cascade,
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  ops jsonb not null check (jsonb_typeof(ops) = 'array' and jsonb_array_length(ops) between 1 and 400),
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index house_proposals_project_idx on public.house_proposals(project_id, created_at desc);

alter table public.house_proposals enable row level security;

create policy "couple reads proposals" on public.house_proposals for select to authenticated
  using (couple_id = (select public.my_couple_id()));
create policy "propose" on public.house_proposals for insert to authenticated
  with check (
    couple_id = (select public.my_couple_id())
    and author_id = (select auth.uid())
    and status = 'pending'
    and exists (select 1 from public.house_projects p where p.id = project_id and p.couple_id = house_proposals.couple_id)
  );
create policy "author withdraws pending proposal" on public.house_proposals for delete to authenticated
  using (author_id = (select auth.uid()) and status = 'pending');

revoke insert, update on public.house_proposals from authenticated;
grant insert (project_id, couple_id, title, ops) on public.house_proposals to authenticated;

-- Only the other partner can approve or decline.
create or replace function public.decide_house_proposal(p_id uuid, p_approve boolean) returns text
language plpgsql security definer set search_path = public as $$
declare v public.house_proposals;
begin
  select * into v from public.house_proposals where id = p_id for update;
  if not found or v.couple_id is distinct from public.my_couple_id() then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v.author_id = auth.uid() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if v.status <> 'pending' then return v.status; end if;
  update public.house_proposals
     set status = case when p_approve then 'approved' else 'declined' end,
         decided_by = auth.uid(), decided_at = now()
   where id = p_id;
  return case when p_approve then 'approved' else 'declined' end;
end $$;
revoke all on function public.decide_house_proposal(uuid, boolean) from public, anon;
grant execute on function public.decide_house_proposal(uuid, boolean) to authenticated;

alter publication supabase_realtime add table public.house_proposals;
