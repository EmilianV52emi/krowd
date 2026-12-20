import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { UserRow } from '@/components/cards';
import { GroupTile, NewGroupTile } from '@/components/group-tile';
import { ThemedText } from '@/components/themed-text';
import { Button, EmptyState, Grid, Icon, Loading, Row, Screen, Section, TextField } from '@/components/ui';
import { Gutter, Spacing } from '@/constants/theme';
import { useFriendAction, useFriendRequests, useFriends, useProfileSearch } from '@/features/friends';
import { useFriendGroups } from '@/features/groups';
import { useLayout } from '@/hooks/use-layout';
import { useT } from '@/lib/i18n';

/** The Friends tab: find people, requests, my groups (like playlists) and the full list. Only I see it. */
export default function FriendsScreen() {
  const t = useT();
  const [q, setQ] = useState('');
  const search = useProfileSearch(q);
  const friends = useFriends();
  const requests = useFriendRequests();
  const groups = useFriendGroups();
  const action = useFriendAction();
  const searching = q.trim().length >= 2;
  const { wide } = useLayout();

  return (
    <Screen
      header={{
        kicker: `${t('friends.countN', { n: friends.data?.length ?? 0 })} · ${t('groups.countN', { n: groups.data?.length ?? 0 })}`,
        title: t('friends.title'),
      }}
      wide
      refreshing={friends.isRefetching}
      onRefresh={() => {
        friends.refetch();
        requests.refetch();
        groups.refetch();
      }}>
      <View style={{ gap: Spacing.two, maxWidth: 560 }}>
        <TextField placeholder={t('profile.search')} autoCapitalize="none" autoCorrect={false} value={q} onChangeText={setQ} />
        <ThemedText type="small" themeColor="textSecondary">
          {t('profile.searchHint')}
        </ThemedText>
        <Row gap={Spacing.one}>
          <Icon name="lock-closed-outline" size={12} color="textSecondary" />
          <ThemedText type="small" themeColor="textSecondary">
            {t('friends.onlyYou')}
          </ThemedText>
        </Row>
      </View>

      {searching ? (
        <Section title={t('profile.results')}>
          {search.isPending ? (
            <Loading />
          ) : search.data?.length ? (
            <Grid minItemWidth={340} gap={Spacing.three}>
              {search.data.map((p) => (
                <UserRow key={p.id} user={p} />
              ))}
            </Grid>
          ) : (
            <EmptyState icon="search-outline" title={t('profile.noOne')} />
          )}
        </Section>
      ) : (
        <>
          {requests.data?.incoming.length ? (
            <Section title={t('profile.requests')}>
              <Grid minItemWidth={420} gap={Spacing.three}>
                {requests.data.incoming.map((p) => (
                  <UserRow
                    key={p.id}
                    user={p}
                    right={
                      <Row>
                        <Button small title={t('common.accept')} onPress={() => action.mutate({ action: 'accept', userId: p.id })} />
                        <Button small variant="ghost" title={t('common.decline')} onPress={() => action.mutate({ action: 'decline', userId: p.id })} />
                      </Row>
                    }
                  />
                ))}
              </Grid>
            </Section>
          ) : null}

          {friends.data?.length ? (
            <Section title={t('groups.title')}>
              {wide ? (
                <Row gap={12} style={{ flexWrap: 'wrap' }}>
                  {(groups.data ?? []).map((g) => (
                    <GroupTile key={g.id} group={g} />
                  ))}
                  <NewGroupTile />
                </Row>
              ) : (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -Gutter.width }}
                  contentContainerStyle={{ paddingHorizontal: Gutter.width }}>
                  <Row gap={12}>
                    {(groups.data ?? []).map((g) => (
                      <GroupTile key={g.id} group={g} />
                    ))}
                    <NewGroupTile />
                  </Row>
                </ScrollView>
              )}
            </Section>
          ) : null}

          <Section title={t('profile.friends', { n: friends.data?.length ?? 0 })}>
            {friends.isPending ? (
              <Loading />
            ) : friends.data?.length ? (
              <Grid minItemWidth={340} gap={Spacing.three}>
                {friends.data.map((p) => (
                  <UserRow key={p.id} user={p} />
                ))}
              </Grid>
            ) : (
              <EmptyState
                icon="people-outline"
                title={t('profile.noFriends')}
                body={t('profile.noFriendsBody')}
                action={<Button small variant="secondary" title={t('tabs.discover')} onPress={() => router.push('/discover')} />}
              />
            )}
          </Section>

          {requests.data?.outgoing.length ? (
            <Section title={t('profile.sent')}>
              <Grid minItemWidth={340} gap={Spacing.three}>
                {requests.data.outgoing.map((p) => (
                  <UserRow
                    key={p.id}
                    user={p}
                    right={<Button small variant="ghost" title={t('common.cancel')} onPress={() => action.mutate({ action: 'remove', userId: p.id })} />}
                  />
                ))}
              </Grid>
            </Section>
          ) : null}
        </>
      )}
    </Screen>
  );
}
