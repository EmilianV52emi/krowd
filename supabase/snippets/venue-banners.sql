-- =============================================================================
-- Krowd — banners: check + repair. Safe to run any number of times (SQL Editor).
--
-- Where a banner comes from (no `banner_url` column is needed):
--   events.cover_url        the host's own banner      → bucket `covers`
--   events.place_photo_url  the venue's photo          ┐
--   outings.place_photo_url the venue's photo          ├ filled from public.venues
--   venues.photo_url        PYPA's venue photo library ┘ → bucket `venues`
--   discover_events()/public_event_preview() return
--     banner_url = coalesce(cover_url, place_photo_url when the venue is public)
-- =============================================================================

-- 1. Buckets exist, are public (so /storage/v1/object/public/... URLs load for everyone,
--    no SELECT policy needed — and none is added for anon, which would let anyone LIST
--    every user's uploads), with the free-tier size / type limits.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('covers', 'covers', true, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('venues', 'venues', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 2. Check: buckets and how many files each holds.
select b.id, b.public, b.file_size_limit, count(o.id) as files
from storage.buckets b
left join storage.objects o on o.bucket_id = b.id
where b.id in ('covers', 'venues')
group by b.id, b.public, b.file_size_limit;

-- 3. Check: venues people are going to that still have NO photo (upload these first).
select v.place_id, v.name, v.city,
       count(distinct e.id) as upcoming_parties,
       count(distinct o.id) as live_outings
from public.venues v
left join public.events e
  on e.venue_public and e.starts_at > now() and e.cover_url is null and e.place_photo_url is null
 and (e.google_place_id = v.place_id or public.venue_key(e.place_name) = v.name_key)
left join public.outings o
  on o.expires_at > now() and o.place_photo_url is null
 and (o.google_place_id = v.place_id or public.venue_key(o.venue_name) = v.name_key)
where v.photo_url is null
group by v.place_id, v.name, v.city
having count(distinct e.id) + count(distinct o.id) > 0
order by count(distinct e.id) + count(distinct o.id) desc;

-- 4. Give a venue its photo. First upload the file in Storage → venues → bucuresti/<slug>.jpg,
--    then set the URL. Every upcoming party / live night out there picks it up immediately
--    (trigger venue_backfill). Example for Interbelic — replace <PROJECT_REF>:
--
-- update public.venues
-- set photo_url    = 'https://<PROJECT_REF>.supabase.co/storage/v1/object/public/venues/bucuresti/interbelic.jpg',
--     photo_source = 'pypa',
--     photo_credit = null
-- where place_id = 'ChIJ0UgNq0H_sUARz9ZZMKtzomw';
--
-- A venue that isn't in the table yet (matched later by name + distance):
--
-- insert into public.venues (place_id, name, lat, lng, city, photo_url, photo_source)
-- values ('pypa:<slug>', '<Name>', <lat>, <lng>, 'București',
--         'https://<PROJECT_REF>.supabase.co/storage/v1/object/public/venues/bucuresti/<slug>.jpg', 'pypa')
-- on conflict (place_id) do update set photo_url = excluded.photo_url, photo_source = 'pypa';
