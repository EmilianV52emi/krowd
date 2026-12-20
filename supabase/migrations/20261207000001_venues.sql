-- =============================================================================
-- Venue photos from PYPA's own database instead of Google.
--
-- One row per place (Google place id, or 'osm:N123' for OpenStreetMap places).
-- The places function looks a venue up here first; only if it has never seen it
-- does it try a free, openly licensed photo (Wikimedia Commons) and saves the
-- answer here — even "no photo" — so every place is looked up once.
--
-- The first host who puts their own banner on a party at a venue that still has
-- no photo gives it one: from then on everyone picking that venue gets it.
-- =============================================================================

create table public.venues (
  place_id text primary key check (char_length(place_id) <= 300),
  name text check (char_length(name) <= 200),
  photo_url text check (char_length(photo_url) <= 1000),
  photo_source text check (photo_source in ('community', 'wikimedia')),
  -- "Foto: Ana Pop / Wikimedia Commons, CC BY-SA 4.0" — shown under the banner.
  photo_credit text check (char_length(photo_credit) <= 300),
  -- Who gave a community photo; their account deletion takes the photo away.
  photo_by uuid references public.profiles on delete set null,
  checked_at timestamptz not null default now()
);
create index venues_photo_idx on public.venues (photo_url);
create index venues_photo_by_idx on public.venues (photo_by);

alter table public.venues enable row level security;

-- Anyone signed in may read (the app shows the photo credit); writes only come
-- from the places function (service role) and the trigger below.
create policy venues_read on public.venues for select to authenticated using (true);

create or replace function public.tg_event_venue_photo()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.cover_url is null or new.google_place_id is null or not new.venue_public then
    return new;
  end if;
  insert into venues (place_id, name, photo_url, photo_source, photo_by)
  values (new.google_place_id, new.place_name, new.cover_url, 'community', new.host_id)
  on conflict (place_id) do update
    set photo_url = excluded.photo_url,
        photo_source = 'community',
        photo_credit = null,
        photo_by = excluded.photo_by,
        name = coalesce(venues.name, excluded.name),
        checked_at = now()
    where venues.photo_url is null;
  return new;
end;
$$;
create trigger event_venue_photo after insert or update of cover_url on public.events
  for each row execute function public.tg_event_venue_photo();

revoke execute on function public.tg_event_venue_photo() from public, anon, authenticated;
