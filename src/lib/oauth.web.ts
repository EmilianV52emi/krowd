import { parseCallback, setOAuthError, type OAuthProvider } from '@/lib/oauth-providers';
import { supabase } from '@/lib/supabase';

// Web / PWA: a full-page redirect to Google / Apple and back to this same origin, where
// consumeOAuthRedirect() turns what came back into a session before the app picks a screen.

export async function startOAuth(provider: OAuthProvider) {
  const { error } = await supabase.auth.signInWithOAuth({
    provider,
    // Back to the app's own origin (the installed PWA's start URL), not wherever the button was.
    options: { redirectTo: `${window.location.origin}/` },
  });
  if (error) throw error;
  // The browser is leaving for the provider now.
}

/**
 * A guest saves their account: links Google to the same user (same id, so everything they
 * added stays). Comes back to the page they were on; if that Google account is already on
 * Krowd, the error arrives with the redirect (takeOAuthError).
 */
export async function linkOAuth(provider: OAuthProvider) {
  const { error } = await supabase.auth.linkIdentity({
    provider,
    options: { redirectTo: `${window.location.origin}${window.location.pathname}` },
  });
  if (error) throw error;
}

/**
 * Run once at start-up, before reading the session. Takes the tokens (or code) the provider sent
 * back, stores the session, and cleans them out of the address bar. Returns whether it signed in.
 */
export async function consumeOAuthRedirect(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const href = window.location.href;
  if (!/[#?&](access_token|code|error|error_description)=/.test(href)) return false;
  const { accessToken, refreshToken, code, error } = parseCallback(href);
  // Whatever happens, the tokens don't stay in the URL (history, screenshots, sharing).
  window.history.replaceState(null, '', `${window.location.origin}${window.location.pathname}`);
  try {
    if (error) {
      setOAuthError(error);
      return false;
    }
    if (accessToken && refreshToken) {
      const { error: e } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
      if (e) throw e;
      return true;
    }
    if (code) {
      const { error: e } = await supabase.auth.exchangeCodeForSession(code);
      if (e) throw e;
      return true;
    }
  } catch (e) {
    setOAuthError(e instanceof Error ? e.message : String(e));
  }
  return false;
}
