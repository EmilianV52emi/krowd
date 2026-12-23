import { SUPABASE_KEY, SUPABASE_URL } from '@/lib/supabase';

// Shared by oauth.ts / oauth.web.ts: which social sign-ins are switched on, and the error
// (if any) the provider sent back, for the sign-in screen to show.

export type OAuthProvider = 'google' | 'apple';
export type EnabledProviders = Record<OAuthProvider, boolean>;

/** Asks Supabase Auth which providers are on (Dashboard → Authentication → Providers). null = unknown. */
export async function fetchEnabledProviders(): Promise<EnabledProviders | null> {
  try {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY } });
    if (!r.ok) return null;
    const { external } = (await r.json()) as { external?: Partial<Record<string, boolean>> };
    return { google: !!external?.google, apple: !!external?.apple };
  } catch {
    return null;
  }
}

let pendingError: string | null = null;

export function setOAuthError(message: string | null) {
  pendingError = message;
}

/** The provider's error from the last redirect (cancelled, misconfigured…), once. */
export function takeOAuthError() {
  const e = pendingError;
  pendingError = null;
  return e;
}

/** Tokens or a code from a callback URL (#access_token=… for the implicit flow, ?code=… for PKCE). */
export function parseCallback(url: string) {
  // By hand: React Native's URL has no hash / searchParams.
  const [beforeHash, hashPart = ''] = url.split('#');
  const queryPart = beforeHash.includes('?') ? beforeHash.slice(beforeHash.indexOf('?') + 1) : '';
  const parse = (s: string) =>
    Object.fromEntries(
      s
        .split('&')
        .filter(Boolean)
        .map((kv) => {
          const i = kv.indexOf('=');
          const k = i < 0 ? kv : kv.slice(0, i);
          const v = i < 0 ? '' : kv.slice(i + 1);
          return [decodeURIComponent(k), decodeURIComponent(v.replace(/\+/g, ' '))];
        }),
    ) as Record<string, string | undefined>;
  const hash = parse(hashPart);
  const query = parse(queryPart);
  const get = (k: string) => hash[k] ?? query[k] ?? null;
  return {
    accessToken: get('access_token'),
    refreshToken: get('refresh_token'),
    code: query.code ?? null,
    error: get('error_description') ?? get('error'),
  };
}
