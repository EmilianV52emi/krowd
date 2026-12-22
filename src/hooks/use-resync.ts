import { focusManager, useQueryClient, type Query } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { supabase } from '@/lib/supabase';

// Native has no window focus: tell TanStack Query when the app comes to the front.
// (On the web it already listens to visibilitychange.)
if (Platform.OS !== 'web') {
  focusManager.setEventListener((setFocused) => {
    const sub = AppState.addEventListener('change', (s) => setFocused(s === 'active'));
    return () => sub.remove();
  });
}

/** Data that other people change while the app sits in the background. */
const LIVE_ROOTS = new Set([
  'my-events',
  'archived-events',
  'event',
  'guests',
  'potluck',
  'bill',
  'tracks',
  'notifications',
  'discover-events',
  'outings',
  'outing',
]);
const isLive = (q: Query) => LIVE_ROOTS.has(String(q.queryKey[0]));

/**
 * Back from the background (iPhone PWA, a hidden tab, the native app): revive the
 * realtime socket, which iOS kills, and refetch what's on screen, since any live
 * updates sent meanwhile were lost. Mount once, inside the QueryClientProvider.
 */
export function useResyncOnResume() {
  const qc = useQueryClient();
  useEffect(() => {
    let last = 0;
    const resync = () => {
      // visibilitychange, pageshow and online often fire together.
      if (Date.now() - last < 3000) return;
      last = Date.now();
      if (!supabase.realtime.isConnected()) supabase.realtime.connect();
      qc.invalidateQueries({ predicate: isLive, refetchType: 'active' });
    };

    if (Platform.OS !== 'web') {
      const sub = AppState.addEventListener('change', (s) => s === 'active' && resync());
      return () => sub.remove();
    }
    if (typeof document === 'undefined') return; // static rendering
    const onVisible = () => document.visibilityState === 'visible' && resync();
    // pageshow: Safari restoring the page from its back/forward cache.
    const onPageShow = (e: PageTransitionEvent) => e.persisted && resync();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('online', resync);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('online', resync);
    };
  }, [qc]);
}
