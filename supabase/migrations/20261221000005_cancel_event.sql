-- =============================================================================
-- Cancelling a party (instead of deleting it): the party stays, marked cancelled
-- with an optional reason, so guests can open it and see why. Everyone on the
-- list gets a notice (and a push, through the existing send-push webhook).
-- Safe to run more than once.
-- =============================================================================

alter table public.events add column if not exists canceled_at timestamptz;
alter table public.events add column if not exists cancel_reason text;
do $$ begin
  alter table public.events add constraint events_cancel_reason_len check (cancel_reason is null or char_length(cancel_reason) <= 300);
exception when duplicate_object then null; end $$;

-- New notification kind. Same list as before plus 'event_canceled'.
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'friend_request', 'friend_accepted', 'event_invite', 'rsvp', 'potluck_claim',
  'outing_invite', 'outing_join', 'event_reminder', 'outing_cancelled', 'outing_changed',
  'post_shared', 'event_canceled'
));

-- Returns how many guests were told. Cancelling twice does nothing the second time.
create or replace function public.cancel_event(p_event_id uuid, p_reason text default null)
returns int language plpgsql security definer set search_path = public as $$
declare
  e events;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_count int;
begin
  select * into e from events where id = p_event_id for update;
  if not found then raise exception 'Party not found'; end if;
  if e.host_id is distinct from auth.uid() then raise exception 'Only the host can do that'; end if;
  if e.canceled_at is not null then return 0; end if;
  if char_length(v_reason) > 300 then v_reason := left(v_reason, 300); end if;

  update events set
    canceled_at = now(),
    cancel_reason = v_reason,
    -- Off Discover (and no more joining from there), and no "starts soon" reminder.
    visibility = 'private',
    reminder_sent = true
  where id = p_event_id;

  insert into notifications (user_id, actor_id, kind, event_id, data)
  select g.user_id, e.host_id, 'event_canceled', e.id,
         jsonb_build_object('title', e.title, 'reason', v_reason, 'starts_at', e.starts_at)
  from event_guests g
  where g.event_id = e.id and g.user_id <> e.host_id;
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke execute on function public.cancel_event(uuid, text) from public, anon;
grant execute on function public.cancel_event(uuid, text) to authenticated;

-- Nobody joins or answers a cancelled party, whatever path they take (invite, link, RSVP).
-- Leaving / being removed (delete) still works.
create or replace function public.tg_guest_not_canceled()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from events where id = new.event_id and canceled_at is not null)
     and (tg_op = 'INSERT' or new.status is distinct from old.status) then
    raise exception 'This party was canceled';
  end if;
  return new;
end $$;
revoke execute on function public.tg_guest_not_canceled() from public, anon, authenticated;
drop trigger if exists guest_not_canceled on public.event_guests;
create trigger guest_not_canceled before insert or update on public.event_guests
  for each row execute function public.tg_guest_not_canceled();

notify pgrst, 'reload schema';
