-- =============================================================================
-- Guest join: open a party's invite link, type a name, and you're on the list —
-- no account. Uses Supabase Anonymous Sign-Ins: the guest gets a real auth.uid()
-- (role "authenticated", auth.users.is_anonymous = true), so every existing
-- auth.uid()-based policy keeps working, and upgrading later (link Google, or
-- add an email) keeps the same id — RSVP, "who brings what", music links stay.
--
-- A guest CAN: join the party whose invite link they opened (if the host allows
-- guests), RSVP, see that party's list, bring something, share music links,
-- add receipts — exactly what any guest on the list can.
-- A guest CANNOT: create parties or nights out, browse Discover / nearby /
-- other parties, search people, make friends or groups, post memories, upload
-- an avatar or cover, or be made co-host / host.
--
-- "Guest" is read from auth.users (not the JWT), so the moment someone links an
-- account they stop being a guest, even before their token refreshes.
-- Safe to run more than once.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Invite codes: 8 characters, lower case, no look-alikes (0/o, 1/l/i).
-- Existing parties keep their codes so links already sent keep working; new
-- parties and "new link" get the short form. Codes are matched case-insensitively.
-- -----------------------------------------------------------------------------
-- Definer: the uniqueness check must see every party's code, not just the caller's.
create or replace function public.gen_invite_code()
returns text language plpgsql volatile security definer set search_path = public as $$
declare
  alphabet constant text := 'abcdefghjkmnpqrstuvwxyz23456789';  -- 31 characters
  b bytea;
  code text;
begin
  loop
    b := uuid_send(gen_random_uuid());  -- 16 random bytes, no pgcrypto needed
    code := '';
    for i in 0..7 loop
      code := code || substr(alphabet, 1 + get_byte(b, i) % 31, 1);
    end loop;
    exit when not exists (select 1 from events where invite_code = code);
  end loop;
  return code;
end $$;
-- Runs as the column default of whoever creates a party.
revoke execute on function public.gen_invite_code() from public, anon;
grant execute on function public.gen_invite_code() to authenticated;

alter table public.events alter column invite_code set default public.gen_invite_code();
-- Every party already has a code (the column was always NOT NULL with a default);
-- this only matters if a row somehow lacks one.
update public.events set invite_code = public.gen_invite_code() where invite_code is null or invite_code = '';

-- The host's switch: guests without an account may join through the link.
alter table public.events add column if not exists allow_guests boolean not null default true;

create or replace function public.regenerate_invite_code(p_event uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_code text := gen_invite_code();
begin
  if not is_event_host(p_event) then raise exception 'Only the host can do that'; end if;
  update events set invite_code = v_code where id = p_event;
  return v_code;
end;
$$;

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------
/** The caller is signed in anonymously (a guest without an account). */
create or replace function public.is_guest()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select u.is_anonymous from auth.users u where u.id = auth.uid()), false);
$$;
revoke execute on function public.is_guest() from public, anon;
grant execute on function public.is_guest() to authenticated;

/** That user is a guest without an account. */
create or replace function public.is_guest_user(uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select u.is_anonymous from auth.users u where u.id = uid), false);
$$;
revoke execute on function public.is_guest_user(uuid) from public, anon;
grant execute on function public.is_guest_user(uuid) to authenticated;

/** The caller and that user are on the same party's list. */
create or replace function public.shares_event_with(uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from event_guests a
    join event_guests b on b.event_id = a.event_id
    where a.user_id = auth.uid() and b.user_id = uid
  );
$$;
revoke execute on function public.shares_event_with(uuid) from public, anon;
grant execute on function public.shares_event_with(uuid) to authenticated;

-- profiles.is_guest: for the "(Guest)" badge on lists. Always derived from
-- auth.users (nobody can set it by hand) and cleared the moment they link an account.
alter table public.profiles add column if not exists is_guest boolean not null default false;

create or replace function public.tg_profiles_guest_flag()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.is_guest := is_guest_user(new.id);
  return new;
end $$;
revoke execute on function public.tg_profiles_guest_flag() from public, anon, authenticated;
drop trigger if exists profiles_guest_flag on public.profiles;
create trigger profiles_guest_flag before insert or update on public.profiles
  for each row execute function public.tg_profiles_guest_flag();

-- Only fires when is_anonymous flips (account linked); never on sign-in/sign-up.
create or replace function public.tg_auth_user_guest_flag()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update profiles set is_guest = false where id = new.id;  -- the trigger above recomputes it
  return new;
end $$;
revoke execute on function public.tg_auth_user_guest_flag() from public, anon, authenticated;
drop trigger if exists on_auth_user_guest_flag on auth.users;
create trigger on_auth_user_guest_flag after update of is_anonymous on auth.users
  for each row execute function public.tg_auth_user_guest_flag();

-- -----------------------------------------------------------------------------
-- Reads: a guest only sees their own parties and the people on them.
-- (Restrictive policies narrow the existing permissive ones; full accounts
-- are unaffected.)
-- -----------------------------------------------------------------------------
drop policy if exists events_guest_scope on public.events;
create policy events_guest_scope on public.events as restrictive for select to authenticated
  using (not (select public.is_guest()) or public.is_event_member(id));

drop policy if exists profiles_guest_scope on public.profiles;
create policy profiles_guest_scope on public.profiles as restrictive for select to authenticated
  using (not (select public.is_guest()) or id = auth.uid() or public.shares_event_with(id));

drop policy if exists outings_no_guests on public.outings;
create policy outings_no_guests on public.outings as restrictive for all to authenticated
  using (not (select public.is_guest())) with check (not (select public.is_guest()));

-- Avatars, covers and memory photos belong to full profiles.
drop policy if exists storage_no_guest_uploads on storage.objects;
create policy storage_no_guest_uploads on storage.objects as restrictive for insert to authenticated
  with check (bucket_id not in ('avatars', 'covers', 'memories') or not (select public.is_guest()));

-- -----------------------------------------------------------------------------
-- Writes: triggers, so they also hold for security-definer RPCs
-- (create_outing, send_friend_request, join_public_event…), which bypass RLS.
-- -----------------------------------------------------------------------------
create or replace function public.tg_no_guests()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if is_guest() then raise exception 'Create an account to do that'; end if;
  return new;
end $$;
revoke execute on function public.tg_no_guests() from public, anon, authenticated;

drop trigger if exists no_guests on public.events;
create trigger no_guests before insert on public.events
  for each row execute function public.tg_no_guests();
drop trigger if exists no_guests on public.outings;
create trigger no_guests before insert on public.outings
  for each row execute function public.tg_no_guests();
drop trigger if exists no_guests on public.outing_joins;
create trigger no_guests before insert on public.outing_joins
  for each row execute function public.tg_no_guests();
drop trigger if exists no_guests on public.friend_groups;
create trigger no_guests before insert on public.friend_groups
  for each row execute function public.tg_no_guests();
drop trigger if exists no_guests on public.friend_group_members;
create trigger no_guests before insert on public.friend_group_members
  for each row execute function public.tg_no_guests();
drop trigger if exists no_guests on public.event_memories;
create trigger no_guests before insert on public.event_memories
  for each row execute function public.tg_no_guests();

-- Friendships: a guest can't send, accept or block, and nobody can befriend a guest.
create or replace function public.tg_friendship_no_guests()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if is_guest() or is_guest_user(new.user_a) or is_guest_user(new.user_b) then
    raise exception 'Create an account to do that';
  end if;
  return new;
end $$;
revoke execute on function public.tg_friendship_no_guests() from public, anon, authenticated;
drop trigger if exists friendship_no_guests on public.friendships;
create trigger friendship_no_guests before insert or update on public.friendships
  for each row execute function public.tg_friendship_no_guests();

-- Co-hosting and taking over a party need an account.
create or replace function public.tg_cohost_no_guests()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if is_guest_user(new.user_id) then raise exception 'Guests need an account to co-host'; end if;
  return new;
end $$;
revoke execute on function public.tg_cohost_no_guests() from public, anon, authenticated;
drop trigger if exists cohost_no_guests on public.event_cohosts;
create trigger cohost_no_guests before insert or update on public.event_cohosts
  for each row execute function public.tg_cohost_no_guests();

create or replace function public.tg_events_host_not_guest()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.host_id is distinct from old.host_id and is_guest_user(new.host_id) then
    raise exception 'Guests need an account to host';
  end if;
  return new;
end $$;
revoke execute on function public.tg_events_host_not_guest() from public, anon, authenticated;
drop trigger if exists events_host_not_guest on public.events;
create trigger events_host_not_guest before update of host_id on public.events
  for each row execute function public.tg_events_host_not_guest();

-- A guest gets onto a list only through an invite link (join_as_guest /
-- join_event_by_code set krowd.invite_join for their transaction), and only
-- for a party whose host allows guests. Not Discover, not public events.
create or replace function public.tg_guest_via_invite()
returns trigger language plpgsql security definer set search_path = public as $$
declare e events;
begin
  if not is_guest_user(new.user_id) then return new; end if;
  if coalesce(current_setting('krowd.invite_join', true), '') <> 'on' then
    raise exception 'Create an account to do that';
  end if;
  select * into e from events where id = new.event_id;
  if not e.allow_guests or e.event_kind is distinct from 'party' then
    raise exception 'Guest access is off for this party';
  end if;
  return new;
end $$;
revoke execute on function public.tg_guest_via_invite() from public, anon, authenticated;
drop trigger if exists guest_via_invite on public.event_guests;
create trigger guest_via_invite before insert on public.event_guests
  for each row execute function public.tg_guest_via_invite();

-- -----------------------------------------------------------------------------
-- Invite preview — callable signed out (anon). Only what the invite card shows:
-- no exact address, no guest names. Expired / cancelled parties don't resolve.
-- -----------------------------------------------------------------------------
create or replace function public.get_event_by_invite_code(p_code text)
returns table (
  id uuid, title text, theme text, description text,
  starts_at timestamptz, ends_at timestamptz,
  area text, venue_name text, banner_url text,
  host_name text, host_avatar text,
  going_count int, allow_guests boolean, is_member boolean
)
language sql stable security definer set search_path = public as $$
  select e.id, e.title, e.theme, left(e.description, 280),
         e.starts_at, e.ends_at,
         coalesce(e.area, e.county),
         case when e.venue_public then e.place_name end,
         coalesce(e.cover_url, case when e.venue_public then e.place_photo_url end),
         p.display_name, p.avatar_url,
         event_headcount(e.id),
         e.allow_guests and e.event_kind = 'party',
         auth.uid() is not null
           and exists (select 1 from event_guests g where g.event_id = e.id and g.user_id = auth.uid())
  from events e
  join profiles p on p.id = e.host_id
  where e.invite_code = lower(btrim(p_code))
    and char_length(btrim(p_code)) between 6 and 16
    and e.canceled_at is null
    and greatest(e.starts_at + interval '12 hours', coalesce(e.ends_at, e.starts_at)) > now()
    and (auth.uid() is null or not is_blocked(auth.uid(), e.host_id));
$$;
revoke execute on function public.get_event_by_invite_code(text) from public;
grant execute on function public.get_event_by_invite_code(text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- join_as_guest: right after signInAnonymously(). Creates the guest's profile
-- (username guest_xxxxxxxxxxxx, the name they typed) and puts them on the list
-- as going (or invited, if the party is full) — in one transaction.
-- -----------------------------------------------------------------------------
create or replace function public.join_as_guest(p_code text, p_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_event events;
begin
  if me is null then raise exception 'Sign in first'; end if;
  if not is_guest() then raise exception 'You already have an account'; end if;
  if char_length(v_name) < 2 or char_length(v_name) > 30 or v_name ~ '[[:cntrl:]<>]' then
    raise exception 'Your name must be 2 to 30 characters';
  end if;

  select * into v_event from events where invite_code = lower(btrim(p_code));
  if not found or v_event.canceled_at is not null
     or greatest(v_event.starts_at + interval '12 hours', coalesce(v_event.ends_at, v_event.starts_at)) < now() then
    raise exception 'This invite link is invalid or expired';
  end if;
  if not v_event.allow_guests or v_event.event_kind is distinct from 'party' then
    raise exception 'Guest access is off for this party';
  end if;

  insert into profiles (id, username, display_name)
  values (me, 'guest_' || substr(replace(me::text, '-', ''), 1, 12), v_name)
  on conflict (id) do update set display_name = excluded.display_name;

  perform set_config('krowd.invite_join', 'on', true);
  insert into event_guests (event_id, user_id, invited_by, status)
  values (v_event.id, me, me, 'invited')
  on conflict (event_id, user_id) do nothing;

  -- Straight to "going"; if the party is full they stay invited and can pick later.
  begin
    perform rsvp(v_event.id, 'going');
  exception when others then null;
  end;
  return v_event.id;
end;
$$;
revoke execute on function public.join_as_guest(text, text) from public, anon;
grant execute on function public.join_as_guest(text, text) to authenticated;

-- Same as before, plus: case-insensitive codes, no cancelled parties, and a guest
-- (already signed in anonymously) joining another party through its link.
create or replace function public.join_event_by_code(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_event events;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into v_event from events where invite_code = lower(btrim(p_code));
  if not found or v_event.canceled_at is not null or v_event.starts_at < now() - interval '12 hours' then
    raise exception 'This invite link is invalid or expired';
  end if;
  if is_blocked(auth.uid(), v_event.host_id) then raise exception 'Not allowed'; end if;
  perform set_config('krowd.invite_join', 'on', true);
  insert into event_guests (event_id, user_id, invited_by, status)
  values (v_event.id, auth.uid(), auth.uid(), 'invited')
  on conflict (event_id, user_id) do nothing;
  return v_event.id;
end;
$$;
revoke execute on function public.join_event_by_code(text) from public, anon;
grant execute on function public.join_event_by_code(text) to authenticated;

-- -----------------------------------------------------------------------------
-- Discover is for accounts: same functions as 20261228000001, plus "not a guest".
-- -----------------------------------------------------------------------------
create or replace function public.discover_events(
  p_lat double precision,
  p_lng double precision,
  p_radius_m double precision default 10000,
  p_county text default null
) returns table (
  id uuid, title text, theme text, starts_at timestamptz, area text,
  host_id uuid, host_name text, host_avatar text,
  going_count int, capacity smallint, distance_m double precision,
  approx_lat double precision, approx_lng double precision, joined boolean,
  venue_name text, banner_url text, ticket_price numeric,
  county text, currency text, ends_at timestamptz
)
language sql stable security definer set search_path = public, extensions as $$
  select e.id, e.title, e.theme, e.starts_at, e.area,
         e.host_id, p.display_name, p.avatar_url,
         event_headcount(e.id), e.capacity,
         st_distance(e.location, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography),
         round(e.lat::numeric, 2)::double precision, round(e.lng::numeric, 2)::double precision,
         exists (select 1 from event_guests g where g.event_id = e.id and g.user_id = auth.uid()),
         case when e.venue_public then e.place_name end,
         coalesce(e.cover_url, case when e.venue_public then e.place_photo_url end),
         e.ticket_price,
         e.county, e.currency, e.ends_at
  from events e
  join profiles p on p.id = e.host_id
  where e.visibility = 'public'
    and greatest(e.starts_at + interval '3 hours', coalesce(e.ends_at, e.starts_at)) > now()
    and e.location is not null
    and auth.uid() is not null
    and not is_guest()
    and not is_blocked(auth.uid(), e.host_id)
    and (
      (p_county is not null and e.county = p_county)
      or st_dwithin(
        e.location,
        st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography,
        least(greatest(p_radius_m, 500), 50000)
      )
    )
  order by e.starts_at
  limit 150;
$$;

create or replace function public.public_event_preview(p_event uuid)
returns table (
  id uuid, title text, theme text, description text, starts_at timestamptz, area text,
  host_id uuid, host_name text, host_avatar text, going_count int, capacity smallint,
  approx_lat double precision, approx_lng double precision,
  venue_name text, banner_url text, ticket_price numeric,
  county text, currency text, ends_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select e.id, e.title, e.theme, e.description, e.starts_at, e.area,
         e.host_id, p.display_name, p.avatar_url, event_headcount(e.id), e.capacity,
         round(e.lat::numeric, 2)::double precision, round(e.lng::numeric, 2)::double precision,
         case when e.venue_public then e.place_name end,
         coalesce(e.cover_url, case when e.venue_public then e.place_photo_url end),
         e.ticket_price,
         e.county, e.currency, e.ends_at
  from events e
  join profiles p on p.id = e.host_id
  where e.id = p_event
    and e.visibility = 'public'
    and greatest(e.starts_at + interval '3 hours', coalesce(e.ends_at, e.starts_at)) > now()
    and auth.uid() is not null
    and not is_guest()
    and not is_blocked(auth.uid(), e.host_id);
$$;

revoke execute on function public.discover_events(double precision, double precision, double precision, text) from public, anon;
revoke execute on function public.public_event_preview(uuid) from public, anon;
grant execute on function public.discover_events(double precision, double precision, double precision, text) to authenticated;
grant execute on function public.public_event_preview(uuid) to authenticated;

notify pgrst, 'reload schema';
