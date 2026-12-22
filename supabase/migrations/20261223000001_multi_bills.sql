-- =============================================================================
-- Split bill, part 3: a shopper per shopping-list category, personal lines with
-- their own price, and several receipts per party (different shops / payers).
--   potluck_items.shopper_id           — who buys this list; null = the host.
--   potluck_contributions.is_personal  — only the person who asked for it pays.
--   potluck_contributions.personal_amount / bill_id
--                                      — its price and the receipt it was on;
--                                        set by the host / shopper / payer.
--   event_bills                        — now many per party: id, title, paid_by.
-- Personal lines are private: other guests only see the shared part.
-- Replaces event_bills.shopper_id from 20261222000001 (moved to the categories).
-- Safe to run more than once, and whether or not 20261222000001 ran.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Categories: who does the shopping
-- -----------------------------------------------------------------------------
alter table public.potluck_items add column if not exists shopper_id uuid references public.profiles on delete set null;

create or replace function public.tg_item_shopper()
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
revoke execute on function public.tg_item_shopper() from public, anon, authenticated;
drop trigger if exists item_shopper on public.potluck_items;
create trigger item_shopper before insert or update on public.potluck_items
  for each row execute function public.tg_item_shopper();

-- The caller shops this shopping-list category (picked, and still going).
create or replace function public.is_category_shopper(p_item uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from potluck_items i
    join event_guests g on g.event_id = i.event_id and g.user_id = i.shopper_id
    where i.id = p_item and i.mode = 'split_bill' and i.shopper_id = auth.uid() and g.status = 'going'
  );
$$;
-- …any shopping-list category of the party.
create or replace function public.is_event_shopper(p_event uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from potluck_items i
    join event_guests g on g.event_id = i.event_id and g.user_id = i.shopper_id
    where i.event_id = p_event and i.mode = 'split_bill' and i.shopper_id = auth.uid() and g.status = 'going'
  );
$$;
revoke execute on function public.is_category_shopper(uuid), public.is_event_shopper(uuid) from public, anon;
grant execute on function public.is_category_shopper(uuid), public.is_event_shopper(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Bills: many per party
-- -----------------------------------------------------------------------------
alter table public.event_bills add column if not exists id uuid not null default gen_random_uuid();
do $$
declare v_pk text;
begin
  select c.conname into v_pk
  from pg_constraint c
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
  where c.conrelid = 'public.event_bills'::regclass and c.contype = 'p'
    and array_length(c.conkey, 1) = 1 and a.attname = 'event_id';
  if v_pk is not null then
    execute format('alter table public.event_bills drop constraint %I', v_pk);
    alter table public.event_bills add constraint event_bills_pkey primary key (id);
  end if;
end $$;
alter table public.event_bills add column if not exists created_at timestamptz not null default now();
create index if not exists event_bills_event_idx on public.event_bills (event_id, created_at);

alter table public.event_bills add column if not exists title text
  check (title is null or char_length(btrim(title)) between 1 and 60);
alter table public.event_bills add column if not exists paid_by uuid references public.profiles on delete cascade;

-- Existing bills: paid by the old bill-level shopper if there was one, else the host.
-- Their shopper becomes the shopper of the party's shopping-list categories.
do $$ begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'event_bills' and column_name = 'shopper_id') then
    execute 'update public.potluck_items i set shopper_id = b.shopper_id
             from public.event_bills b
             where b.event_id = i.event_id and b.shopper_id is not null
               and i.mode = ''split_bill'' and i.shopper_id is null';
    execute 'update public.event_bills set paid_by = shopper_id where paid_by is null and shopper_id is not null';
  end if;
end $$;
update public.event_bills b set paid_by = e.host_id from public.events e where e.id = b.event_id and b.paid_by is null;
alter table public.event_bills alter column paid_by set default auth.uid();
alter table public.event_bills alter column paid_by set not null;

update public.event_bills set total_amount = 0 where total_amount is null;
alter table public.event_bills alter column total_amount set not null;

-- Drop the bill-level shopper (policy first: it depends on the column).
drop policy if exists bills_update on public.event_bills;
drop policy if exists bills_host_update on public.event_bills;
drop policy if exists bills_host_insert on public.event_bills;
drop policy if exists bills_host_delete on public.event_bills;
drop policy if exists bills_insert on public.event_bills;
drop policy if exists bills_delete on public.event_bills;
drop trigger if exists bill_shopper on public.event_bills;
drop function if exists public.tg_bill_shopper();
drop function if exists public.is_bill_shopper(uuid);
alter table public.event_bills drop column if exists shopper_id;

-- Whoever paid must be going.
create or replace function public.tg_bill_payer()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (tg_op = 'INSERT' or new.paid_by is distinct from old.paid_by)
     and not exists (select 1 from event_guests
                     where event_id = new.event_id and user_id = new.paid_by and status = 'going') then
    raise exception 'Whoever paid must be going to the party';
  end if;
  return new;
end $$;
revoke execute on function public.tg_bill_payer() from public, anon, authenticated;
drop trigger if exists bill_payer on public.event_bills;
create trigger bill_payer before insert or update on public.event_bills
  for each row execute function public.tg_bill_payer();

-- Members read every receipt. The host adds any; a shopper adds the ones they paid.
-- Whoever paid (or the host) edits and deletes it.
drop policy if exists bills_read on public.event_bills;
create policy bills_read on public.event_bills for select to authenticated
  using (public.is_event_member(event_id));
create policy bills_insert on public.event_bills for insert to authenticated
  with check (public.is_event_host(event_id) or (paid_by = auth.uid() and public.is_event_shopper(event_id)));
create policy bills_update on public.event_bills for update to authenticated
  using (public.is_event_host(event_id) or (paid_by = auth.uid() and public.is_event_member(event_id)))
  with check (public.is_event_host(event_id) or paid_by = auth.uid());
create policy bills_delete on public.event_bills for delete to authenticated
  using (public.is_event_host(event_id) or (paid_by = auth.uid() and public.is_event_member(event_id)));

-- -----------------------------------------------------------------------------
-- Lines: personal, priced on a receipt
-- -----------------------------------------------------------------------------
alter table public.potluck_contributions add column if not exists is_personal boolean not null default false;
alter table public.potluck_contributions add column if not exists personal_amount numeric(10, 2)
  check (personal_amount is null or personal_amount >= 0);
alter table public.potluck_contributions add column if not exists bill_id uuid references public.event_bills (id) on delete set null;
create index if not exists potluck_contributions_bill_idx on public.potluck_contributions (bill_id) where bill_id is not null;

-- The owner edits the text and "personal"; price and receipt go through set_contribution_price().
revoke update on public.potluck_contributions from anon, authenticated;
grant update (body, is_personal) on public.potluck_contributions to authenticated;

drop policy if exists contributions_insert on public.potluck_contributions;
create policy contributions_insert on public.potluck_contributions for insert to authenticated
  with check (
    user_id = auth.uid()
    and is_purchased = false and personal_amount is null and bill_id is null
    and exists (select 1 from public.potluck_items i where i.id = item_id and i.event_id = potluck_contributions.event_id)
    and (public.can_bring(event_id) or public.can_wish(item_id))
  );

-- Who may see someone else's personal line: the host, its category's shopper,
-- and whoever paid the receipt it's on.
create or replace function public.can_see_personal(p_item uuid, p_bill uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from potluck_items i join events e on e.id = i.event_id
                 where i.id = p_item and e.host_id = auth.uid())
      or public.is_category_shopper(p_item)
      or (p_bill is not null and exists (select 1 from event_bills where id = p_bill and paid_by = auth.uid()));
$$;
revoke execute on function public.can_see_personal(uuid, uuid) from public, anon;
grant execute on function public.can_see_personal(uuid, uuid) to authenticated;

drop policy if exists contributions_read on public.potluck_contributions;
create policy contributions_read on public.potluck_contributions for select to authenticated
  using (
    public.is_event_member(event_id)
    and (not is_personal or user_id = auth.uid() or public.can_see_personal(item_id, bill_id))
  );

create or replace function public.set_contribution_purchased(p_id uuid, p_value boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_event uuid; v_item uuid;
begin
  select event_id, item_id into v_event, v_item from potluck_contributions where id = p_id;
  if v_event is null then raise exception 'Item not found'; end if;
  if not (exists (select 1 from events where id = v_event and host_id = auth.uid()) or is_category_shopper(v_item)) then
    raise exception 'Only the host or the shopper can do that';
  end if;
  update potluck_contributions set is_purchased = coalesce(p_value, false) where id = p_id;
end $$;
revoke execute on function public.set_contribution_purchased(uuid, boolean) from public, anon;
grant execute on function public.set_contribution_purchased(uuid, boolean) to authenticated;

-- Price a personal line and put it on a receipt (null bill = take it off).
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
  if not (exists (select 1 from events where id = v.event_id and host_id = auth.uid())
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

-- What each receipt holds in personal lines, as a sum only: everyone needs it to
-- work out the shared part, nobody but the people above sees the lines.
create or replace function public.bill_personal_totals(p_event uuid)
returns table (bill_id uuid, personal_total numeric)
language sql stable security definer set search_path = public as $$
  select c.bill_id, sum(c.personal_amount)
  from potluck_contributions c
  where c.event_id = p_event and c.is_personal and c.bill_id is not null and c.personal_amount > 0
    and public.is_event_member(p_event)
  group by c.bill_id;
$$;
revoke execute on function public.bill_personal_totals(uuid) from public, anon;
grant execute on function public.bill_personal_totals(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Receipt photos: the host, a shopper, or anyone who paid a receipt of the party.
-- -----------------------------------------------------------------------------
create or replace function public.receipt_host(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from events
                 where id::text = split_part(p_name, '/', 1) and host_id = auth.uid())
      or exists (select 1 from potluck_items i
                 join event_guests g on g.event_id = i.event_id and g.user_id = i.shopper_id
                 where i.event_id::text = split_part(p_name, '/', 1) and i.mode = 'split_bill'
                   and i.shopper_id = auth.uid() and g.status = 'going')
      or exists (select 1 from event_bills
                 where event_id::text = split_part(p_name, '/', 1) and paid_by = auth.uid());
$$;
revoke execute on function public.receipt_host(text) from public, anon;
grant execute on function public.receipt_host(text) to authenticated;

notify pgrst, 'reload schema';
