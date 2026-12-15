-- Partner profile and couple changes stream to the other device (RLS applies).
alter publication supabase_realtime add table public.profiles, public.couples;

-- ───────────────────────────────── media janitor
-- Media files outlive their rows when a folder is deleted by the partner, the
-- space is closed or an upload never got its row. Each person can list and
-- remove only the files they uploaded themselves (storage delete policy is
-- owner-only), so every device cleans up its own uploads.
create or replace function public.my_orphaned_media() returns setof text
language sql stable security definer set search_path = public, storage as $$
  select o.name from storage.objects o
  where o.bucket_id = 'memories'
    and o.owner_id = (select auth.uid())::text
    and o.created_at < now() - interval '1 hour'
    and not exists (select 1 from public.memory_items i where i.storage_path = o.name)
  order by o.created_at
  limit 500;
$$;

-- Every file I uploaded (used before deleting my account).
create or replace function public.my_media_paths() returns setof text
language sql stable security definer set search_path = public, storage as $$
  select o.name from storage.objects o
  where o.bucket_id = 'memories' and o.owner_id = (select auth.uid())::text
  order by o.created_at
  limit 5000;
$$;

revoke all on function public.my_orphaned_media() from public, anon;
revoke all on function public.my_media_paths() from public, anon;
grant execute on function public.my_orphaned_media() to authenticated;
grant execute on function public.my_media_paths() to authenticated;
