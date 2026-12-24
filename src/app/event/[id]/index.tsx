import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, Share, StyleSheet, View } from 'react-native';

import { RSVP_META, UserRow } from '@/components/cards';
import { BillCard } from '@/components/bill-card';
import { GuestBanner } from '@/components/guest-upgrade';
import { LocationPreview } from '@/components/event-map';
import { CancelPartyModal, DeletePartySheet } from '@/components/cancel-party-modal';
import { PotluckSection } from '@/components/potluck-section';
import { ticketPriceLabel } from '@/components/recommended';
import { ActionSheet, ConfirmSheet, type SheetAction } from '@/components/sheet';
import { ThemedText } from '@/components/themed-text';
import { WasThereCard } from '@/components/memories';
import { Avatar, AvatarStack, Badge, Button, Columns, EmptyState, ErrorText, Icon, IconButton, Loading, Row, Screen, Section } from '@/components/ui';
import { TracksSection } from '@/components/tracks';
import { VerifiedBadge } from '@/components/verified-badge';
import { BANNER_FALLBACK } from '@/constants/images';
import { Radius, Spacing } from '@/constants/theme';
import {
  useEvent,
  useEventRealtime,
  useGuests,
  useJoinPublicEvent,
  usePublicEventPreview,
  useRemoveGuest,
  useRsvp,
} from '@/features/events';
import { useCanManage, useSetCohost } from '@/features/cohosts';
import { useProfile, useReport } from '@/features/friends';
import { usePhotoCredit } from '@/features/venues';
import { useDesignStyles } from '@/hooks/use-design-styles';
import { useTheme } from '@/hooks/use-theme';
import { eventWhenLine, formatPrice, formatWhen } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { openDirections } from '@/lib/maps';
import { isTicketUrl, openTicketUrl } from '@/lib/tickets';
import type { EventGuest, PartyEvent, RsvpStatus } from '@/lib/types';
import { errorMessage } from '@/lib/errors';
import { useAuth, useMe } from '@/providers/auth-provider';

const ORDER: RsvpStatus[] = ['going', 'maybe', 'invited', 'declined'];

export default function EventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const event = useEvent(id);
  // Not a guest? It may still be a public party from Discover.
  const preview = usePublicEventPreview(id, event.isSuccess && !event.data);
  const t = useT();

  if (event.isPending || (event.isSuccess && !event.data && preview.isPending)) return <Loading />;
  if (event.data) return <EventHub event={event.data} refetch={event.refetch} refreshing={event.isRefetching} />;
  if (preview.data) return <PublicPreview id={id} />;
  return (
    <Screen>
      <EmptyState icon="lock-closed-outline" title={t('event.notFound')} body={t('event.notFoundBody')} />
    </Screen>
  );
}

/** What someone who isn't on the list sees of a public party: no address until they join. */
function PublicPreview({ id }: { id: string }) {
  const styles = useDesignStyles(makeStyles);
  const t = useT();
  const theme = useTheme();
  const preview = usePublicEventPreview(id, true);
  const join = useJoinPublicEvent(id);
  const p = preview.data;
  if (!p) return <Loading />;
  const full = p.capacity != null && p.going_count >= p.capacity;

  return (
    <Screen
      footer={
        <>
          {join.error ? <ErrorText message={errorMessage(join.error)} /> : null}
          <Button
            title={full ? t('status.full') : t('event.join')}
            disabled={full}
            loading={join.isPending}
            onPress={() => join.mutate()}
          />
        </>
      }>
      {p.banner_url ? <Banner uri={p.banner_url} /> : null}
      <View style={{ gap: Spacing.three }}>
        <ThemedText type="label" themeColor="primary">
          {eventWhenLine(p.starts_at, p.ends_at)} · {formatPrice(p.ticket_price, p.currency)}
        </ThemedText>
        <ThemedText type="display">{p.title}</ThemedText>
        <Row>
          <Avatar uri={p.host_avatar} name={p.host_name} size={26} />
          <ThemedText type="small" themeColor="textSecondary" style={{ flex: 1 }}>
            {t('event.hostedBy', { name: p.host_name })}
            {p.theme ? (
              <ThemedText type="small" themeColor="accent" italic>
                {' · '}
                {t('card.theme', { theme: p.theme })}
              </ThemedText>
            ) : null}
          </ThemedText>
          <Badge label={t('status.public')} color="primary" />
        </Row>
      </View>

      <View style={[styles.place, { borderColor: theme.border }]}>
        <LocationPreview lat={p.approx_lat} lng={p.approx_lng} approximate />
        <View style={[styles.placeInfo, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText type="bold">
            {p.venue_name ?? (p.area ? t('event.area', { area: p.area }) : t('outing.approxArea'))}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {t('event.addressAfterJoin')}
          </ThemedText>
        </View>
      </View>

      {p.description ? <ThemedText>{p.description}</ThemedText> : null}

      <ThemedText type="mono" themeColor="textSecondary">
        {p.capacity != null && !full
          ? `${t('card.goingCount', { n: p.going_count })} · ${t('card.spotsLeft', { n: p.capacity - p.going_count })}`
          : t('card.goingCount', { n: p.going_count })}
      </ThemedText>
    </Screen>
  );
}

function EventHub({ event: e, refetch, refreshing }: { event: PartyEvent; refetch: () => void; refreshing: boolean }) {
  const styles = useDesignStyles(makeStyles);
  const t = useT();
  const theme = useTheme();
  const me = useMe();
  const { isGuest } = useAuth();
  const guests = useGuests(e.id);
  const rsvp = useRsvp(e.id);
  const removeGuest = useRemoveGuest(e.id);
  const report = useReport();
  useEventRealtime(e.id);

  // Host or co-host (parties only) manage the party; deleting it for good and naming co-hosts stay with the host.
  const { isHost, isCohost, canManage, cohostIds } = useCanManage(e);
  const setCohost = useSetCohost(e.id);
  const canceled = !!e.canceled_at;
  const myRow = guests.data?.find((g) => g.user_id === me.id);
  // Official events (verified organizers) are public listings: tickets instead of invites, potluck and bill.
  const official = e.event_kind === 'official_event';
  const hasTickets = official && isTicketUrl(e.ticket_url);
  // The guest list carries the host's name, but strangers can't read it on an official event; the profile
  // also says whether the host is a verified organizer.
  const hostProfile = useProfile(e.host_id);
  const host = guests.data?.find((g) => g.user_id === e.host_id)?.profile ?? hostProfile.data ?? undefined;
  const hostVerified = !!hostProfile.data?.is_verified_organizer;
  const canInvite = !official && (canManage || (e.guest_can_invite && !!myRow) || e.visibility === 'public');

  const byStatus = (s: RsvpStatus) => guests.data?.filter((g) => g.status === s) ?? [];
  const headcount = byStatus('going').length;

  const [menuOpen, setMenuOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [guestSheet, setGuestSheet] = useState<EventGuest | null>(null);
  // "Make / remove co-host", confirmed on our own sheet (Alert.alert does nothing on the web).
  const [cohostChange, setCohostChange] = useState<{ guest: EventGuest; on: boolean } | null>(null);
  const [cohostError, setCohostError] = useState<string | null>(null);
  // Short confirmations and errors, shown on the page: Alert.alert does nothing on the web.
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);

  const share = async () => {
    const message = t('event.shareMessage', {
      title: e.title,
      when: formatWhen(e.starts_at),
      // An official event opens for anyone signed in; a party needs its invite link.
      link: Linking.createURL(official ? `/event/${e.id}` : `/join/${e.invite_code}`),
    });
    if (Platform.OS !== 'web') return void Share.share({ message }).catch(() => {});
    if (typeof navigator.share === 'function') return void navigator.share({ text: message }).catch(() => {});
    await navigator.clipboard?.writeText(message).catch(() => {});
    setNotice({ text: t('event.linkCopied') });
  };

  const decline = () =>
    rsvp.mutate({ status: 'declined' }, { onError: (err) => setNotice({ text: errorMessage(err), error: true }) });

  const guestMenu = (g: EventGuest) => {
    // Managing someone: not yourself, and a co-host never manages the host.
    if (!canManage || g.user_id === me.id || g.user_id === e.host_id) return router.push(`/user/${g.user_id}`);
    setGuestSheet(g);
  };

  const confirmCohost = () => {
    if (!cohostChange) return;
    setCohostError(null);
    setCohost.mutate(
      { userId: cohostChange.guest.user_id, on: cohostChange.on },
      { onSuccess: () => setCohostChange(null), onError: (err) => setCohostError(errorMessage(err)) },
    );
  };

  const leaveParty = () =>
    removeGuest.mutate(me.id, {
      onSuccess: () => router.back(),
      onError: (err) => setNotice({ text: errorMessage(err), error: true }),
    });

  const menuActions: SheetAction[] = canManage
    ? [
        ...(!canceled ? [{ label: t('menu.edit'), icon: 'create-outline' as const, onPress: () => router.push(`/event/${e.id}/edit`) }] : []),
        ...(!canceled ? [{ label: t('event.shareInvite'), icon: 'share-outline' as const, onPress: share }] : []),
        !canceled
          ? { label: t('cancel.confirm'), icon: 'close-circle-outline' as const, destructive: true, onPress: () => setCancelOpen(true) }
          : isHost
            ? { label: t('menu.delete'), icon: 'trash-outline' as const, destructive: true, onPress: () => setDeleteOpen(true) }
            : // A co-host can't delete the party for good; they take it off their own list.
              { label: t('menu.removeFromList'), icon: 'exit-outline' as const, destructive: true, onPress: leaveParty },
        // A co-host can step down by leaving; the host stays.
        ...(isCohost && !canceled ? [{ label: t('event.leave'), icon: 'exit-outline' as const, destructive: true, onPress: leaveParty }] : []),
      ]
    : [
        ...(!canceled ? [{ label: t('event.shareInvite'), icon: 'share-outline' as const, onPress: share }] : []),
        // Someone who only opened an official event from Recommended isn't on any list to leave.
        ...(myRow || !official
          ? [
              {
                label: t(canceled ? 'menu.removeFromList' : 'event.leave'),
                icon: 'exit-outline' as const,
                destructive: true,
                onPress: leaveParty,
              },
            ]
          : []),
        {
          label: t('common.report'),
          icon: 'flag-outline' as const,
          onPress: () =>
            report.mutate(
              { target_type: 'event', target_id: e.id, reason: t('event.reportReason') },
              {
                onSuccess: () => setNotice({ text: t('common.reportReceived') }),
                onError: (err) => setNotice({ text: errorMessage(err), error: true }),
              },
            ),
        },
      ];

  return (
    <Screen
      wide
      refreshing={refreshing}
      onRefresh={() => {
        refetch();
        guests.refetch();
      }}
      footer={
        // A cancelled party has nothing left to answer, invite to or edit.
        canceled ? null : official ? (
          <Row>
            {hasTickets ? (
              <Button title={t('official.getTickets')} icon="ticket-outline" style={{ flex: 1 }} onPress={() => openTicketUrl(e.ticket_url)} />
            ) : null}
            {canManage ? (
              <Button
                title={t('event.edit')}
                variant="secondary"
                style={hasTickets ? undefined : { flex: 1 }}
                onPress={() => router.push(`/event/${e.id}/edit`)}
              />
            ) : null}
          </Row>
        ) : canManage ? (
          <Row>
            <Button title={t('event.invite')} icon="person-add-outline" style={{ flex: 1 }} onPress={() => router.push(`/event/${e.id}/invite`)} />
            <Button title={t('event.edit')} variant="secondary" onPress={() => router.push(`/event/${e.id}/edit`)} />
          </Row>
        ) : myRow ? (
          <RsvpBar status={myRow.status} busy={rsvp.isPending} onRespond={() => router.push(`/event/${e.id}/rsvp`)} onDecline={decline} />
        ) : null
      }>
      <Stack.Screen
        options={{ headerRight: () => <IconButton name="ellipsis-horizontal" label={t('common.more')} onPress={() => setMenuOpen(true)} /> }}
      />
      <ActionSheet visible={menuOpen} onClose={() => setMenuOpen(false)} title={e.title} actions={menuActions} />
      <ActionSheet
        visible={!!guestSheet}
        onClose={() => setGuestSheet(null)}
        title={guestSheet?.profile.display_name}
        actions={
          guestSheet
            ? [
                { label: t('common.viewProfile'), icon: 'person-outline', onPress: () => router.push(`/user/${guestSheet.user_id}`) },
                // Parties only, host only, someone who hasn't said no.
                // A guest without an account can't co-host until they save it.
                ...(isHost && !official && !canceled && guestSheet.status !== 'declined' && !guestSheet.profile.is_guest
                  ? [
                      cohostIds.includes(guestSheet.user_id)
                        ? { label: t('cohost.remove'), icon: 'star-outline' as const, onPress: () => setCohostChange({ guest: guestSheet, on: false }) }
                        : { label: t('cohost.make'), icon: 'star' as const, onPress: () => setCohostChange({ guest: guestSheet, on: true }) },
                    ]
                  : []),
                {
                  label: t('event.removeGuest'),
                  icon: 'person-remove-outline',
                  destructive: true,
                  onPress: () => removeGuest.mutate(guestSheet.user_id, { onError: (err) => setNotice({ text: errorMessage(err), error: true }) }),
                },
              ]
            : []
        }
      />
      {cohostChange ? (
        <ConfirmSheet
          visible
          onClose={() => setCohostChange(null)}
          title={t(cohostChange.on ? 'cohost.makeConfirm' : 'cohost.removeConfirm', { name: cohostChange.guest.profile.display_name })}
          body={t(cohostChange.on ? 'cohost.makeBody' : 'cohost.removeBody')}
          cancelLabel={t('common.cancel')}
          confirmLabel={t(cohostChange.on ? 'cohost.make' : 'cohost.remove')}
          confirmVariant={cohostChange.on ? 'primary' : 'danger'}
          busy={setCohost.isPending}
          error={cohostError}
          onConfirm={confirmCohost}
        />
      ) : null}
      {canManage ? (
        <CancelPartyModal eventId={e.id} visible={cancelOpen} onClose={() => setCancelOpen(false)} onCanceled={() => setCancelOpen(false)} />
      ) : null}
      {isHost ? (
        <>
          <DeletePartySheet
            eventId={e.id}
            visible={deleteOpen}
            onClose={() => setDeleteOpen(false)}
            onDeleted={() => {
              setDeleteOpen(false);
              router.dismissAll();
              router.replace('/');
            }}
          />
        </>
      ) : null}

      <Columns
        sideWidth={420}
        main={
          <>
            {e.cover_url || e.place_photo_url ? <Banner uri={(e.cover_url ?? e.place_photo_url)!} /> : null}
            <View style={{ gap: Spacing.three }}>
              <ThemedText type="label" themeColor="primary">
                {eventWhenLine(e.starts_at, e.ends_at)}
                {official
                  ? ` · ${ticketPriceLabel(e.ticket_price, t, e.currency)}`
                  : e.ticket_price != null
                    ? ` · ${formatPrice(e.ticket_price, e.currency)}`
                    : ''}
              </ThemedText>
              <ThemedText type="display">{e.title}</ThemedText>
              <Row>
                {host ? <Avatar uri={host.avatar_url} name={host.display_name} size={26} /> : null}
                <ThemedText type="small" themeColor="textSecondary" style={{ flex: 1 }}>
                  {isHost ? t('event.hostedByYou') : host ? t('event.hostedBy', { name: host.display_name }) : ''}
                  {e.theme ? (
                    <ThemedText type="small" themeColor="accent" italic>
                      {' · '}
                      {t('card.theme', { theme: e.theme })}
                    </ThemedText>
                  ) : null}
                </ThemedText>
                {hostVerified ? <VerifiedBadge label={official} /> : null}
                {e.visibility === 'public' ? <Badge label={t('status.public')} color="primary" /> : null}
              </Row>
            </View>

            {notice ? (
              notice.error ? (
                <ErrorText message={notice.text} />
              ) : (
                <ThemedText type="small" themeColor="success">
                  {notice.text}
                </ThemedText>
              )
            ) : null}

            {canceled ? (
              <View style={[styles.canceled, { borderColor: theme.danger, backgroundColor: theme.backgroundElement }]}>
                <Row>
                  <Icon name="close-circle" color="danger" />
                  <ThemedText type="bold" themeColor="danger" style={{ flex: 1 }}>
                    {t('cancel.banner')}
                  </ThemedText>
                </Row>
                {e.cancel_reason ? <ThemedText>{t('cancel.reason', { reason: e.cancel_reason })}</ThemedText> : null}
              </View>
            ) : null}

            <GuestBanner />

            {/* Memories live on a profile, so they need an account. */}
            {!canceled && !isGuest && myRow?.status === 'going' && new Date(e.starts_at) <= new Date() ? <WasThereCard eventId={e.id} /> : null}

            {e.description ? <ThemedText>{e.description}</ThemedText> : null}

            {/* Who brings what, the split bill and song requests belong to house parties, not ticketed events. */}
            {!official ? (
              <>
                <PotluckSection
                  eventId={e.id}
                  meId={me.id}
                  isHost={canManage}
                  hostId={e.host_id}
                  guests={guests.data ?? []}
                  splitEnabled={e.split_bill_enabled}
                />

                {e.split_bill_enabled ? <BillCard eventId={e.id} meId={me.id} hostId={e.host_id} canManage={canManage} guests={guests.data ?? []} /> : null}

                <TracksSection
                  eventId={e.id}
                  meId={me.id}
                  isHost={canManage}
                  partyTitle={e.title}
                  requestsEnabled={e.music_requests_enabled !== false}
                  canShare={myRow?.status === 'going' || myRow?.status === 'maybe'}
                />
              </>
            ) : null}
          </>
        }
        side={
          <>
            {e.lat != null && e.lng != null ? (
              <View style={[styles.place, { borderColor: theme.border }]}>
                <LocationPreview lat={e.lat} lng={e.lng} title={e.place_name ?? undefined} />
                <Row style={[styles.placeInfo, { backgroundColor: theme.backgroundElement, justifyContent: 'space-between' }]}>
                  <View style={{ flex: 1 }}>
                    <ThemedText type="bold" numberOfLines={1}>
                      {e.place_name}
                    </ThemedText>
                    {e.address && e.address !== e.place_name ? (
                      <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
                        {e.address}
                      </ThemedText>
                    ) : null}
                  </View>
                  <Button
                    small
                    variant="secondary"
                    title={t('common.navigate')}
                    onPress={() => openDirections({ lat: e.lat, lng: e.lng, placeId: e.google_place_id, address: e.address })}
                  />
                </Row>
              </View>
            ) : null}

            {official && !canManage ? null : (
            <Section
              title={t('event.guests', { n: headcount })}
              action={canInvite ? <Button small variant="ghost" title={t('event.shareLink')} onPress={share} /> : null}>
              {guests.isPending ? (
                <Loading />
              ) : (
                ORDER.map((s) => {
                  const list = byStatus(s);
                  if (!list.length) return null;
                  return (
                    <View key={s} style={{ gap: Spacing.two }}>
                      <Row style={{ justifyContent: 'space-between' }}>
                        <ThemedText type="label" themeColor={RSVP_META[s].color}>
                          {t(RSVP_META[s].label)} · {list.length}
                        </ThemedText>
                        <AvatarStack people={list.map((g) => g.profile)} size={24} />
                      </Row>
                      {list.map((g) => (
                        <UserRow
                          key={g.user_id}
                          user={g.profile}
                          onPress={() => guestMenu(g)}
                          subtitle={
                            g.user_id === e.host_id ? t('event.host') : g.profile.is_guest ? undefined : `@${g.profile.username}`
                          }
                          right={
                            !official && cohostIds.includes(g.user_id) ? (
                              <Badge label={t('cohost.badge')} color="accent" />
                            ) : g.profile.is_guest ? (
                              <Badge label={t('guest.badge')} color="textSecondary" />
                            ) : undefined
                          }
                        />
                      ))}
                    </View>
                  );
                })
              )}
            </Section>
            )}
          </>
        }
      />
    </Screen>
  );
}

function Banner({ uri }: { uri: string }) {
  const styles = useDesignStyles(makeStyles);
  const theme = useTheme();
  const t = useT();
  const credit = usePhotoCredit(uri);
  const [broken, setBroken] = useState(false);
  return (
    <View style={[styles.banner, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
      <Image
        source={broken ? BANNER_FALLBACK : { uri }}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        transition={200}
        onError={(e) => {
          if (__DEV__) console.warn('[banner] failed to load', uri, e.error);
          setBroken(true);
        }}
      />
      {credit && !broken ? (
        <ThemedText type="mono" numberOfLines={1} style={styles.credit}>
          {t('banner.credit', { credit })}
        </ThemedText>
      ) : null}
    </View>
  );
}

function RsvpBar({ status, busy, onRespond, onDecline }: { status: RsvpStatus; busy: boolean; onRespond: () => void; onDecline: () => void }) {
  const t = useT();
  if (status === 'invited') {
    return (
      <Row>
        <Button title={t('rsvp.coming')} icon="checkmark" style={{ flex: 1 }} onPress={onRespond} />
        <Button title={t('rsvp.cantGo')} variant="secondary" loading={busy} onPress={onDecline} />
      </Row>
    );
  }
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <ThemedText type="label" themeColor={RSVP_META[status].color} style={{ flex: 1 }}>
        {t('rsvp.you', { status: t(RSVP_META[status].label) })}
      </ThemedText>
      {status !== 'declined' ? <Button small variant="ghost" title={t('rsvp.cantGo')} loading={busy} onPress={onDecline} /> : null}
      <Button small title={status === 'declined' ? t('rsvp.coming') : t('rsvp.change')} onPress={onRespond} />
    </Row>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    place: { borderWidth: 1, borderRadius: Radius.lg, overflow: 'hidden' },
    canceled: { borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.three, gap: Spacing.one },
    banner: { aspectRatio: 16 / 10, borderWidth: 1, borderRadius: Radius.lg, overflow: 'hidden', marginBottom: -Spacing.two },
    placeInfo: { padding: Spacing.three, gap: 2 },
    // Cream on a midnight pill, like the feed pills: readable on any photo.
    credit: {
      position: 'absolute',
      right: 8,
      bottom: 8,
      maxWidth: '90%',
      fontSize: 10,
      color: '#F1E9DA',
      backgroundColor: 'rgba(14,17,32,0.72)',
      borderRadius: Radius.pill,
      paddingHorizontal: 8,
      paddingVertical: 3,
      overflow: 'hidden',
    },
  });
