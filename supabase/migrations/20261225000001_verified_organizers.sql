-- =============================================================================
-- Verified organizers (clubs, festivals, promoters). The app stays free for
-- everyone; a verified account can also post official public events with a
-- ticket link, shown under "Recommended" on Home.
--
-- * profiles.is_verified_organizer is set by an admin only (SQL Editor /
--   service role). A signed-in user can never turn it on, whatever they send.
-- * Only a verified host can post an 'official_event' or have one featured.
-- * Public, still-on official events can be read by any signed-in user.
-- Safe to run more than once.
-- =============================================================================

alter table public.profiles add column if not exists is_verified_organizer boolean not null default false;

alter table public.events add column if not exists event_kind text not null default 'party';
alter table public.events add column if not exists ticket_url text;
alter table public.events add column if not exists is_featured boolean not null default false;
do $$ begin
  alter table public.events add constraint events_event_kind_check check (event_kind in ('party', 'official_event'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.events add constraint events_ticket_url_check
    check (ticket_url is null or (ticket_url ~* '^https?://\S+$' and char_length(ticket_url) <= 500));
exception when duplicate_object then null; end $$;

create index if not exists events_recommended_idx on public.events (is_featured desc, starts_at)
  where visibility = 'public' and canceled_at is null and (event_kind = 'official_event' or is_featured);

-- -----------------------------------------------------------------------------
-- The verified flag: requests from the app (roles anon / authenticated) keep
-- whatever the row had (false for a new profile). Runs as the caller on purpose
-- (no security definer), so current_user is the request's role.
-- -----------------------------------------------------------------------------
create or replace function public.tg_profiles_lock_verified()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('anon', 'authenticated') then
    new.is_verified_organizer := case when tg_op = 'UPDATE' then old.is_verified_organizer else false end;
  end if;
  return new;
end $$;
revoke execute on function public.tg_profiles_lock_verified() from public, anon, authenticated;
drop trigger if exists profiles_lock_verified on public.profiles;
create trigger profiles_lock_verified before insert or update on public.profiles
  for each row execute function public.tg_profiles_lock_verified();

-- -----------------------------------------------------------------------------
-- Official / featured events need a verified host. Checked when the event is
-- created, or when its kind, featured flag or host changes (so an organizer who
-- loses the badge can still fix a typo in an old event).
-- -----------------------------------------------------------------------------
create or replace function public.tg_events_official_check()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.event_kind = 'official_event' or new.is_featured)
     and (tg_op = 'INSERT'
          or new.event_kind is distinct from old.event_kind
          or new.is_featured is distinct from old.is_featured
          or new.host_id is distinct from old.host_id)
     and not exists (select 1 from profiles where id = new.host_id and is_verified_organizer) then
    raise exception 'Only verified organizers can post events';
  end if;
  return new;
end $$;
revoke execute on function public.tg_events_official_check() from public, anon, authenticated;
drop trigger if exists events_official_check on public.events;
create trigger events_official_check before insert or update on public.events
  for each row execute function public.tg_events_official_check();

-- -----------------------------------------------------------------------------
-- Anyone signed in can read a public official (or featured) event that is still
-- on: it's a public listing, address included. Guest lists, potluck etc. stay
-- members-only through their own policies.
-- -----------------------------------------------------------------------------
drop policy if exists events_read_official on public.events;
create policy events_read_official on public.events for select to authenticated
  using (
    visibility = 'public'
    and canceled_at is null
    and (event_kind = 'official_event' or is_featured)
    and not public.is_blocked(auth.uid(), host_id)
  );

notify pgrst, 'reload schema';
