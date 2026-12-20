import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { Ticket } from '@/components/cards';
import { ThemedText } from '@/components/themed-text';
import { Avatar, Button, EmptyState, ErrorText, Loading, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useEventPreview, useJoinByCode } from '@/features/events';
import { formatTime } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { pendingInvite } from '@/lib/pending-invite';
import { errorMessage } from '@/lib/errors';
import { useAuth } from '@/providers/auth-provider';

export default function JoinScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { session, profile } = useAuth();
  const ready = !!session && !!profile;

  // Signed out (or mid-onboarding): remember the code and go finish auth first.
  useEffect(() => {
    if (ready || !code) return;
    pendingInvite.set(code);
    router.replace(session ? '/onboarding' : '/sign-in');
  }, [ready, session, code]);

  if (!ready) return <Loading />;
  return <JoinPreview code={code} />;
}

function JoinPreview({ code }: { code: string }) {
  const t = useT();
  const preview = useEventPreview(code);
  const join = useJoinByCode();

  if (preview.isPending) return <Loading />;
  if (!preview.data) {
    return (
      <Screen>
        <EmptyState icon="link-outline" title={t('join.invalid')} />
      </Screen>
    );
  }
  const p = preview.data;

  return (
    <Screen
      footer={
        <>
          {join.error ? <ErrorText message={errorMessage(join.error)} /> : null}
          <Button
            title={t('join.join')}
            loading={join.isPending}
            onPress={() => join.mutate(code, { onSuccess: (eventId) => router.replace(`/event/${eventId}`) })}
          />
        </>
      }>
      <View style={{ alignItems: 'center', gap: Spacing.three, paddingTop: Spacing.four }}>
        <Avatar uri={p.host_avatar} name={p.host_name} size={72} />
        <ThemedText themeColor="textSecondary">{t('join.invitedYou', { name: p.host_name })}</ThemedText>
      </View>
      <Ticket
        startsAt={p.starts_at}
        title={p.title}
        subtitle={p.theme ? t('card.theme', { theme: p.theme }) : null}
        meta={`${formatTime(p.starts_at)} · ${t('join.info', { n: p.guest_count })}`}
      />
    </Screen>
  );
}
