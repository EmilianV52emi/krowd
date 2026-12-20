import { useSyncExternalStore } from 'react';
import { useColorScheme as useRNColorScheme } from 'react-native';

import { usePreferences } from '@/lib/preferences';

const noopSubscribe = () => () => {};

/**
 * To support static rendering, the system value needs to be re-calculated on the client side for web.
 * The server snapshot is `false`, so static HTML always renders the light theme.
 */
export function useColorScheme(): 'light' | 'dark' {
  const { appearance } = usePreferences();
  const hasHydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const system = useRNColorScheme();
  if (appearance !== 'system') return appearance;
  if (!hasHydrated) return 'light';
  return system === 'light' ? 'light' : 'dark';
}
