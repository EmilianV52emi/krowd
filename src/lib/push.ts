import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { pushEnabled } from '@/lib/preferences';
import { supabase } from '@/lib/supabase';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/**
 * Stores this device's Expo push token, unless push is off in Settings. Only asks for permission
 * with `ask` (the Settings switch); otherwise the permissions card on first launch does the asking.
 * Needs a development build with an EAS projectId (push isn't available in Expo Go on Android).
 */
export async function registerForPush(userId: string, { ask = false }: { ask?: boolean } = {}) {
  if (Platform.OS === 'web' || !Device.isDevice || !pushEnabled()) return null;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Default',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }

  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted' && ask) ({ status } = await Notifications.requestPermissionsAsync());
  if (status !== 'granted') return null;

  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) {
    console.warn('No EAS projectId — run `npx eas-cli@latest init` to enable push notifications.');
    return null;
  }

  try {
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await supabase.from('push_tokens').upsert({ user_id: userId, token, updated_at: new Date().toISOString() });
    return token;
  } catch (e) {
    console.warn('Push registration failed', e);
    return null;
  }
}

type PushData = { kind?: string; eventId?: string | null; outingId?: string | null; actorId?: string | null };

function routeFor(data: PushData) {
  if (data.eventId) return `/event/${data.eventId}` as const;
  if (data.outingId) return `/outing/${data.outingId}` as const;
  if (data.kind?.startsWith('friend') && data.actorId) return `/user/${data.actorId}` as const;
  return '/' as const; // the bell on Home opens the activity panel
}

/** Web only: phones get real pushes instead. */
export function showWebAlert(_notificationId: string) {}

/** Opens the relevant screen when the user taps a notification. */
export function useNotificationRouting(enabled: boolean) {
  const last = Notifications.useLastNotificationResponse();

  useEffect(() => {
    if (!enabled || !last) return;
    router.push(routeFor(last.notification.request.content.data as PushData));
    Notifications.clearLastNotificationResponse();
  }, [enabled, last]);
}
