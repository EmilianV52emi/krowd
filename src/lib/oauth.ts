import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

import { parseCallback, type OAuthProvider } from '@/lib/oauth-providers';
import { supabase } from '@/lib/supabase';

// Phone app: the provider opens in the system's auth browser and comes back to
// pypa://auth-callback, whose tokens (or code) become the session right here.

export async function startOAuth(provider: OAuthProvider) {
  const redirectTo = Linking.createURL('auth-callback');
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error) throw error;
  await finishInBrowser(data.url, redirectTo);
}

/** A guest saves their account: links the provider to the same user, so everything they added stays. */
export async function linkOAuth(provider: OAuthProvider) {
  const redirectTo = Linking.createURL('auth-callback');
  const { data, error } = await supabase.auth.linkIdentity({
    provider,
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error) throw error;
  await finishInBrowser(data.url, redirectTo);
}

async function finishInBrowser(url: string | null | undefined, redirectTo: string) {
  if (!url) throw new Error('No sign-in page from the server');

  const result = await WebBrowser.openAuthSessionAsync(url, redirectTo);
  if (result.type !== 'success') return; // closed / cancelled: back to the form, no error

  const { accessToken, refreshToken, code, error: providerError } = parseCallback(result.url);
  if (providerError) throw new Error(providerError);
  if (accessToken && refreshToken) {
    const { error: e } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
    if (e) throw e;
  } else if (code) {
    const { error: e } = await supabase.auth.exchangeCodeForSession(code);
    if (e) throw e;
  }
}

/** The web takes the session from the URL on start-up; the app does it in startOAuth. */
export async function consumeOAuthRedirect(): Promise<boolean> {
  return false;
}
