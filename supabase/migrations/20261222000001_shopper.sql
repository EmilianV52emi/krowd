-- =============================================================================
-- Split bill, part 2: who does the shopping, and lines that aren't split.
--   event_bills.shopper_id            — guest who buys and pays; null = the host.
--                                       Must be "going" when picked; loses the
--                                       rights below if they stop going.
--   potluck_contributions.is_personal — "personal (don't split)": the owner pays
--                                       for it themselves, it stays out of the total.
-- The shopper can tick lines, upload the receipt and edit total / split, but
-- can't hand the job to someone else or delete the bill.
-- Safe to run more than once.
-- =============================================================================

alter table public.event_bills add column if not exists shopper_id uuid references public.profiles on delete set null;
alter table public.potluck_contributions add column if not exists is_personal boolean not null default false;

-- Owners may now flip "personal" on their own line too (the update policy keeps it to their rows).
grant update (body, is_personal) on public.potluck_contributions to authenticated;

-- The caller is the bill's shopper and is still going.
create or replace function public.is_bill_shopper(p_event uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from event_bills b
    join event_guests g on g.event_id = b.event_id and g.user_id = b.shopper_id
    where b.event_id = p_event and b.shopper_id = auth.uid() and g.status = 'going'
  );
$$;
revoke execute on function public.is_bill_shopper(uuid) from public, anon;
grant execute on function public.is_bill_shopper(uuid) to authenticated;

-- Only someone going can be picked.
create or replace function public.tg_bill_shopper()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.shopper_id is not null
     and (tg_op = 'INSERT' or new.shopper_id is distinct from old.shopper_id)
     and not exists (select 1 from event_guests
                     where event_id = new.event_id and user_id = new.shopper_id and status = 'going') then
    raise exception 'The shopper must be going to the party';
  end if;
  return new;
end $$;
revoke execute on function public.tg_bill_shopper() from public, anon, authenticated;
drop trigger if exists bill_shopper on public.event_bills;
create trigger bill_shopper before insert or update on public.event_bills
  for each row execute function public.tg_bill_shopper();

-- The shopper edits the bill but must stay the shopper (only the host reassigns).
drop policy if exists bills_host_update on public.event_bills;
drop policy if exists bills_update on public.event_bills;
create policy bills_update on public.event_bills for update to authenticated
  using (public.is_event_host(event_id) or public.is_bill_shopper(event_id))
  with check (public.is_event_host(event_id) or (shopper_id = auth.uid() and public.is_bill_shopper(event_id)));

create or replace function public.set_contribution_purchased(p_id uuid, p_value boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_event uuid;
begin
  select event_id into v_event from potluck_contributions where id = p_id;
  if v_event is null then raise exception 'Item not found'; end if;
  if not (exists (select 1 from events where id = v_event and host_id = auth.uid()) or is_bill_shopper(v_event)) then
    raise exception 'Only the host or the shopper can do that';
  end if;
  update potluck_contributions set is_purchased = coalesce(p_value, false) where id = p_id;
end $$;
revoke execute on function public.set_contribution_purchased(uuid, boolean) from public, anon;
grant execute on function public.set_contribution_purchased(uuid, boolean) to authenticated;

-- Receipt writers: the host or the shopper (name kept so the storage policies stay as they are).
create or replace function public.receipt_host(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from events
                 where id::text = split_part(p_name, '/', 1) and host_id = auth.uid())
      or exists (select 1 from event_bills b
                 join event_guests g on g.event_id = b.event_id and g.user_id = b.shopper_id
                 where b.event_id::text = split_part(p_name, '/', 1) and b.shopper_id = auth.uid() and g.status = 'going');
$$;
revoke execute on function public.receipt_host(text) from public, anon;
grant execute on function public.receipt_host(text) to authenticated;

notify pgrst, 'reload schema';
