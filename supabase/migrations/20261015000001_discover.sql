-- =============================================================================
-- Discover — public parties and "looking for company" outings, so people
-- without friends on the app can still find a night out.
--
-- A public party is listed for anyone nearby, but only through RPCs that
-- return safe columns: the exact address stays visible to guests only.
-- =============================================================================

create type public.event_visibility as enum ('private', 'public');

alter table public.events
  add column visibility public.event_visibility not null default 'private',
  add column capacity smallint check (capacity between 2 and 500),
  add column area text check (char_length(area) <= 80);   -- neighbourhood/city shown before joining

create index events_public_idx on public.events using gist (location) where visibility = 'public';

-- An outing can be a plain "I want to go out tonight, who's in?" without a venue yet.
alter table public.outings alter column venue_name drop not null;

-- Seats taken at a party: going guests plus their +1s.
create or replace function public.event_headcount(eid uuid)
returns int language sql stable security definer set search_path = public as $$
  select coalesce(sum(1 + plus_ones), 0)::int from event_guests where event_id = eid and status = 'going';
$$;

-- -----------------------------------------------------------------------------
-- Public party cards (no address, location rounded to ~1 km)
-- -----------------------------------------------------------------------------
create or replace function public.discover_events(
  p_lat double precision,
  p_lng double precision,
  p_radius_m double precision default 10000
) returns table (
  id uuid, title text, theme text, starts_at timestamptz, area text,
  host_id uuid, host_name text, host_avatar text,
  going_count int, capacity smallint, distance_m double precision,
  approx_lat double precision, approx_lng double precision, joined boolean
)
language sql stable security definer set search_path = public, extensions as $$
  select e.id, e.title, e.theme, e.starts_at, e.area,
         e.host_id, p.display_name, p.avatar_url,
         event_headcount(e.id), e.capacity,
         st_distance(e.location, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography),
         round(e.lat::numeric, 2)::double precision, round(e.lng::numeric, 2)::double precision,
         exists (select 1 from event_guests g where g.event_id = e.id and g.user_id = auth.uid())
  from events e
  join profiles p on p.id = e.host_id
  where e.visibility = 'public'
    and e.starts_at > now() - interval '3 hours'
    and e.location is not null
    and auth.uid() is not null
    and not is_blocked(auth.uid(), e.host_id)
    and st_dwithin(
      e.location,
      st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography,
      least(greatest(p_radius_m, 500), 50000)
    )
  order by e.starts_at
  limit 100;
$$;

-- Same card for one party, so a non-guest can open it from Discover.
create or replace function public.public_event_preview(p_event uuid)
returns table (
  id uuid, title text, theme text, description text, starts_at timestamptz, area text,
  host_id uuid, host_name text, host_avatar text, going_count int, capacity smallint,
  approx_lat double precision, approx_lng double precision
)
language sql stable security definer set search_path = public as $$
  select e.id, e.title, e.theme, e.description, e.starts_at, e.area,
         e.host_id, p.display_name, p.avatar_url, event_headcount(e.id), e.capacity,
         round(e.lat::numeric, 2)::double precision, round(e.lng::numeric, 2)::double precision
  from events e
  join profiles p on p.id = e.host_id
  where e.id = p_event
    and e.visibility = 'public'
    and e.starts_at > now() - interval '3 hours'
    and auth.uid() is not null
    and not is_blocked(auth.uid(), e.host_id);
$$;

-- Joining a public party puts you on the guest list as "going".
create or replace function public.join_public_event(p_event uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  v_event events;
begin
  if me is null then raise exception 'Sign in first'; end if;

  -- lock the party so two people can't take the last seat
  select * into v_event from events where id = p_event for update;
  if not found or v_event.visibility <> 'public' or v_event.starts_at < now() - interval '3 hours' then
    raise exception 'This party is not open';
  end if;
  if is_blocked(me, v_event.host_id) then raise exception 'Not allowed'; end if;
  if exists (select 1 from event_guests where event_id = p_event and user_id = me) then return; end if;
  if v_event.capacity is not null and event_headcount(p_event) >= v_event.capacity then
    raise exception 'This party is full';
  end if;

  insert into event_guests (event_id, user_id, invited_by, status, responded_at)
  values (p_event, me, me, 'going', now());
  insert into notifications (user_id, actor_id, kind, event_id, data)
  values (v_event.host_id, me, 'rsvp', p_event, jsonb_build_object('status', 'going', 'public', true));
end;
$$;

-- -----------------------------------------------------------------------------
-- RSVP — same as before, plus the capacity check for public parties
-- -----------------------------------------------------------------------------
create or replace function public.rsvp(
  p_event uuid,
  p_status public.rsvp_status,
  p_plus_ones int default 0,
  p_music jsonb default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  v_old public.rsvp_status;
  v_old_plus int;
  v_event events;
begin
  if p_status = 'invited' then raise exception 'Invalid RSVP status'; end if;

  select * into v_event from events where id = p_event for update;
  select status, plus_ones into v_old, v_old_plus from event_guests
  where event_id = p_event and user_id = me
  for update;
  if not found then raise exception 'You are not on the guest list for this event'; end if;

  if v_event.host_id = me and p_status <> 'going' then raise exception 'The host is always going'; end if;

  if p_status = 'going' and v_event.capacity is not null
     and event_headcount(p_event)
         - (case when v_old = 'going' then 1 + v_old_plus else 0 end)
         + 1 + coalesce(p_plus_ones, 0) > v_event.capacity then
    raise exception 'This party is full';
  end if;

  update event_guests set
    status = p_status,
    plus_ones = case when p_status = 'declined' then 0 else coalesce(p_plus_ones, 0) end,
    responded_at = now()
  where event_id = p_event and user_id = me;

  if p_music is not null then
    insert into rsvp_music (event_id, user_id, prefs)
    values (p_event, me, validate_music_prefs(p_music))
    on conflict (event_id, user_id) do update set prefs = excluded.prefs, updated_at = now();
  end if;

  if p_status = 'declined' then
    delete from potluck_claims where event_id = p_event and user_id = me;
  end if;

  if me <> v_event.host_id and p_status is distinct from v_old then
    insert into notifications (user_id, actor_id, kind, event_id, data)
    values (v_event.host_id, me, 'rsvp', p_event, jsonb_build_object('status', p_status));
  end if;
end;
$$;

revoke execute on function public.event_headcount(uuid) from public, anon;
revoke execute on function public.discover_events(double precision, double precision, double precision) from public, anon;
revoke execute on function public.public_event_preview(uuid) from public, anon;
revoke execute on function public.join_public_event(uuid) from public, anon;
grant execute on function public.event_headcount(uuid) to authenticated;
grant execute on function public.discover_events(double precision, double precision, double precision) to authenticated;
grant execute on function public.public_event_preview(uuid) to authenticated;
grant execute on function public.join_public_event(uuid) to authenticated;
