-- The hosted Supabase project does not give the API roles table privileges by
-- default, while the local stack does. Every earlier
-- migration was written (and tested) against those defaults, so the hosted app
-- failed with "permission denied for table profiles". This grants the signed-in
-- role exactly what the local, tested database grants it; row-level security
-- still decides which rows each partner sees. The anonymous role gets no table
-- access: nothing is read before sign-in. Re-running it changes nothing.

grant delete, insert, select, update on public.couple_events to authenticated;
grant delete, insert, select, update on public.couple_members to authenticated;
grant delete, insert, select, update on public.couple_world to authenticated;
grant delete, insert, select on public.couples to authenticated;
grant select on public.date_likes to authenticated;
grant select on public.future_items to authenticated;
grant select on public.future_steps to authenticated;
grant select on public.game_moves to authenticated;
grant select on public.game_sessions to authenticated;
grant select on public.house_comments to authenticated;
grant delete, insert, select, update on public.house_ops to authenticated;
grant delete, select on public.house_projects to authenticated;
grant delete, select on public.house_proposals to authenticated;
grant delete, insert, select, update on public.house_versions to authenticated;
grant delete, insert, select, update on public.invitations to authenticated;
grant select on public.letter_bodies to authenticated;
grant select on public.letters to authenticated;
grant delete, insert, select on public.memory_folders to authenticated;
grant delete, insert, select on public.memory_items to authenticated;
grant delete, insert, select, update on public.memory_reminders to authenticated;
grant delete, insert, select, update on public.mood_checkins to authenticated;
grant delete, insert, select on public.nudges to authenticated;
grant select on public.parallel_answers to authenticated;
grant select on public.parallel_entries to authenticated;
grant select on public.planned_dates to authenticated;
grant delete, insert, select, update on public.private_notes to authenticated;
grant delete, insert, select on public.profiles to authenticated;
grant select on public.push_events to authenticated;
grant select on public.push_tokens to authenticated;
grant select on public.trackers to authenticated;

-- Columns clients may write directly (earlier migrations already grant these;
-- repeated so this file alone gives a fresh project the full set).
grant update (name, started_on) on public.couples to authenticated;
grant insert (couple_id, id, name, style) on public.house_projects to authenticated;
grant update (favorite, name, style) on public.house_projects to authenticated;
grant insert (couple_id, ops, project_id, title) on public.house_proposals to authenticated;
grant update (cover_item_id, emoji, latitude, longitude, place_detail, place_name, tint, title, visited_on) on public.memory_folders to authenticated;
grant update (body, caption, sticker, taken_at) on public.memory_items to authenticated;
grant update (seen_at) on public.nudges to authenticated;
grant update (accent, avatar, display_name, locale, nickname, notification_previews, onboarded, presentation, pronouns, push_love, push_plans, push_play, timezone) on public.profiles to authenticated;

-- The Edge Functions (push notifications) use the service role.
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Tables added by later migrations start with the same defaults as on the local
-- stack (migrations then revoke what clients must not do).
alter default privileges for role postgres in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges for role postgres in schema public grant all on tables to service_role;
alter default privileges for role postgres in schema public grant usage, select on sequences to authenticated, service_role;
