import * as Location from 'expo-location';
import { useCallback, useEffect, useState } from 'react';

export type Coords = { lat: number; lng: number };

type State =
  | { status: 'idle' | 'loading' }
  | { status: 'denied' }
  | { status: 'ready'; coords: Coords }
  | { status: 'error'; message: string };

async function fetchLocation(): Promise<State> {
  try {
    const { granted } = await Location.requestForegroundPermissionsAsync();
    if (!granted) return { status: 'denied' };
    const last = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 });
    const pos = last ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
    return { status: 'ready', coords: { lat: pos.coords.latitude, lng: pos.coords.longitude } };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Location unavailable' };
  }
}

/** Foreground-only location. Pass `auto` to request on mount. */
export function useCurrentLocation(auto = false) {
  const [state, setState] = useState<State>({ status: auto ? 'loading' : 'idle' });

  useEffect(() => {
    if (!auto) return;
    let active = true;
    fetchLocation().then((next) => active && setState(next));
    return () => {
      active = false;
    };
  }, [auto]);

  /** Asks again (e.g. after a tap) and returns the coordinates, if we got them. */
  const request = useCallback(async () => {
    setState({ status: 'loading' });
    const next = await fetchLocation();
    setState(next);
    return next.status === 'ready' ? next.coords : null;
  }, []);

  return { ...state, coords: state.status === 'ready' ? state.coords : null, request };
}
