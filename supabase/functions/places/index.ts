// Place search for the app, so no API key ships in it.
// POST { action: 'autocomplete', input, lat?, lng?, sessionToken? }
// POST { action: 'details', placeId, sessionToken? }
//   → also tells whether the place is a business (club, bar…) and, if so, a photo for the feed banner.
//
// Search uses Google Places when GOOGLE_PLACES_KEY is set, otherwise OpenStreetMap (Photon + Nominatim),
// which is free and needs no key. Photos never come from Google: PYPA's own `venues` table first, then a
// free, openly licensed Wikimedia Commons photo — saved into `venues`, so every place is looked up once.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const KEY = Deno.env.get('GOOGLE_PLACES_KEY');
const GOOGLE = 'https://places.googleapis.com/v1';
// Wikimedia and Nominatim ask every client to name itself.
const UA = { 'User-Agent': 'Krowd/1.0 (party app; venue photos)' };

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

type Details = {
  placeId: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  city: string | null;
  isVenue: boolean;
  /** OpenStreetMap tags that may point at a photo (wikidata, wikimedia_commons, image). */
  tags?: Record<string, string>;
};

class PlacesError extends Error {}

async function getJson(url: string, init?: RequestInit) {
  const res = await fetch(url, { ...init, headers: { ...UA, ...init?.headers } });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new PlacesError(json?.error?.message ?? `${res.status} ${url.split('?')[0]}`);
  return json;
}

// ---------------------------------------------------------------------------
// Search: Google
// ---------------------------------------------------------------------------
async function googleAutocomplete(input: string, sessionToken?: string, lat?: number, lng?: number) {
  const json = await getJson(`${GOOGLE}/places:autocomplete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': KEY! },
    body: JSON.stringify({
      input,
      sessionToken,
      ...(lat != null && lng != null
        ? { locationBias: { circle: { center: { latitude: lat, longitude: lng }, radius: 30000 } } }
        : {}),
    }),
  });
  return (json.suggestions ?? [])
    .filter((s: any) => s.placePrediction)
    .map((s: any) => ({
      placeId: s.placePrediction.placeId,
      main: s.placePrediction.structuredFormat?.mainText?.text ?? s.placePrediction.text.text,
      secondary: s.placePrediction.structuredFormat?.secondaryText?.text ?? '',
    }));
}

async function googleDetails(placeId: string, sessionToken?: string): Promise<Details | null> {
  const qs = sessionToken ? `?sessionToken=${encodeURIComponent(sessionToken)}` : '';
  const p = await getJson(`${GOOGLE}/places/${encodeURIComponent(placeId)}${qs}`, {
    headers: {
      'X-Goog-Api-Key': KEY!,
      // No `photos`: photos come from our own database.
      'X-Goog-FieldMask': 'id,displayName,formattedAddress,location,addressComponents,types',
    },
  });
  if (!p.location) return null;
  // Homes and street addresses stay private; only businesses get a public name + photo.
  const types: string[] = p.types ?? [];
  return {
    placeId: p.id,
    name: p.displayName?.text ?? '',
    address: p.formattedAddress ?? '',
    lat: p.location.latitude,
    lng: p.location.longitude,
    city: p.addressComponents?.find((c: any) => c.types?.includes('locality'))?.longText ?? null,
    // Landmarks and parks (Herăstrău) come as point_of_interest without 'establishment', and a landmark
    // building (Manuc's Inn) is also a 'premise'. A home is a premise with no point of interest, so stays private.
    isVenue:
      (types.includes('establishment') || types.includes('point_of_interest')) &&
      !types.some((t) => ['street_address', 'subpremise', 'route'].includes(t)),
  };
}

// ---------------------------------------------------------------------------
// Search: OpenStreetMap (free, no key). Ids look like 'osm:N123' (node/way/relation + id).
// ---------------------------------------------------------------------------
const VENUE_KEYS = ['amenity', 'leisure', 'tourism', 'shop', 'club', 'historic', 'craft'];

async function osmAutocomplete(input: string, lat?: number, lng?: number) {
  const bias = lat != null && lng != null ? `&lat=${lat}&lon=${lng}` : '';
  const json = await getJson(`https://photon.komoot.io/api/?q=${encodeURIComponent(input)}&limit=8${bias}`);
  return (json.features ?? [])
    .filter((f: any) => f.properties?.osm_id && f.properties?.osm_type)
    .map((f: any) => {
      const p = f.properties;
      const street = [p.street, p.housenumber].filter(Boolean).join(' ');
      return {
        placeId: `osm:${p.osm_type}${p.osm_id}`,
        main: p.name || street || p.city,
        secondary: [p.name ? street : null, p.district, p.city ?? p.county].filter(Boolean).join(', '),
      };
    })
    .filter((s: any) => s.main);
}

async function osmDetails(placeId: string): Promise<Details | null> {
  const id = placeId.slice(4);
  if (!/^[NWR]\d+$/.test(id)) return null;
  const [p] = await getJson(
    `https://nominatim.openstreetmap.org/lookup?osm_ids=${id}&format=jsonv2&addressdetails=1&extratags=1&accept-language=ro`,
  );
  if (!p) return null;
  const a = p.address ?? {};
  const name = p.name || [a.road, a.house_number].filter(Boolean).join(' ');
  return {
    placeId,
    name,
    address: [[a.road, a.house_number].filter(Boolean).join(' '), a.city ?? a.town ?? a.village].filter(Boolean).join(', '),
    lat: Number(p.lat),
    lng: Number(p.lon),
    city: a.city ?? a.town ?? a.village ?? null,
    isVenue: !!p.name && VENUE_KEYS.includes(p.category),
    tags: p.extratags ?? {},
  };
}

// ---------------------------------------------------------------------------
// Photos: our database, else Wikimedia Commons
// ---------------------------------------------------------------------------
type Photo = { url: string; credit: string | null };

const RECHECK_EMPTY_DAYS = 30;

function metres(lat1: number, lng1: number, lat2: number, lng2: number) {
  const r = Math.PI / 180;
  const x = (lng2 - lng1) * r * Math.cos(((lat1 + lat2) / 2) * r);
  const y = (lat2 - lat1) * r;
  return Math.sqrt(x * x + y * y) * 6371000;
}

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Words that don't tell one venue from another.
const GENERIC = new Set(['club', 'clubul', 'bar', 'barul', 'pub', 'cafe', 'caffe', 'bistro', 'restaurant', 'terasa', 'strada', 'gradina', 'parcul', 'lounge', 'house']);

/** The Commons file a place's OpenStreetMap tags point to, if any. */
async function fileFromTags(tags: Record<string, string> = {}): Promise<string | null> {
  if (tags.wikimedia_commons?.startsWith('File:')) return tags.wikimedia_commons;
  const m = tags.image?.match(/commons\.wikimedia\.org\/wiki\/(File:[^?#]+)/);
  if (m) return decodeURIComponent(m[1]).replace(/_/g, ' ');
  if (tags.wikidata) {
    const json = await getJson(
      `https://www.wikidata.org/w/api.php?action=wbgetclaims&entity=${encodeURIComponent(tags.wikidata)}&property=P18&format=json`,
    );
    const file = json.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
    if (file) return `File:${file}`;
  }
  return null;
}

/** A Wikidata item with this name, a photo, and coordinates within 400 m of the place. */
async function fileFromWikidata(name: string, lat: number, lng: number): Promise<string | null> {
  const found = await getJson(
    `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(name)}&language=ro&uselang=ro&limit=5&format=json`,
  );
  const ids = (found.search ?? []).map((s: any) => s.id).join('|');
  if (!ids) return null;
  const json = await getJson(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${ids}&props=claims&format=json`);
  for (const e of Object.values<any>(json.entities ?? {})) {
    const file = e.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
    const at = e.claims?.P625?.[0]?.mainsnak?.datavalue?.value;
    if (file && at && metres(lat, lng, at.latitude, at.longitude) < 400) return `File:${file}`;
  }
  return null;
}

/** A Commons photo taken within 150 m whose title names the venue. */
async function fileNearby(name: string, lat: number, lng: number): Promise<string | null> {
  const words = plain(name).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !GENERIC.has(w));
  if (!words.length) return null;
  const json = await getJson(
    `https://commons.wikimedia.org/w/api.php?action=query&list=geosearch&gscoord=${lat}|${lng}&gsradius=150&gsnamespace=6&gslimit=30&format=json`,
  );
  const hit = (json.query?.geosearch ?? []).find((g: any) => {
    const title = plain(g.title);
    return /\.(jpe?g|png|webp)$/.test(title) && words.some((w) => title.includes(w));
  });
  return hit?.title ?? null;
}

/** A 1200 px image URL for a Commons file, with its author and licence. */
async function commonsPhoto(file: string): Promise<Photo | null> {
  const json = await getJson(
    `https://commons.wikimedia.org/w/api.php?action=query&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=1200` +
      `&iiextmetadatafilter=Artist|LicenseShortName&titles=${encodeURIComponent(file)}&format=json`,
  );
  const info = Object.values<any>(json.query?.pages ?? {})[0]?.imageinfo?.[0];
  // Drop Wikimedia's tracking query string; the bare thumbnail URL is stable.
  const url = (info?.thumburl ?? info?.url)?.split('?')[0];
  if (!url) return null;
  const artist = String(info.extmetadata?.Artist?.value ?? '').replace(/<[^>]+>/g, '').trim().slice(0, 120);
  const license = String(info.extmetadata?.LicenseShortName?.value ?? '').trim();
  return { url, credit: [artist || null, 'Wikimedia Commons', license || null].filter(Boolean).join(' · ') };
}

async function findFreePhoto(d: Details): Promise<Photo | null> {
  // Each source is best-effort: a hiccup at one just moves on to the next.
  for (const find of [
    () => fileFromTags(d.tags),
    () => fileFromWikidata(d.name, d.lat, d.lng),
    () => fileNearby(d.name, d.lat, d.lng),
  ]) {
    try {
      const file = await find();
      if (file) return await commonsPhoto(file);
    } catch (e) {
      console.warn('photo lookup', d.placeId, (e as Error).message);
    }
  }
  return null;
}

async function venuePhoto(admin: SupabaseClient, d: Details): Promise<Photo | null> {
  // Same place id, or the same venue saved under another id / by hand (name + distance).
  const { data: matched, error } = await admin.rpc('match_venue', {
    p_place_id: d.placeId,
    p_name: d.name,
    p_lat: d.lat,
    p_lng: d.lng,
  });
  if (error) console.warn('match_venue', error.message);
  if (matched?.[0]?.photo_url) return { url: matched[0].photo_url, credit: matched[0].photo_credit };

  const { data: known } = await admin
    .from('venues')
    .select('photo_url, photo_credit, checked_at')
    .eq('place_id', d.placeId)
    .maybeSingle();
  if (known?.photo_url) return { url: known.photo_url, credit: known.photo_credit };
  const stale = !known || Date.now() - Date.parse(known.checked_at) > RECHECK_EMPTY_DAYS * 86400000;
  if (!stale) return null;

  const found = await findFreePhoto(d);
  // Remember the answer — "no photo" too — so the next person picking this place gets it from us.
  await admin.from('venues').upsert({
    place_id: d.placeId,
    name: d.name,
    lat: d.lat,
    lng: d.lng,
    city: d.city?.slice(0, 100) ?? null,
    photo_url: found?.url ?? null,
    photo_source: found ? 'wikimedia' : null,
    photo_credit: found?.credit ?? null,
    checked_at: new Date().toISOString(),
  });
  return found;
}

// ---------------------------------------------------------------------------
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  // Only signed-in users may search.
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new Response('unauthorized', { status: 401, headers: cors });

  const body = await req.json();
  const lat = typeof body.lat === 'number' ? body.lat : undefined;
  const lng = typeof body.lng === 'number' ? body.lng : undefined;

  try {
    if (body.action === 'autocomplete') {
      const input = String(body.input ?? '').slice(0, 100);
      if (input.length < 2) return Response.json({ suggestions: [] }, { headers: cors });
      const suggestions = KEY
        ? await googleAutocomplete(input, body.sessionToken, lat, lng)
        : await osmAutocomplete(input, lat, lng);
      return Response.json({ suggestions }, { headers: cors });
    }

    if (body.action === 'details') {
      const placeId = String(body.placeId ?? '');
      if (!placeId.startsWith('osm:') && !KEY) {
        return Response.json({ error: 'places_not_configured' }, { status: 503, headers: cors });
      }
      const d = placeId.startsWith('osm:') ? await osmDetails(placeId) : await googleDetails(placeId, body.sessionToken);
      if (!d) return Response.json({ error: 'not found' }, { status: 404, headers: cors });

      const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
      const photo = d.isVenue ? await venuePhoto(admin, d) : null;
      const { tags: _tags, ...place } = d;
      return Response.json(
        { ...place, photoUrl: photo?.url ?? null, photoCredit: photo?.credit ?? null },
        { headers: cors },
      );
    }
  } catch (e) {
    console.error(body.action, (e as Error).message);
    return Response.json({ error: 'places_failed', detail: (e as Error).message }, { status: 502, headers: cors });
  }

  return Response.json({ error: 'unknown action' }, { status: 400, headers: cors });
});
