-- =============================================================================
-- Co-hosts: the host of a party (event_kind = 'party', never an official event)
-- can promote a guest to co-host. A co-host manages the party like the host —
-- details, invites, "who brings what", receipts, cancelling — but only the host
-- can delete it for good, hand the party over, or name / remove co-hosts.
--
-- How: is_event_host(event) now means "host or co-host"; every policy and
-- function that used it follows. The few things that stay with the host alone
-- check events.host_id directly (delete_event, the events_delete policy, the
-- cohost policies, and the host_id lock below).
-- Safe to run more than once.
-- =============================================================================

create table if not exists public.event_cohosts (
  event_id uuid not null references public.events on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
create index if not exists event_cohosts_user_idx on public.event_cohosts (user_id);
alter table public.event_cohosts enable row level security;

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------
/** The party's own host (not a co-host). */
create or replace function public.is_main_host(eid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from events where id = eid and host_id = auth.uid());
$$;
revoke execute on function public.is_main_host(uuid) from public, anon;
grant execute on function public.is_main_host(uuid) to authenticated;

/** Host or co-host: may manage the party. Every "host" policy goes through this. */
create or replace function public.is_event_host(eid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from events where id = eid and host_id = auth.uid())
      or exists (select 1 from event_cohosts where event_id = eid and user_id = auth.uid());
$$;

-- -----------------------------------------------------------------------------
-- event_cohosts: guests see who co-hosts; only the host names or removes them,
-- and a co-host can step down.
-- -----------------------------------------------------------------------------
drop policy if exists cohosts_read on public.event_cohosts;
create policy cohosts_read on public.event_cohosts for select to authenticated
  using (public.is_event_member(event_id) or public.is_main_host(event_id));
drop policy if exists cohosts_insert on public.event_cohosts;
create policy cohosts_insert on public.event_cohosts for insert to authenticated
  with check (public.is_main_host(event_id));
drop policy if exists cohosts_delete on public.event_cohosts;
create policy cohosts_delete on public.event_cohosts for delete to authenticated
  using (public.is_main_host(event_id) or user_id = auth.uid());

-- Only parties, only someone on the list who hasn't said no, never the host.
create or replace function public.tg_cohost_check()
returns trigger language plpgsql security definer set search_path = public as $$
declare e events;
begin
  select * into e from events where id = new.event_id;
  if not found then raise exception 'Party not found'; end if;
  if e.event_kind is distinct from 'party' then raise exception 'Co-hosts are only for parties'; end if;
  if new.user_id = e.host_id then raise exception 'The host is already the host'; end if;
  if not exists (select 1 from event_guests
                 where event_id = new.event_id and user_id = new.user_id and status in ('invited', 'going', 'maybe')) then
    raise exception 'A co-host must be on the guest list';
  end if;
  return new;
end $$;
revoke execute on function public.tg_cohost_check() from public, anon, authenticated;
drop trigger if exists cohost_check on public.event_cohosts;
create trigger cohost_check before insert or update on public.event_cohosts
  for each row execute function public.tg_cohost_check();

-- Leaving / being removed from the party, or saying no, ends co-hosting.
create or replace function public.tg_guest_drop_cohost()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    delete from event_cohosts where event_id = old.event_id and user_id = old.user_id;
    return old;
  end if;
  if new.status = 'declined' then
    delete from event_cohosts where event_id = new.event_id and user_id = new.user_id;
  end if;
  return new;
end $$;
revoke execute on function public.tg_guest_drop_cohost() from public, anon, authenticated;
drop trigger if exists guest_drop_cohost on public.event_guests;
create trigger guest_drop_cohost after delete or update of status on public.event_guests
  for each row execute function public.tg_guest_drop_cohost();

-- -----------------------------------------------------------------------------
-- events: co-hosts edit; only the host deletes (events_delete unchanged) or
-- hands the party to someone else. Turning a party into an official event
-- would orphan its co-hosts, so that's refused while it has any.
-- -----------------------------------------------------------------------------
drop policy if exists events_update on public.events;
create policy events_update on public.events for update to authenticated
  using (public.is_event_host(id)) with check (public.is_event_host(id));

create or replace function public.tg_events_host_lock()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.host_id is distinct from old.host_id and old.host_id is distinct from auth.uid()
     and auth.uid() is not null then
    raise exception 'Only the host can do that';
  end if;
  if new.event_kind = 'official_event' and old.event_kind is distinct from 'official_event'
     and exists (select 1 from event_cohosts where event_id = new.id) then
    raise exception 'Co-hosts are only for parties';
  end if;
  return new;
end $$;
revoke execute on function public.tg_events_host_lock() from public, anon, authenticated;
drop trigger if exists events_host_lock on public.events;
create trigger events_host_lock before update on public.events
  for each row execute function public.tg_events_host_lock();

-- -----------------------------------------------------------------------------
-- Guest list: anyone but the host can leave (co-hosts too); a host or co-host
-- removes others, but nobody removes the host.
-- -----------------------------------------------------------------------------
drop policy if exists guests_remove on public.event_guests;
create policy guests_remove on public.event_guests for delete to authenticated
  using (
    (user_id = auth.uid() and not public.is_main_host(event_id))                       -- leave
    or (public.is_event_host(event_id) and user_id <> auth.uid()
        and not exists (select 1 from public.events e where e.id = event_id and e.host_id = user_id))  -- remove a guest
  );

-- -----------------------------------------------------------------------------
-- Functions that checked events.host_id directly: now host or co-host.
-- (delete_event stays host-only on purpose.)
-- -----------------------------------------------------------------------------
create or replace function public.regenerate_invite_code(p_event uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_code text := substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
begin
  if not is_event_host(p_event) then raise exception 'Only the host can do that'; end if;
  update events set invite_code = v_code where id = p_event;
  return v_code;
end;
$$;

create or replace function public.cancel_event(p_event_id uuid, p_reason text default null)
returns int language plpgsql security definer set search_path = public as $$
declare
  e events;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_count int;
begin
  select * into e from events where id = p_event_id for update;
  if not found then raise exception 'Party not found'; end if;
  if not is_event_host(p_event_id) then raise exception 'Only the host can do that'; end if;
  if e.canceled_at is not null then return 0; end if;
  if char_length(v_reason) > 300 then v_reason := left(v_reason, 300); end if;

  update events set
    canceled_at = now(),
    cancel_reason = v_reason,
    visibility = 'private',
    reminder_sent = true
  where id = p_event_id;

  -- Everyone on the list but whoever cancelled hears about it (the host too, if a co-host did it).
  insert into notifications (user_id, actor_id, kind, event_id, data)
  select g.user_id, auth.uid(), 'event_canceled', e.id,
         jsonb_build_object('title', e.title, 'reason', v_reason, 'starts_at', e.starts_at)
  from event_guests g
  where g.event_id = e.id and g.user_id <> auth.uid();
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke execute on function public.cancel_event(uuid, text) from public, anon;
grant execute on function public.cancel_event(uuid, text) to authenticated;

create or replace function public.can_see_personal(p_item uuid, p_bill uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from potluck_items i where i.id = p_item and public.is_event_host(i.event_id))
      or public.is_category_shopper(p_item)
      or (p_bill is not null and exists (select 1 from event_bills where id = p_bill and paid_by = auth.uid()));
$$;

create or replace function public.set_contribution_purchased(p_id uuid, p_value boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_event uuid; v_item uuid;
begin
  select event_id, item_id into v_event, v_item from potluck_contributions where id = p_id;
  if v_event is null then raise exception 'Item not found'; end if;
  if not (is_event_host(v_event) or is_category_shopper(v_item)) then
    raise exception 'Only the host or the shopper can do that';
  end if;
  update potluck_contributions set is_purchased = coalesce(p_value, false) where id = p_id;
end $$;
revoke execute on function public.set_contribution_purchased(uuid, boolean) from public, anon;
grant execute on function public.set_contribution_purchased(uuid, boolean) to authenticated;

create or replace function public.set_contribution_price(p_id uuid, p_bill uuid, p_amount numeric)
returns void language plpgsql security definer set search_path = public as $$
declare v potluck_contributions%rowtype;
begin
  select * into v from potluck_contributions where id = p_id;
  if not found then raise exception 'Item not found'; end if;
  if not v.is_personal then raise exception 'Only personal items get their own price'; end if;
  if p_bill is not null and not exists (select 1 from event_bills where id = p_bill and event_id = v.event_id) then
    raise exception 'Receipt not found';
  end if;
  if not (is_event_host(v.event_id)
          or is_category_shopper(v.item_id)
          or exists (select 1 from event_bills where id = p_bill and paid_by = auth.uid())) then
    raise exception 'Only the host or the shopper can do that';
  end if;
  if p_amount is not null and (p_amount < 0 or p_amount >= 100000000) then
    raise exception 'Use a number like 182.50';
  end if;
  update potluck_contributions
  set bill_id = p_bill, personal_amount = case when p_bill is null then null else round(p_amount, 2) end
  where id = p_id;
end $$;
revoke execute on function public.set_contribution_price(uuid, uuid, numeric) from public, anon;
grant execute on function public.set_contribution_price(uuid, uuid, numeric) to authenticated;

create or replace function public.receipt_host(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from events
                 where id::text = split_part(p_name, '/', 1) and public.is_event_host(id))
      or exists (select 1 from potluck_items i
                 join event_guests g on g.event_id = i.event_id and g.user_id = i.shopper_id
                 where i.event_id::text = split_part(p_name, '/', 1) and i.mode = 'split_bill'
                   and i.shopper_id = auth.uid() and g.status = 'going')
      or exists (select 1 from event_bills
                 where event_id::text = split_part(p_name, '/', 1) and paid_by = auth.uid());
$$;
revoke execute on function public.receipt_host(text) from public, anon;
grant execute on function public.receipt_host(text) to authenticated;

-- Live updates when someone is made (or stops being) co-host.
do $$ begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'event_cohosts') then
    alter publication supabase_realtime add table public.event_cohosts;
  end if;
end $$;

notify pgrst, 'reload schema';
