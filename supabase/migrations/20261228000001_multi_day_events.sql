-- =============================================================================
-- Multi-day events (festivals, weekends). events.ends_at already exists (init,
-- with the check ends_at > starts_at); this makes Discover and the public preview
-- return it, and keeps a multi-day event listed until it ends instead of only
-- 3 hours past its start. One-night parties behave exactly as before.
-- Safe to run more than once.
-- =============================================================================

alter table public.events add column if not exists ends_at timestamptz;

drop function if exists public.discover_events(double precision, double precision, double precision, text);
create function public.discover_events(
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

drop function if exists public.public_event_preview(uuid);
create function public.public_event_preview(p_event uuid)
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
    and not is_blocked(auth.uid(), e.host_id);
$$;

revoke execute on function public.discover_events(double precision, double precision, double precision, text) from public, anon;
revoke execute on function public.public_event_preview(uuid) from public, anon;
grant execute on function public.discover_events(double precision, double precision, double precision, text) to authenticated;
grant execute on function public.public_event_preview(uuid) to authenticated;

notify pgrst, 'reload schema';
