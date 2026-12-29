import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Avatar, Badge, Icon, Row } from '@/components/ui';
import { Radius, Spacing, type ThemeColor } from '@/constants/theme';
import { useDesignStyles } from '@/hooks/use-design-styles';
import { useTheme, useThemeFonts } from '@/hooks/use-theme';
import { formatDateRange, formatDistance, formatTime, isMultiDay, ticketDate } from '@/lib/format';
import { useT, type TKey } from '@/lib/i18n';
import type { OutingCard, PartyEvent, Profile, RsvpStatus } from '@/lib/types';

export const RSVP_META: Record<RsvpStatus, { label: TKey; color: ThemeColor }> = {
  going: { label: 'status.going', color: 'success' },
  maybe: { label: 'status.maybe', color: 'warning' },
  declined: { label: 'status.declined', color: 'textSecondary' },
  invited: { label: 'status.invited', color: 'textSecondary' },
};

const STUB = 72;
const NOTCH = 16;

/** Event card drawn as a ticket: a date stub, a dashed perforation, then the details. */
export function Ticket({
  startsAt,
  title,
  subtitle,
  meta,
  badge,
  onPress,
  canceled,
  onRemove,
  removeLabel,
}: {
  startsAt: string;
  title: string;
  /** Rose italic line (theme, host). */
  subtitle?: string | null;
  /** Mono line (time · place · count). */
  meta?: string;
  badge?: { label: string; color: ThemeColor };
  onPress?: () => void;
  /** Dimmed, title struck through. */
  canceled?: boolean;
  /** Replaces the date stub with an X (cancelled parties). */
  onRemove?: () => void;
  removeLabel?: string;
}) {
  const styles = useDesignStyles(makeStyles);
  const theme = useTheme();
  const fonts = useThemeFonts();
  const d = ticketDate(startsAt);
  const notch = { backgroundColor: theme.background };
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [
        styles.ticket,
        { backgroundColor: theme.backgroundElement, borderColor: theme.border, opacity: (canceled ? 0.72 : 1) * (pressed ? 0.75 : 1) },
      ]}>
      {onRemove ? (
        // Cancelled: the date no longer matters; the stub becomes "take it off my list".
        <Pressable
          style={({ pressed }) => [styles.stub, { opacity: pressed ? 0.6 : 1 }]}
          onPress={(e) => {
            e.stopPropagation?.();
            onRemove();
          }}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={removeLabel}>
          <Icon name="close-circle" size={30} color="danger" />
          <ThemedText type="label" themeColor="danger" style={{ fontSize: 10 }}>
            {removeLabel}
          </ThemedText>
        </Pressable>
      ) : (
        <View style={styles.stub}>
          <ThemedText type="label" themeColor="textSecondary" style={{ fontSize: 10 }}>
            {d.weekday}
          </ThemedText>
          <ThemedText style={{ fontFamily: fonts.display, fontSize: 34, lineHeight: 38 }}>{d.day}</ThemedText>
          <ThemedText type="label" themeColor="primary" style={{ fontSize: 10 }}>
            {d.month}
          </ThemedText>
        </View>
      )}
      {/* Perforation: dashes drawn as views (RN can't dash a single border side reliably) */}
      <View style={styles.perforation} pointerEvents="none">
        {Array.from({ length: 12 }, (_, i) => (
          <View key={i} style={{ width: 1, height: 4, backgroundColor: theme.perforation }} />
        ))}
      </View>
      <View style={[styles.notch, notch, { top: -NOTCH / 2 - 1 }]} />
      <View style={[styles.notch, notch, { bottom: -NOTCH / 2 - 1 }]} />
      <View style={styles.ticketBody}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: Spacing.two }}>
          <ThemedText
            type="heading"
            numberOfLines={2}
            themeColor={canceled ? 'textSecondary' : 'text'}
            style={[{ flex: 1, minWidth: 0 }, canceled && { textDecorationLine: 'line-through' }]}>
            {title}
          </ThemedText>
          {badge ? <Badge label={badge.label} color={badge.color} /> : null}
        </Row>
        {subtitle ? (
          <ThemedText type="small" themeColor="accent" italic numberOfLines={1}>
            {subtitle}
          </ThemedText>
        ) : null}
        {meta ? (
          <ThemedText type="mono" themeColor="textSecondary" numberOfLines={1}>
            {meta}
          </ThemedText>
        ) : null}
      </View>
    </Pressable>
  );
}

export function EventCard({
  event,
  status,
  isHost,
  hostName,
  onRemove,
}: {
  event: PartyEvent;
  status: RsvpStatus;
  isHost: boolean;
  hostName?: string;
  /** Cancelled parties only: host deletes it for good, a guest takes it off their list. */
  onRemove?: () => void;
}) {
  const t = useT();
  const meta = RSVP_META[status];
  const badge = event.canceled_at
    ? { label: t('status.canceled'), color: 'danger' as const }
    : isHost
      ? { label: t('status.hosting'), color: 'accent' as const }
      : { label: t(meta.label), color: meta.color };
  return (
    <Ticket
      startsAt={event.starts_at}
      title={event.title}
      subtitle={event.theme ? t('card.theme', { theme: event.theme }) : hostName ? t('card.from', { name: hostName }) : null}
      meta={[
        event.ends_at && isMultiDay(event.starts_at, event.ends_at) ? formatDateRange(event.starts_at, event.ends_at) : formatTime(event.starts_at),
        event.place_name ?? event.area,
      ]
        .filter(Boolean)
        .join(' · ')}
      badge={badge}
      onPress={() => router.push(`/event/${event.id}`)}
      canceled={!!event.canceled_at}
      onRemove={event.canceled_at ? onRemove : undefined}
      removeLabel={t(isHost ? 'ticket.delete' : 'ticket.remove')}
    />
  );
}

/**
 * A night out I'm part of — mine, or a friend's I joined — as a ticket next to the parties:
 * the place (or "who's in?"), the message, time · area · how many are coming.
 */
export function OutingTicket({ outing, isMine }: { outing: OutingCard; isMine: boolean }) {
  const t = useT();
  const first = outing.author_name.split(' ')[0];
  return (
    <Ticket
      startsAt={outing.starts_at}
      title={outing.venue_name ?? (isMine ? t('outing.youWantOut') : t('outing.wantsOut', { name: first }))}
      subtitle={outing.message ? `„${outing.message}”` : isMine ? null : t('card.withName', { name: first })}
      meta={[formatTime(outing.starts_at), outing.city, outing.join_count ? t('card.coming', { n: outing.join_count }) : null]
        .filter(Boolean)
        .join(' · ')}
      badge={{ label: isMine ? t('home.goingOut') : t('card.joined'), color: 'primary' }}
      onPress={() => router.push(`/outing/${outing.id}`)}
    />
  );
}

const VIS_LABEL = { specific: 'vis.specific', friends: 'vis.friends', nearby: 'vis.nearby' } as const;
const VIS_COLOR = { specific: 'textSecondary', friends: 'primary', nearby: 'accent' } as const;

/** "Andrei merge la / Control Club" row, separated by hairlines like a setlist. */
export function OutingCardView({ outing, distanceM, isMine }: { outing: OutingCard; distanceM?: number; isMine?: boolean }) {
  const styles = useDesignStyles(makeStyles);
  const t = useT();
  const theme = useTheme();
  const name = isMine ? t('card.you') : outing.author_name.split(' ')[0];
  return (
    <Pressable
      onPress={() => router.push(`/outing/${outing.id}`)}
      style={({ pressed }) => [styles.outing, { borderTopColor: theme.border, opacity: pressed ? 0.6 : 1 }]}>
      <Avatar uri={outing.author_avatar} name={outing.author_name} size={42} />
      <View style={{ flex: 1, gap: 2 }}>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {outing.venue_name ? t('card.isGoingTo', { name }) : t('card.wantsOut', { name })}
        </ThemedText>
        <ThemedText type="heading" numberOfLines={1} italic={!outing.venue_name}>
          {outing.venue_name ?? t('card.whoIsIn')}
        </ThemedText>
        {outing.message ? (
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
            „{outing.message}”
          </ThemedText>
        ) : null}
        <ThemedText type="mono" themeColor={outing.joined_by_me ? 'success' : 'textSecondary'} numberOfLines={1}>
          {[formatTime(outing.starts_at), distanceM != null ? formatDistance(distanceM) : null, t('card.coming', { n: outing.join_count })]
            .filter(Boolean)
            .join(' · ')}
        </ThemedText>
      </View>
      <View style={{ alignSelf: 'flex-start' }}>
        <Badge label={t(VIS_LABEL[outing.visibility])} color={VIS_COLOR[outing.visibility]} />
      </View>
    </Pressable>
  );
}

type PersonLike = Pick<Profile, 'id' | 'display_name' | 'username' | 'avatar_url'>;

export function UserRow({ user, right, onPress, subtitle }: { user: PersonLike; right?: ReactNode; onPress?: () => void; subtitle?: string }) {
  return (
    <Pressable
      onPress={onPress ?? (() => router.push(`/user/${user.id}`))}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, paddingVertical: Spacing.one })}>
      <Row gap={Spacing.three}>
        <Avatar uri={user.avatar_url} name={user.display_name} size={44} />
        <View style={{ flex: 1 }}>
          <ThemedText type="bold" numberOfLines={1}>
            {user.display_name}
          </ThemedText>
          <ThemedText type="mono" themeColor="textSecondary" numberOfLines={1}>
            {subtitle ?? `@${user.username}`}
          </ThemedText>
        </View>
        {right}
      </Row>
    </Pressable>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    ticket: { flexDirection: 'row', flex: 1, minWidth: 0, borderRadius: Radius.lg, borderWidth: 1 },
    stub: {
      width: STUB,
      paddingVertical: Spacing.three,
      alignItems: 'center',
      justifyContent: 'center',
    },
    perforation: {
      position: 'absolute',
      left: STUB,
      top: NOTCH / 2 + 4,
      bottom: NOTCH / 2 + 4,
      justifyContent: 'space-between',
    },
    notch: {
      position: 'absolute',
      left: STUB - NOTCH / 2,
      width: NOTCH,
      height: NOTCH,
      borderRadius: NOTCH / 2,
    },
    ticketBody: { flex: 1, minWidth: 0, justifyContent: 'center', paddingVertical: 14, paddingHorizontal: Spacing.three, gap: 4 },
    outing: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingTop: 14,
      paddingBottom: 2,
      borderTopWidth: StyleSheet.hairlineWidth,
    },
  });
