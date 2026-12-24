import { DMMono_400Regular, DMMono_500Medium } from '@expo-google-fonts/dm-mono';
import {
  HankenGrotesk_400Regular,
  HankenGrotesk_500Medium,
  HankenGrotesk_600SemiBold,
  HankenGrotesk_700Bold,
} from '@expo-google-fonts/hanken-grotesk';
import { InstrumentSerif_400Regular, InstrumentSerif_400Regular_Italic } from '@expo-google-fonts/instrument-serif';
import {
  Inter_300Light,
  Inter_300Light_Italic,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { SpaceGrotesk_500Medium, SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk';
import { SpaceMono_400Regular, SpaceMono_400Regular_Italic, SpaceMono_700Bold } from '@expo-google-fonts/space-mono';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, router } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { GuestGateProvider } from '@/components/guest-upgrade';
import { useNotificationsRealtime } from '@/features/notifications';
import { useResyncOnResume } from '@/hooks/use-resync';
import { useDesign } from '@/hooks/use-theme';
import { I18nProvider, useT } from '@/lib/i18n';
import { pendingInvite } from '@/lib/pending-invite';
import { pendingNewPassword } from '@/lib/pending-password';
import { PreferencesProvider, usePreferences } from '@/lib/preferences';
import { useNotificationRouting } from '@/lib/push';
import { AuthProvider, useAuth } from '@/providers/auth-provider';

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  // Short staleTime so coming back to a screen or the app refetches; focus/reconnect are
  // TanStack's defaults, spelled out because the PWA relies on them (see useResyncOnResume).
  defaultOptions: { queries: { staleTime: 15_000, retry: 1, refetchOnWindowFocus: true, refetchOnReconnect: true } },
});

export default function RootLayout() {
  // Every design's fonts (see Designs in constants/theme).
  const [fontsLoaded, fontError] = useFonts({
    InstrumentSerif_400Regular,
    InstrumentSerif_400Regular_Italic,
    HankenGrotesk_400Regular,
    HankenGrotesk_500Medium,
    HankenGrotesk_600SemiBold,
    HankenGrotesk_700Bold,
    DMMono_400Regular,
    DMMono_500Medium,
    // Retro
    SpaceGrotesk_500Medium,
    SpaceGrotesk_700Bold,
    SpaceMono_400Regular,
    SpaceMono_400Regular_Italic,
    SpaceMono_700Bold,
    // Minimalist
    Inter_300Light,
    Inter_300Light_Italic,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  // A font failure falls back to system fonts rather than blocking the app.
  if (!fontsLoaded && !fontError) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <PreferencesProvider>
          <AuthProvider>
            <GuestGateProvider>
              <RootNavigator />
            </GuestGateProvider>
          </AuthProvider>
        </PreferencesProvider>
      </I18nProvider>
    </QueryClientProvider>
  );
}

function RootNavigator() {
  useResyncOnResume();
  const t = useT();
  const { scheme, colors, fonts } = useDesign();
  // Corners and outlines live in style sheets: a new design remounts the screens so every sheet is rebuilt.
  const { design } = usePreferences();
  const { session, profile, loading, userId, isGuest } = useAuth();
  const signedIn = !!session;
  const ready = signedIn && !!profile;

  useEffect(() => {
    if (!loading) SplashScreen.hideAsync();
  }, [loading]);

  // Resume an invite link that was opened before sign-in.
  useEffect(() => {
    if (!ready) return;
    const code = pendingInvite.take();
    if (code) router.push(`/join/${code}`);
    // Back in through "forgot password": ask for the new one straight away.
    if (pendingNewPassword.take()) router.push('/new-password');
  }, [ready]);

  // Web: the page behind the app (overscroll, the strip under the home indicator, the
  // status bar in standalone mode) takes the design's background, light or dark.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    document.documentElement.style.setProperty('--app-bg', colors.background);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', colors.background);
  }, [colors.background]);

  useNotificationsRealtime(ready ? userId : null);
  useNotificationRouting(ready);

  if (loading) return null;

  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.primary,
      background: colors.background,
      card: colors.background,
      text: colors.text,
      border: colors.border,
      notification: colors.primary,
    },
  };

  const modal = { presentation: 'modal' as const };

  return (
    <ThemeProvider key={design} value={navTheme}>
      <Stack
        screenOptions={{
          headerBackButtonDisplayMode: 'minimal',
          headerShadowVisible: false,
          headerTintColor: colors.text,
          headerStyle: { backgroundColor: colors.background },
          headerTitleStyle: { fontFamily: fonts.display, fontSize: 22 },
          contentStyle: { backgroundColor: colors.background },
        }}>
        {/* A guest whose join didn't finish (no profile yet) can still sign in to a real account. */}
        <Stack.Protected guard={!signedIn || (isGuest && !profile)}>
          <Stack.Screen name="sign-in" options={{ headerShown: false }} />
        </Stack.Protected>

        {/* Guests get their profile from the name they typed on /join, never this form. */}
        <Stack.Protected guard={signedIn && !profile && !isGuest}>
          <Stack.Screen name="onboarding" options={{ headerShown: false }} />
        </Stack.Protected>

        <Stack.Protected guard={ready}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="settings" options={{ title: t('settings.title') }} />
          <Stack.Screen name="archive" options={{ title: t('archive.title') }} />
          <Stack.Screen name="new-password" options={{ ...modal, title: t('newPassword.title') }} />
          <Stack.Screen name="memory/[id]" options={{ title: '' }} />
          <Stack.Screen name="user/[id]" options={{ title: '' }} />

          <Stack.Screen name="event/[id]/index" options={{ title: '' }} />
          <Stack.Screen name="event/[id]/edit" options={{ ...modal, title: t('eventForm.editTitle') }} />
          <Stack.Screen name="event/[id]/rsvp" options={{ ...modal, title: t('rsvp.title') }} />
          <Stack.Screen name="event/[id]/invite" options={{ ...modal, title: t('invite.title') }} />

          <Stack.Screen name="outing/[id]" options={{ title: '' }} />
        </Stack.Protected>

        {/* Accounts only: a guest (joined by link, no account) gets the "save your account" sheet instead. */}
        <Stack.Protected guard={ready && !isGuest}>
          <Stack.Screen name="create" options={{ ...modal, title: t('create.title') }} />
          <Stack.Screen name="group/[id]" options={{ ...modal, title: '' }} />
          <Stack.Screen name="profile-edit" options={{ ...modal, title: t('profileEdit.title') }} />
          <Stack.Screen name="memory/pick" options={{ ...modal, title: t('memories.pickTitle') }} />
          <Stack.Screen name="memory/edit" options={{ ...modal, title: t('memories.wasThere') }} />
          <Stack.Screen name="outing/edit" options={{ ...modal, title: t('outingEdit.title') }} />
        </Stack.Protected>

        {/* Reachable signed-out too: join as a guest with a name, or sign in first. */}
        <Stack.Screen name="join/[code]" options={{ title: t('join.title') }} />
        {/* Phone OAuth return link (Google / Apple); it only redirects home. */}
        <Stack.Screen name="auth-callback" options={{ headerShown: false }} />
      </Stack>
    </ThemeProvider>
  );
}
