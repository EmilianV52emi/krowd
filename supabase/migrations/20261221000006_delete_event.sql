-- =============================================================================
-- Deleting a cancelled party for good. Only after it was cancelled (so guests were
-- told), and the "X cancelled Y: reason" notices survive: they're unlinked from the
-- party instead of being cascaded away with it (title + reason live in their data).
-- Safe to run more than once.
-- =============================================================================

create or replace function public.delete_event(p_event_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare e events;
begin
  select * into e from events where id = p_event_id for update;
  if not found then raise exception 'Party not found'; end if;
  if e.host_id is distinct from auth.uid() then raise exception 'Only the host can do that'; end if;
  if e.canceled_at is null then raise exception 'Cancel the party first, so guests are told'; end if;

  update notifications set event_id = null where event_id = p_event_id and kind = 'event_canceled';
  delete from events where id = p_event_id;
end $$;
revoke execute on function public.delete_event(uuid) from public, anon;
grant execute on function public.delete_event(uuid) to authenticated;

notify pgrst, 'reload schema';
