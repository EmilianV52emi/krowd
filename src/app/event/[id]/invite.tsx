import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Share } from 'react-native';

import { FriendPicker } from '@/components/friend-picker';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Loading, Row, Screen, Section } from '@/components/ui';
import { useEvent, useGuests, useInviteFriends, useRegenerateInvite } from '@/features/events';
import { formatWhen } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { errorMessage } from '@/lib/errors';
import { useMe } from '@/providers/auth-provider';

export default function InviteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const me = useMe();
  const event = useEvent(id);
  const guests = useGuests(id);
  const invite = useInviteFriends(id);
  const regenerate = useRegenerateInvite(id);
  const [selected, setSelected] = useState<string[]>([]);

  if (event.isPending || guests.isPending) return <Loading />;
  if (!event.data) return null;
  const e = event.data;
  const isHost = e.host_id === me.id;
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
            {isHost ? (
              <Button
                small
                variant="ghost"
                title={t('invite.reset')}
                loading={regenerate.isPending}
                onPress={() =>
                  Alert.alert(t('invite.resetConfirm'), t('invite.resetBody'), [
                    { text: t('common.cancel'), style: 'cancel' },
                    { text: t('invite.reset'), onPress: () => regenerate.mutate() },
                  ])
                }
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
