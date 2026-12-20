import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Alert, Platform, StyleSheet, View } from 'react-native';

import { UserRow } from '@/components/cards';
import { LocationPreview } from '@/components/event-map';
import { ThemedText } from '@/components/themed-text';
import { Avatar, Badge, Button, EmptyState, IconButton, Loading, Row, Screen, Section } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useReport } from '@/features/friends';
import { canChangeOuting, useDeleteOuting, useOuting, useOutingJoiners, useToggleJoin } from '@/features/outings';
import { useDesignStyles } from '@/hooks/use-design-styles';
import { useTheme } from '@/hooks/use-theme';
import { ticketLine } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { openDirections } from '@/lib/maps';
import { errorMessage } from '@/lib/errors';
import { useMe } from '@/providers/auth-provider';

const VIS_LABEL = { specific: 'vis.specific', friends: 'vis.friends', nearby: 'vis.nearby' } as const;

export default function OutingScreen() {
  const styles = useDesignStyles(makeStyles);
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const theme = useTheme();
  const me = useMe();
  const outing = useOuting(id);
  const joiners = useOutingJoiners(id);
  const toggle = useToggleJoin(id, me.id);
  const del = useDeleteOuting();
  const report = useReport();

  if (outing.isPending) return <Loading />;
  if (!outing.data) {
    return (
      <Screen>
        <EmptyState icon="moon-outline" title={t('outing.ended')} body={t('outing.endedBody')} />
      </Screen>
    );
  }

  const o = outing.data;
  const mine = o.author_id === me.id;
  const first = o.author_name.split(' ')[0];
  const lead = o.venue_name
    ? mine
      ? t('outing.youGoingTo')
      : t('outing.isGoingTo', { name: first })
    : mine
      ? t('outing.youWantOut')
      : t('outing.wantsOut', { name: first });

  const menu = () =>
    Alert.alert(o.venue_name ?? t('card.whoIsIn'), undefined, [
      {
        text: t('common.report'),
        onPress: () =>
          report.mutate(
            { target_type: 'outing', target_id: o.id, reason: t('outing.reportReason') },
            { onSuccess: () => Alert.alert(t('common.thanks'), t('common.reportReceived')) },
          ),
      },
      { text: t('common.cancel'), style: 'cancel' },
    ]);

  const canChange = mine && canChangeOuting(o);
  const cancelOuting = () => {
    const body = o.join_count ? t('outing.cancelBody', { n: o.join_count }) : t('outing.cancelBodyNobody');
    const go = () => del.mutate(o.id, { onSuccess: () => router.back() });
    if (Platform.OS === 'web') {
      if (window.confirm(`${t('outing.cancelConfirm')}\n\n${body}`)) go();
      return;
    }
    Alert.alert(t('outing.cancelConfirm'), body, [
      { text: t('outing.keep'), style: 'cancel' },
      { text: t('outing.cancel'), style: 'destructive', onPress: go },
    ]);
  };

  return (
    <Screen
      refreshing={outing.isRefetching}
      onRefresh={() => {
        outing.refetch();
        joiners.refetch();
      }}
      footer={
        mine ? (
          <>
            <Row>
              <Button
                title={t('outing.move')}
                icon="swap-horizontal"
                variant="secondary"
                disabled={!canChange}
                style={{ flex: 1 }}
                onPress={() => router.push({ pathname: '/outing/edit', params: { id: o.id } })}
              />
              <Button title={t('outing.cancel')} variant="danger" loading={del.isPending} onPress={cancelOuting} />
            </Row>
            <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
              {o.changed_at ? t('outing.movedAlready') : canChange ? t('outing.moveOnce') : t('outing.tooLateToMove')}
            </ThemedText>
          </>
        ) : (
          <Button
            title={o.joined_by_me ? t('outing.youreIn') : t('outing.comingToo')}
            variant={o.joined_by_me ? 'secondary' : 'primary'}
            loading={toggle.isPending}
            onPress={() => toggle.mutate(!o.joined_by_me, { onError: (e) => Alert.alert(t('common.error'), errorMessage(e)) })}
          />
        )
      }>
      <Stack.Screen
        options={{
          headerRight: mine ? undefined : () => <IconButton name="ellipsis-horizontal" label={t('common.more')} onPress={menu} />,
        }}
      />

      <View style={{ gap: Spacing.three }}>
        <ThemedText type="label" themeColor="primary">
          {ticketLine(o.starts_at)}
        </ThemedText>
        <Row gap={Spacing.three}>
          <Avatar uri={o.author_avatar} name={o.author_name} size={52} />
          <View style={{ flex: 1 }}>
            <ThemedText themeColor="textSecondary">{lead}</ThemedText>
            <ThemedText type="title" italic={!o.venue_name}>
              {o.venue_name ?? t('card.whoIsIn')}
            </ThemedText>
          </View>
        </Row>
        <Badge label={t(VIS_LABEL[o.visibility])} color={o.visibility === 'nearby' ? 'accent' : 'primary'} />
      </View>

      {o.message ? (
        <ThemedText type="heading" themeColor="textSecondary" italic>
          „{o.message}”
        </ThemedText>
      ) : null}

      <View style={[styles.place, { borderColor: theme.border }]}>
        <LocationPreview lat={o.lat} lng={o.lng} title={o.venue_name ?? undefined} approximate={!o.venue_name} />
        <Row style={[styles.placeInfo, { backgroundColor: theme.backgroundElement, justifyContent: 'space-between' }]}>
          <ThemedText type="small" themeColor="textSecondary" style={{ flex: 1 }} numberOfLines={2}>
            {o.venue_name ? (o.address ?? o.city ?? '') : t('outing.approxArea')}
          </ThemedText>
          {o.venue_name ? (
            <Button
              small
              variant="secondary"
              title={t('common.navigate')}
              onPress={() => openDirections({ lat: o.lat, lng: o.lng, placeId: o.google_place_id })}
            />
          ) : null}
        </Row>
      </View>

      <Section title={t('outing.coming', { n: o.join_count })}>
        {joiners.data?.length ? (
          joiners.data.map((p) => <UserRow key={p.id} user={p} />)
        ) : (
          <ThemedText themeColor="textSecondary">{mine ? t('outing.noOne') : t('outing.beFirst')}</ThemedText>
        )}
      </Section>

      {!mine ? <Button variant="ghost" title={t('common.viewProfile')} onPress={() => router.push(`/user/${o.author_id}`)} /> : null}
    </Screen>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    place: { borderWidth: 1, borderRadius: Radius.lg, overflow: 'hidden' },
    placeInfo: { padding: Spacing.three },
  });
