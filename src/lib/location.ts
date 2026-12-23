import * as Location from 'expo-location';
import { useCallback, useEffect, useState } from 'react';

import { cachedCoords, saveCoords } from '@/lib/permission-store';
import { locationPermission } from '@/lib/permissions';

export type Coords = { lat: number; lng: number };

type State =
  | { status: 'idle' | 'loading' }
  | { status: 'denied' }
  /** Never answered and nobody tapped yet: we don't pop the system prompt on our own. */
  | { status: 'prompt' }
  | { status: 'ready'; coords: Coords }
  | { status: 'error'; message: string };

/**
 * `ask`: the user tapped something that needs their location, so the system prompt may show.
 * Otherwise only an existing "yes" is used (silently), or a recent fix from this device.
 */
async function fetchLocation(ask: boolean): Promise<State> {
  try {
    const perm = await locationPermission();
    if (perm === 'denied' || perm === 'unsupported') return { status: 'denied' };
    if (perm === 'prompt' && !ask) {
      const cached = cachedCoords();
      return cached ? { status: 'ready', coords: cached } : { status: 'prompt' };
    }
    // Already granted: no popup. Not yet: this is the one prompt, right after a tap.
    const { granted } = await Location.requestForegroundPermissionsAsync();
    if (!granted) return { status: 'denied' };
    const last = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 });
    const pos = last ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
    const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    saveCoords(coords);
    return { status: 'ready', coords };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Location unavailable' };
  }
}

/** Foreground-only location. Pass `auto` to use it on mount when it's already allowed (never prompts). */
export function useCurrentLocation(auto = false) {
  const [state, setState] = useState<State>({ status: auto ? 'loading' : 'idle' });

  useEffect(() => {
    if (!auto) return;
    let active = true;
    fetchLocation(false).then((next) => active && setState(next));
    return () => {
      active = false;
    };
  }, [auto]);

  /** After a tap: asks if needed and returns the coordinates, if we got them. */
  const request = useCallback(async () => {
    setState({ status: 'loading' });
    const next = await fetchLocation(true);
    setState(next);
    return next.status === 'ready' ? next.coords : null;
  }, []);

  return { ...state, coords: state.status === 'ready' ? state.coords : null, request };
}
