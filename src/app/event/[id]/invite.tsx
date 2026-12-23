import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Share } from 'react-native';

import { FriendPicker } from '@/components/friend-picker';
import { ConfirmSheet } from '@/components/sheet';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Loading, Row, Screen, Section } from '@/components/ui';
import { useCanManage } from '@/features/cohosts';
import { useEvent, useGuests, useInviteFriends, useRegenerateInvite } from '@/features/events';
import { formatWhen } from '@/lib/format';
import { useT } from '@/lib/i18n';

import { errorMessage } from '@/lib/errors';

export default function InviteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const event = useEvent(id);
  const guests = useGuests(id);
  const invite = useInviteFriends(id);
  const regenerate = useRegenerateInvite(id);
  const [selected, setSelected] = useState<string[]>([]);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const { canManage } = useCanManage(event.data);

  if (event.isPending || guests.isPending) return <Loading />;
  if (!event.data) return null;
  const e = event.data;
  const link = Linking.createURL(`/join/${e.invite_code}`);

  const send = () =>
    invite.mutate(selected, {
      onSuccess: () => {
        setSelected([]);
        router.back();
      },
    });

  return (
    <Screen
      footer={
        <>
          {invite.error ? <ErrorText message={errorMessage(invite.error)} /> : null}
          <Button
            title={selected.length ? t('invite.send', { n: selected.length }) : t('common.done')}
            loading={invite.isPending}
            onPress={selected.length ? send : () => router.back()}
          />
        </>
      }>
      <ConfirmSheet
        visible={resetOpen}
        onClose={() => setResetOpen(false)}
        title={t('invite.resetConfirm')}
        body={t('invite.resetBody')}
        cancelLabel={t('common.cancel')}
        confirmLabel={t('invite.reset')}
        busy={regenerate.isPending}
        error={resetError}
        onConfirm={() =>
          regenerate.mutate(undefined, { onSuccess: () => setResetOpen(false), onError: (err) => setResetError(errorMessage(err)) })
        }
      />
      <Section title={t('invite.link')}>
        <Card>
          <ThemedText type="small" themeColor="textSecondary">
            {t('invite.linkHelp')}
          </ThemedText>
          <ThemedText type="mono" selectable numberOfLines={1}>
            {link}
          </ThemedText>
          <Row>
            <Button
              small
              title={t('common.share')}
              icon="share-outline"
              onPress={() => Share.share({ message: t('event.shareMessage', { title: e.title, when: formatWhen(e.starts_at), link }) })}
            />
            {canManage ? (
              <Button
                small
                variant="ghost"
                title={t('invite.reset')}
                loading={regenerate.isPending}
                onPress={() => {
                  setResetError(null);
                  setResetOpen(true);
                }}
              />
            ) : null}
          </Row>
        </Card>
      </Section>

      <Section title={t('invite.friends')}>
        <FriendPicker selected={selected} onChange={setSelected} disabledIds={guests.data?.map((g) => g.user_id)} />
      </Section>
    </Screen>
  );
}
