import type { Session } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react';

import { sessionIdOf, touchDevice } from '@/features/account';
import { useI18n } from '@/lib/i18n';
import { consumeOAuthRedirect } from '@/lib/oauth';
import { registerForPush } from '@/lib/push';
import { supabase, unwrap } from '@/lib/supabase';
import type { Profile } from '@/lib/types';

type AuthState = {
  session: Session | null;
  userId: string | null;
  profile: Profile | null;
  /** True until we know both the session and whether a profile exists. */
  loading: boolean;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const qc = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const userId = session?.user.id ?? null;

  useEffect(() => {
    // Back from Google / Apple on the web: store that session first, so the app opens on Home
    // (or onboarding) instead of flashing the sign-in screen.
    consumeOAuthRedirect()
      .catch(() => false)
      .then((signedIn) => {
        // Fresh profile for whoever just signed in.
        if (signedIn) qc.invalidateQueries({ queryKey: ['profile'] });
        return supabase.auth.getSession();
      })
      .then(({ data }) => {
        setSession(data.session);
        setSessionLoaded(true);
      });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      if (!s) qc.clear();
    });
    return () => sub.subscription.unsubscribe();
  }, [qc]);

  const profileQuery = useQuery({
    queryKey: ['profile', userId],
    enabled: !!userId,
    queryFn: async () =>
      unwrap(await supabase.from('profiles').select('*').eq('id', userId!).maybeSingle()) as Profile | null,
  });

  const profile = profileQuery.data ?? null;

  useEffect(() => {
    if (profile) registerForPush(profile.id);
  }, [profile?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Name this device for Settings → devices, once per session.
  const sessionId = sessionIdOf(session);
  useEffect(() => {
    if (sessionId) touchDevice();
  }, [sessionId]);

  // The sign-in email template reads user_metadata.lang, so keep it in step with the app language.
  const { lang } = useI18n();
  const savedLang = session?.user.user_metadata?.lang;
  useEffect(() => {
    if (userId && savedLang !== lang) supabase.auth.updateUser({ data: { lang } });
  }, [userId, savedLang, lang]);

  const value: AuthState = {
    session,
    userId,
    profile,
    loading: !sessionLoaded || (!!userId && profileQuery.isPending),
    signOut: async () => {
      if (userId) await supabase.from('push_tokens').delete().eq('user_id', userId);
      // Only this device; the others stay signed in (Settings can sign them out).
      await supabase.auth.signOut({ scope: 'local' });
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** For screens behind the profile guard, where a profile always exists. */
export function useMe() {
  const { profile } = useAuth();
  if (!profile) throw new Error('useMe called before onboarding finished');
  return profile;
}
