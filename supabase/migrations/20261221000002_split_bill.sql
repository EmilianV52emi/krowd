-- =============================================================================
-- Split bill: some "who brings what" categories become a shared shopping list.
-- Guests add what they want bought, the host ticks it off, uploads the receipt
-- and splits the total.
--   events.split_bill_enabled        — the party uses split bill at all
--   potluck_items.mode               — 'bring' (default) or 'split_bill'
--   potluck_contributions.is_purchased — host's tick on a shopping-list line
--   event_bills                      — one bill per party (total, split, receipt)
--   storage bucket "receipts"        — private, <event_id>/<file>, members read
-- Safe to run more than once.
-- =============================================================================

alter table public.events add column if not exists split_bill_enabled boolean not null default false;

alter table public.potluck_items add column if not exists mode text not null default 'bring';
do $$ begin
  alter table public.potluck_items add constraint potluck_items_mode_check check (mode in ('bring', 'split_bill'));
exception when duplicate_object then null; end $$;

alter table public.potluck_contributions add column if not exists is_purchased boolean not null default false;

-- Guests may only edit the text of their own line; the tick goes through
-- set_contribution_purchased(), which only the host can call successfully.
revoke update on public.potluck_contributions from anon, authenticated;
grant update (body) on public.potluck_contributions to authenticated;

create or replace function public.set_contribution_purchased(p_id uuid, p_value boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_event uuid;
begin
  select event_id into v_event from potluck_contributions where id = p_id;
  if v_event is null then raise exception 'Item not found'; end if;
  if not exists (select 1 from events where id = v_event and host_id = auth.uid()) then
    raise exception 'Only the host can do that';
  end if;
  update potluck_contributions set is_purchased = coalesce(p_value, false) where id = p_id;
end $$;
revoke execute on function public.set_contribution_purchased(uuid, boolean) from public, anon;
grant execute on function public.set_contribution_purchased(uuid, boolean) to authenticated;

-- Anyone on the list who hasn't declined can ask for something on a split-bill
-- list; "bring" categories still need going / maybe.
create or replace function public.can_wish(p_item uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from potluck_items i
    join events e on e.id = i.event_id
    join event_guests g on g.event_id = i.event_id and g.user_id = auth.uid()
    where i.id = p_item and i.mode = 'split_bill' and e.split_bill_enabled and g.status <> 'declined'
  );
$$;
revoke execute on function public.can_wish(uuid) from public, anon;
grant execute on function public.can_wish(uuid) to authenticated;

drop policy if exists contributions_insert on public.potluck_contributions;
create policy contributions_insert on public.potluck_contributions for insert to authenticated
  with check (
    user_id = auth.uid()
    and is_purchased = false
    and exists (select 1 from public.potluck_items i where i.id = item_id and i.event_id = potluck_contributions.event_id)
    and (public.can_bring(event_id) or public.can_wish(item_id))
  );
drop policy if exists contributions_update on public.potluck_contributions;
create policy contributions_update on public.potluck_contributions for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and (public.can_bring(event_id) or public.can_wish(item_id)));

-- -----------------------------------------------------------------------------
-- The bill
-- -----------------------------------------------------------------------------
create table if not exists public.event_bills (
  event_id uuid primary key references public.events on delete cascade,
  total_amount numeric(10, 2) check (total_amount is null or total_amount >= 0),
  currency text not null default 'RON' check (currency ~ '^[A-Z]{3}$'),
  -- null = split between everyone "going" (host included).
  split_count smallint check (split_count is null or split_count between 1 and 500),
  -- Path inside the private "receipts" bucket: <event_id>/<file>.jpg
  receipt_path text check (receipt_path is null or receipt_path like event_id::text || '/%'),
  updated_by uuid default auth.uid() references public.profiles on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.event_bills enable row level security;
-- Explicit, in case default privileges differ; RLS below decides what each row allows.
grant select, insert, update, delete on public.event_bills to authenticated;
revoke all on public.event_bills from anon;

drop policy if exists bills_read on public.event_bills;
create policy bills_read on public.event_bills for select to authenticated
  using (public.is_event_member(event_id));
drop policy if exists bills_host_insert on public.event_bills;
create policy bills_host_insert on public.event_bills for insert to authenticated
  with check (public.is_event_host(event_id));
drop policy if exists bills_host_update on public.event_bills;
create policy bills_host_update on public.event_bills for update to authenticated
  using (public.is_event_host(event_id)) with check (public.is_event_host(event_id));
drop policy if exists bills_host_delete on public.event_bills;
create policy bills_host_delete on public.event_bills for delete to authenticated
  using (public.is_event_host(event_id));

create or replace function public.tg_bill_touch()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
revoke execute on function public.tg_bill_touch() from public, anon, authenticated;
drop trigger if exists bill_touch on public.event_bills;
create trigger bill_touch before update on public.event_bills
  for each row execute function public.tg_bill_touch();

-- Guests see the total change live; rides on the event screen's existing channel.
do $$ begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'event_bills') then
    alter publication supabase_realtime add table public.event_bills;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Receipts: private bucket, receipts/<event_id>/<file>. Members read (signed
-- URLs), only the host writes.
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Text comparison, so a badly named object can never make a uuid cast fail.
create or replace function public.receipt_member(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from event_guests
                 where event_id::text = split_part(p_name, '/', 1) and user_id = auth.uid());
$$;
create or replace function public.receipt_host(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from events
                 where id::text = split_part(p_name, '/', 1) and host_id = auth.uid());
$$;
revoke execute on function public.receipt_member(text), public.receipt_host(text) from public, anon;
grant execute on function public.receipt_member(text), public.receipt_host(text) to authenticated;

drop policy if exists receipts_read on storage.objects;
create policy receipts_read on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and public.receipt_member(name));
drop policy if exists receipts_insert on storage.objects;
create policy receipts_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and public.receipt_host(name));
drop policy if exists receipts_update on storage.objects;
create policy receipts_update on storage.objects for update to authenticated
  using (bucket_id = 'receipts' and public.receipt_host(name));
drop policy if exists receipts_delete on storage.objects;
create policy receipts_delete on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and public.receipt_host(name));

-- Make the new columns / table visible to the API right away (otherwise PGRST204
-- "Could not find the 'split_bill_enabled' column … in the schema cache").
notify pgrst, 'reload schema';
