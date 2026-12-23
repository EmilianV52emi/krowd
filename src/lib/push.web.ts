import { router } from 'expo-router';

import { currentLang, translate, type useT } from '@/lib/i18n';
import { describeNotification, hrefFor, NOTIFICATION_SELECT } from '@/lib/notification-text';
import { supabase } from '@/lib/supabase';
import type { AppNotification } from '@/lib/types';

// Phone push is mobile-only; the in-app activity inbox works everywhere.
export async function registerForPush(_userId: string, _opts?: { ask?: boolean }) {
  return null;
}

export function useNotificationRouting(_enabled: boolean) {}

/**
 * A new notification while the tab is in the background: show a system alert, if the browser
 * already allows it (never asks here). Tapping it brings Krowd back on the right screen.
 */
export async function showWebAlert(notificationId: string) {
  if (typeof document === 'undefined' || document.visibilityState !== 'hidden') return;
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    const { data } = await supabase.from('notifications').select(NOTIFICATION_SELECT).eq('id', notificationId).maybeSingle();
    if (!data) return;
    const n = data as unknown as AppNotification;
    const t = ((key, vars) => translate(currentLang(), key, vars)) as ReturnType<typeof useT>;
    const alert = new Notification('Krowd', { body: describeNotification(t, n), tag: n.id, icon: '/icon-192.png' });
    alert.onclick = () => {
      window.focus();
      const href = hrefFor(n);
      if (href) router.push(href);
      alert.close();
    };
  } catch (e) {
    // Some browsers (iPhone Safari outside the installed app) refuse `new Notification`; the bell still has it.
    console.warn('[push] web alert failed', e);
  }
}
