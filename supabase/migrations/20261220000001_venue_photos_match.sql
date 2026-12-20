-- =============================================================================
-- Venue photos that actually reach the feed.
--
-- Before: a party / night out copied the venue photo into `place_photo_url` once,
-- at creation, and only when the picked place id matched a `venues` row exactly.
-- A venue whose photo was added later — or stored under another id (Google vs
-- OpenStreetMap, or added by hand) — never showed up: Discover drew the poster.
--
-- Now:
--   * venues get a normalised name key and a location, and `match_venue` finds a
--     photo by place id, else by name (case/diacritics/"Club"-insensitive) nearby;
--   * parties and nights out fill a missing photo from `venues` when saved;
--   * adding a photo to `venues` backfills every upcoming party / live night out
--     at that venue that still has none;
--   * a public `venues` Storage bucket for the photos we upload ourselves.
--
-- Add a venue photo (SQL editor or dashboard), e.g.:
--   insert into venues (place_id, name, lat, lng, city, photo_url, photo_source, photo_credit)
--   values ('pypa:interbelic', 'Interbelic', <lat>, <lng>, 'București',
--           '<SUPABASE_URL>/storage/v1/object/public/venues/bucuresti/interbelic.jpg', 'pypa', null);
-- =============================================================================

-- "Club Interbelic", "interbelic", "INTERBELIC Bar" → "interbelic"; "Caru' cu Bere" → "caru cu bere".
create or replace function public.venue_key(p text)
returns text language sql immutable parallel safe set search_path = '' as $$
  select btrim(regexp_replace(
    regexp_replace(
      regexp_replace(
        translate(lower(coalesce(p, '')), 'ăâîșşțţáàäãåéèëêíìïóòöôõúùüûçñ''’`', 'aaissttaaaaaeeeeiiiooooouuuucn'),
        '[^a-z0-9]+', ' ', 'g'),
      '\m(the|club|clubul|bar|barul|pub|lounge|cafe|caffe|bistro|terasa)\M', ' ', 'g'),
    '\s+', ' ', 'g'));
$$;

alter table public.venues drop constraint if exists venues_photo_source_check;
alter table public.venues add constraint venues_photo_source_check
  check (photo_source in ('community', 'wikimedia', 'pypa'));

alter table public.venues
  add column if not exists lat double precision,
  add column if not exists lng double precision,
  add column if not exists city text check (char_length(city) <= 100),
  add column if not exists name_key text generated always as (public.venue_key(name)) stored;
alter table public.venues
  add column if not exists location extensions.geography(point, 4326) generated always as (
    case when lat is not null and lng is not null
      then extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography
    end
  ) stored;
create index if not exists venues_name_key_idx on public.venues (name_key) where photo_url is not null;

-- Venues the old places function saved came with a place's coordinates only via
-- the parties held there; borrow them so name matching can check distance.
update public.venues v set lat = e.lat, lng = e.lng
from (select distinct on (google_place_id) google_place_id, lat, lng
      from public.events where google_place_id is not null and lat is not null
      order by google_place_id, created_at desc) e
where v.lat is null and e.google_place_id = v.place_id;

/**
 * The venue photo for a place: same place id first, then the same name within
 * 2 km (or anywhere, if either side has no coordinates), then a name that
 * contains / is contained in the other within 300 m. Nearest wins.
 */
create or replace function public.match_venue(p_place_id text, p_name text, p_lat double precision, p_lng double precision)
returns table (place_id text, photo_url text, photo_credit text)
language sql stable security definer set search_path = public, extensions as $$
  with q as (
    select public.venue_key(p_name) as k,
           case when p_lat is not null and p_lng is not null
             then st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography end as at
  )
  select v.place_id, v.photo_url, v.photo_credit
  from venues v, q
  where v.photo_url is not null
    and (
      v.place_id = p_place_id
      or (q.k <> '' and v.name_key = q.k
          and (v.location is null or q.at is null or st_dwithin(v.location, q.at, 2000)))
      or (length(q.k) >= 4 and length(v.name_key) >= 4 and v.location is not null and q.at is not null
          and st_dwithin(v.location, q.at, 300)
          and (' ' || q.k || ' ' like '% ' || v.name_key || ' %' or ' ' || v.name_key || ' ' like '% ' || q.k || ' %'))
    )
  order by coalesce(v.place_id = p_place_id, false) desc,
           (v.name_key = q.k) desc,
           case when v.location is not null and q.at is not null then st_distance(v.location, q.at) end nulls last
  limit 1;
$$;
revoke execute on function public.match_venue(text, text, double precision, double precision) from public, anon;
grant execute on function public.match_venue(text, text, double precision, double precision) to authenticated;

-- A party / night out saved without a photo picks one up from `venues`.
-- Parties only at public venues (a home party keeps its address and photo private).
create or replace function public.tg_fill_venue_photo()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  -- events.place_name / outings.venue_name
  v_name text := coalesce(to_jsonb(new) ->> 'place_name', to_jsonb(new) ->> 'venue_name');
begin
  if new.place_photo_url is not null or v_name is null then return new; end if;
  if coalesce((to_jsonb(new) ->> 'venue_public')::boolean, true) = false then return new; end if;
  select m.photo_url into new.place_photo_url from public.match_venue(new.google_place_id, v_name, new.lat, new.lng) m;
  return new;
end;
$$;
revoke execute on function public.tg_fill_venue_photo() from public, anon, authenticated;

drop trigger if exists event_fill_venue_photo on public.events;
create trigger event_fill_venue_photo before insert or update of place_name, google_place_id, lat, lng, venue_public, place_photo_url
  on public.events for each row execute function public.tg_fill_venue_photo();
drop trigger if exists outing_fill_venue_photo on public.outings;
create trigger outing_fill_venue_photo before insert or update of venue_name, google_place_id, lat, lng, place_photo_url
  on public.outings for each row execute function public.tg_fill_venue_photo();

-- A venue gets a photo → upcoming parties and live nights out there that had none get it too.
create or replace function public.tg_venue_backfill()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.photo_url is null then return new; end if;
  update events e set place_photo_url = new.photo_url
  where e.place_photo_url is null and e.venue_public and e.starts_at > now() - interval '2 days'
    and (e.google_place_id = new.place_id or public.venue_key(e.place_name) like '%' || new.name_key || '%')
    and (select m.place_id from public.match_venue(e.google_place_id, e.place_name, e.lat, e.lng) m) = new.place_id;
  update outings o set place_photo_url = new.photo_url
  where o.place_photo_url is null and o.expires_at > now()
    and (o.google_place_id = new.place_id or public.venue_key(o.venue_name) like '%' || new.name_key || '%')
    and (select m.place_id from public.match_venue(o.google_place_id, o.venue_name, o.lat, o.lng) m) = new.place_id;
  return new;
end;
$$;
revoke execute on function public.tg_venue_backfill() from public, anon, authenticated;

drop trigger if exists venue_backfill on public.venues;
create trigger venue_backfill after insert or update of photo_url, name, lat, lng on public.venues
  for each row execute function public.tg_venue_backfill();

-- One-time: everything already posted without a photo.
update public.events e
set place_photo_url = (select m.photo_url from public.match_venue(e.google_place_id, e.place_name, e.lat, e.lng) m)
where e.place_photo_url is null and e.venue_public and e.place_name is not null and e.starts_at > now() - interval '2 days';
update public.outings o
set place_photo_url = (select m.photo_url from public.match_venue(o.google_place_id, o.venue_name, o.lat, o.lng) m)
where o.place_photo_url is null and o.expires_at > now();

-- =============================================================================
-- STORAGE
-- venues/<city>/<slug>.jpg — PYPA's own venue photos. Public read; written only
-- from the dashboard / service role (no client insert policy).
-- =============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('venues', 'venues', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Free-tier guard: the app uploads ~200–400 KB JPEGs; anything far bigger is refused by Storage itself.
update storage.buckets
set file_size_limit = 2097152, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id in ('avatars', 'covers', 'memories');
