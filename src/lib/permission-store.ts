import '@/lib/local-storage';

import type { Coords } from '@/lib/location';

// What this device remembers about permissions, so Krowd never asks twice.

const PROMPTED = 'krowd_permissions_prompted';
const COORDS = 'krowd_last_coords';
/** A fix this recent stands in for asking again (Safari tends to forget a "yes"). */
const COORDS_MAX_AGE_MS = 12 * 3600_000;

export type PermState = 'granted' | 'denied' | 'prompt' | 'unsupported';

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // private mode / blocked storage: worst case the card shows once more next time
  }
}

/** The permissions card was shown (whatever the answer). */
export const permissionsPrompted = () => read(PROMPTED) === '1';
export const markPermissionsPrompted = () => write(PROMPTED, '1');

export function saveCoords(c: Coords) {
  write(COORDS, JSON.stringify({ ...c, at: Date.now() }));
}

/** The last location we got, if it's recent enough. */
export function cachedCoords(): Coords | null {
  try {
    const v = JSON.parse(read(COORDS) ?? 'null') as (Coords & { at: number }) | null;
    if (!v || typeof v.lat !== 'number' || typeof v.lng !== 'number' || Date.now() - v.at > COORDS_MAX_AGE_MS) return null;
    return { lat: v.lat, lng: v.lng };
  } catch {
    return null;
  }
}
