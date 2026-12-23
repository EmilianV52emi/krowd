import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { Sheet } from '@/components/sheet';
import { ThemedText } from '@/components/themed-text';
import { Button, Icon, Row, type IconName } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useT, type TKey } from '@/lib/i18n';
import { markPermissionsPrompted, permissionsPrompted, type PermState } from '@/lib/permission-store';
import {
  locationPermission,
  notificationPermission,
  requestLocationPermission,
  requestNotificationPermission,
} from '@/lib/permissions';
import { registerForPush } from '@/lib/push';
import { useMe } from '@/providers/auth-provider';

type States = { notif: PermState; location: PermState };

/** iPhone PWA: requestPermission() / getCurrentPosition() sometimes never answer. Past this, carry on. */
const SAFETY_MS = 8000;

/** The answer, or `fallback` if the call throws or doesn't answer in time. Never rejects. */
function withTimeout<T>(p: Promise<T>, fallback: T): Promise<T> {
  return Promise.race([p.catch(() => fallback), new Promise<T>((resolve) => setTimeout(() => resolve(fallback), SAFETY_MS))]);
}

/** Also kept in memory: with storage blocked (private mode) the card still shows only once per launch. */
let handledThisLaunch = false;

/**
 * Once per device, after the first sign-in: why Krowd wants notifications and location, then
 * "Allow" (asks for each, one after the other) or "Not now". Never shows again once it was seen,
 * or when the browser / phone already has an answer for both.
 */
export function PermissionsPrompt() {
  const t = useT();
  const me = useMe();
  const [states, setStates] = useState<States | null>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  const submitting = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (handledThisLaunch || permissionsPrompted()) return;
    let active = true;
    Promise.all([notificationPermission(), locationPermission()])
      .then(([notif, location]) => {
        if (!active) return;
        // Already allowed, refused or impossible for both: nothing to ask, and never check again.
        if (notif !== 'prompt' && location !== 'prompt') {
          handledThisLaunch = true;
          return markPermissionsPrompted();
        }
        setStates({ notif, location });
      })
      .catch((e) => console.warn('[permissions] could not read state', e));
    return () => {
      active = false;
    };
  }, []);

  if (!states) return null;

  /** "Not now", tap outside, or done: closes at once and never comes back. */
  const close = () => {
    handledThisLaunch = true;
    markPermissionsPrompted();
    submitting.current = false;
    setBusy(false);
    setStates(null);
  };

  const allow = async () => {
    if (submitting.current) return; // a second tap while the system prompt is up
    submitting.current = true;
    // Saved first: if the app is closed halfway through the system prompts, we still never ask again.
    handledThisLaunch = true;
    markPermissionsPrompted();
    setBusy(true);
    // Last resort: whatever the browser does, the card is gone a little after both timeouts.
    const bail = setTimeout(() => mounted.current && close(), SAFETY_MS * 2 + 1000);
    try {
      // Notifications first: browsers only allow that prompt straight from the tap (the call
      // starts synchronously inside withTimeout).
      if (states.notif === 'prompt') {
        const notif = await withTimeout(requestNotificationPermission(), 'prompt' as PermState);
        if (notif === 'granted') registerForPush(me.id).catch((e) => console.warn('[permissions] push registration failed', e));
      }
      if (states.location === 'prompt') await withTimeout(requestLocationPermission(), 'prompt' as PermState);
    } catch (e) {
      // Missing Notification API, a throwing prompt…: the user just carries on.
      console.warn('[permissions] request failed', e);
    } finally {
      clearTimeout(bail);
      if (mounted.current) close();
    }
  };

  return (
    <Sheet visible onClose={close}>
      <View style={{ gap: Spacing.three }}>
        <ThemedText type="heading">{t('perm.title')}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {t('perm.body')}
        </ThemedText>
        {states.notif === 'prompt' ? <Reason icon="notifications-outline" title="perm.notifTitle" body="perm.notifBody" /> : null}
        {states.location === 'prompt' ? <Reason icon="location-outline" title="perm.locationTitle" body="perm.locationBody" /> : null}
        <Button title={t('perm.allow')} icon="checkmark" loading={busy} onPress={allow} />
        {/* Always tappable, even while a system prompt is pending: closes at once. */}
        <Button title={t('perm.notNow')} variant="ghost" onPress={close} />
      </View>
    </Sheet>
  );
}

function Reason({ icon, title, body }: { icon: IconName; title: TKey; body: TKey }) {
  const t = useT();
  return (
    <Row style={{ alignItems: 'flex-start' }} gap={Spacing.three}>
      <Icon name={icon} size={22} color="primary" />
      <View style={{ flex: 1, gap: 2 }}>
        <ThemedText type="bold">{t(title)}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {t(body)}
        </ThemedText>
      </View>
    </Row>
  );
}
