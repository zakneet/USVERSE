-- Sign-up carries the person's language and time zone, so a profile starts right
-- even when the account waits for its email to be confirmed (no session yet to
-- update it from the phone). Both are checked: anything unknown falls back to
-- the defaults.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  lang text := meta->>'locale';
  tz text := left(meta->>'timezone', 64);
begin
  if lang is null or lang not in ('en', 'fr', 'ar') then lang := 'en'; end if;
  if tz is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = tz) then tz := 'UTC'; end if;
  insert into public.profiles(id, display_name, locale, timezone)
    values (new.id, coalesce(left(meta->>'display_name', 60), ''), lang, tz);
  insert into public.memory_reminders(user_id) values (new.id);
  return new;
end $$;
