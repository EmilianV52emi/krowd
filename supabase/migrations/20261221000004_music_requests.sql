-- =============================================================================
-- The host can turn off guests' song suggestions (concerts, fixed DJ sets).
-- On by default, so existing parties keep working as before. Links already shared
-- stay visible; only new ones are refused while it's off.
-- Safe to run more than once.
-- =============================================================================

alter table public.events add column if not exists music_requests_enabled boolean not null default true;

create or replace function public.music_requests_on(eid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select music_requests_enabled from events where id = eid), false);
$$;
revoke execute on function public.music_requests_on(uuid) from public, anon;
grant execute on function public.music_requests_on(uuid) to authenticated;

-- Same as before (going / maybe, own row) plus the host's switch.
drop policy if exists tracks_insert on public.event_tracks;
create policy tracks_insert on public.event_tracks for insert to authenticated
  with check (user_id = auth.uid() and public.can_bring(event_id) and public.music_requests_on(event_id));

notify pgrst, 'reload schema';
