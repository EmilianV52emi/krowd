import '@/lib/local-storage';

import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!url || !key) {
  throw new Error(
    'Missing EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Copy .env.example to .env.local.',
  );
}

/** For the few direct calls to Supabase Auth (e.g. which sign-in providers are on). */
export const SUPABASE_URL = url;
export const SUPABASE_KEY = key;

export const supabase = createClient(url, key, {
  auth: {
    // undefined during web static rendering (no window); supabase-js then keeps the session in memory
    storage: typeof localStorage === 'undefined' ? undefined : localStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// Only refresh tokens while the app is in the foreground.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

type PostgrestLikeError = { message: string; code?: string; details?: string | null; hint?: string | null };

/** A Supabase/PostgREST error that keeps code, details and hint (Error alone only has `message`). */
export class DbError extends Error {
  code?: string;
  details?: string | null;
  hint?: string | null;
  constructor(e: PostgrestLikeError) {
    super(e.message);
    this.name = 'DbError';
    this.code = e.code;
    this.details = e.details;
    this.hint = e.hint;
  }
}

/** Unwraps a Supabase response, throwing its error so React Query can surface it. */
export function unwrap<T>(res: { data: T; error: PostgrestLikeError | null }): T {
  if (res.error) {
    console.error('[supabase]', { message: res.error.message, code: res.error.code, details: res.error.details, hint: res.error.hint });
    throw new DbError(res.error);
  }
  return res.data;
}

/** The database doesn't have this column (migration not run yet, or PostgREST's cache is stale). */
export function isMissingColumn(e: { code?: string; message?: string } | null | undefined, column: string) {
  if (!e?.message?.includes(column)) return false;
  return e.code === 'PGRST204' || e.code === '42703' || /could not find the .* column|column .* does not exist/i.test(e.message);
}
