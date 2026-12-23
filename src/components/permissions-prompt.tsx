import { useEffect, useState } from 'react';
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

  useEffect(() => {
    if (permissionsPrompted()) return;
    let active = true;
    Promise.all([notificationPermission(), locationPermission()])
      .then(([notif, location]) => {
        if (!active) return;
        // Already allowed, refused or impossible for both: nothing to ask, and never check again.
        if (notif !== 'prompt' && location !== 'prompt') return markPermissionsPrompted();
        setStates({ notif, location });
      })
      .catch((e) => console.warn('[permissions] could not read state', e));
    return () => {
      active = false;
    };
  }, []);

  if (!states) return null;

  const close = () => {
    markPermissionsPrompted();
    setStates(null);
  };

  const allow = async () => {
    // Saved first: if the app is closed halfway through the system prompts, we still never ask again.
    markPermissionsPrompted();
    setBusy(true);
    try {
      // Notifications first: browsers only allow that prompt straight from the tap.
      if (states.notif === 'prompt' && (await requestNotificationPermission()) === 'granted') registerForPush(me.id);
      if (states.location === 'prompt') await requestLocationPermission();
    } catch (e) {
      console.warn('[permissions] request failed', e);
    } finally {
      setBusy(false);
      setStates(null);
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
        <Button title={t('perm.notNow')} variant="ghost" disabled={busy} onPress={close} />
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
