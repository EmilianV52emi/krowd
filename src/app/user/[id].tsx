import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Alert, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { MemoryGrid } from '@/components/memories';
import { Avatar, Button, GenreLine, EmptyState, IconButton, Loading, Row, Screen, Section } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useFriendAction, useFriendshipStatus, useProfile, useReport } from '@/features/friends';
import { useMemories } from '@/features/memories';
import { useLayout } from '@/hooks/use-layout';
import { useT, type TKey } from '@/lib/i18n';
import { errorMessage } from '@/lib/errors';
import { useMe } from '@/providers/auth-provider';

const REPORT_REASONS: TKey[] = ['user.reason.spam', 'user.reason.harassment', 'user.reason.fake', 'user.reason.inappropriate'];

export default function UserScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const me = useMe();
  const profile = useProfile(id);
  const memories = useMemories(id);
  const { wide } = useLayout();
  const status = useFriendshipStatus(id);
  const action = useFriendAction();
  const report = useReport();

  if (profile.isPending) return <Loading />;
  if (!profile.data) {
    return (
      <Screen>
        <EmptyState icon="person-outline" title={t('user.notAvailable')} />
      </Screen>
    );
  }
  const p = profile.data;
  const isMe = p.id === me.id;

  const run = (a: Parameters<typeof action.mutate>[0]['action']) =>
    action.mutate({ action: a, userId: p.id }, { onError: (e) => Alert.alert(t('common.error'), errorMessage(e)) });

  const openMenu = () =>
    Alert.alert(p.display_name, undefined, [
      {
        text: t('common.report'),
        onPress: () =>
          Alert.alert(t('common.report'), t('user.reportWhy'), [
            ...REPORT_REASONS.map((reason) => ({
              text: t(reason),
              onPress: () =>
                report.mutate(
                  { target_type: 'profile', target_id: p.id, reason: t(reason) },
                  { onSuccess: () => Alert.alert(t('common.thanks'), t('common.reportReceived')) },
                ),
            })),
            { text: t('common.cancel'), style: 'cancel' },
          ]),
      },
      status.data === 'blocked'
        ? { text: t('user.unblock'), onPress: () => run('unblock') }
        : {
            text: t('user.block'),
            style: 'destructive',
            onPress: () =>
              Alert.alert(t('user.blockConfirm', { name: p.display_name }), t('user.blockBody'), [
                { text: t('common.cancel'), style: 'cancel' },
                { text: t('user.block'), style: 'destructive', onPress: () => run('block') },
              ]),
          },
      { text: t('common.cancel'), style: 'cancel' },
    ]);

  const primary = (() => {
    switch (status.data) {
      case 'friends':
        return (
          <Button
            variant="secondary"
            icon="checkmark"
            title={t('user.friends')}
            onPress={() =>
              Alert.alert(t('user.removeFriend'), undefined, [
                { text: t('common.cancel'), style: 'cancel' },
                { text: t('common.remove'), style: 'destructive', onPress: () => run('remove') },
              ])
            }
          />
        );
      case 'incoming':
        return (
          <Row>
            <Button title={t('user.acceptRequest')} style={{ flex: 1 }} onPress={() => run('accept')} />
            <Button title={t('common.decline')} variant="secondary" onPress={() => run('decline')} />
          </Row>
        );
      case 'outgoing':
        return <Button variant="secondary" title={t('user.requestSent')} onPress={() => run('remove')} />;
      case 'blocked':
        return <Button variant="danger" title={t('user.unblock')} onPress={() => run('unblock')} />;
      default:
        return <Button icon="person-add-outline" title={t('user.addFriend')} loading={action.isPending} onPress={() => run('request')} />;
    }
  })();

  return (
    <Screen wide>
      <Stack.Screen
        options={{
          title: '',
          headerRight: isMe ? undefined : () => <IconButton name="ellipsis-horizontal" label={t('common.more')} onPress={openMenu} />,
        }}
      />
      <View style={{ alignItems: 'center', gap: Spacing.two }}>
        <Avatar uri={p.avatar_url} name={p.display_name} size={104} />
        <ThemedText type="title" style={{ textAlign: 'center' }}>
          {p.display_name}
        </ThemedText>
        <ThemedText type="mono" themeColor="textSecondary">
          @{p.username}
          {p.home_city ? ` · ${p.home_city.toUpperCase()}` : ''}
        </ThemedText>
        {p.bio ? (
          <ThemedText themeColor="textSecondary" style={{ textAlign: 'center' }}>
            {p.bio}
          </ThemedText>
        ) : null}
        {p.base_music?.genres?.length ? (
          <GenreLine genres={p.base_music.genres} center />
        ) : null}
      </View>
      {isMe ? (
        <Button variant="secondary" title={t('user.editProfile')} onPress={() => router.push('/profile-edit')} />
      ) : status.isPending ? null : (
        primary
      )}
      {memories.data?.length ? (
        <Section title={t(isMe ? 'memories.title' : 'memories.titleOther', { n: memories.data.length })}>
          <MemoryGrid memories={memories.data} canAdd={isMe} columns={wide ? 5 : 3} />
        </Section>
      ) : null}
    </Screen>
  );
}
