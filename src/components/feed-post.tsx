import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ShareSheet } from '@/components/share-sheet';
import { ThemedText } from '@/components/themed-text';
import { Avatar, IconButton, Row } from '@/components/ui';
import { BANNER_FALLBACK } from '@/constants/images';
import { Radius, Spacing, type ThemeColor } from '@/constants/theme';
import type { SharedPost } from '@/features/share';
import { useDesignStyles } from '@/hooks/use-design-styles';
import { useTheme, useThemeFonts } from '@/hooks/use-theme';
import type { Currency } from '@/lib/currency';
import { feedWhen, formatDateRange, formatDistance, formatPrice, isMultiDay, ticketDate } from '@/lib/format';
import { useT } from '@/lib/i18n';
import type { DiscoverEvent, OutingCard } from '@/lib/types';

// Text on photos is always cream on a solid midnight pill — readable on any image, no glow.
const CREAM = '#F1E9DA';
// Darkens the bottom of a photo so the pills and any light image stay crisp.
const SCRIM = ['rgba(14,17,32,0)', 'rgba(14,17,32,0.15)', 'rgba(14,17,32,0.7)'] as const;

/** '#RRGGBB' + opacity → '#RRGGBBAA' (theme colours are plain hex). */
const tint = (hex: string, alpha: number) =>
  /^#[0-9a-f]{6}$/i.test(hex) ? hex + Math.round(alpha * 255).toString(16).padStart(2, '0') : hex;

// Venues we've already warned about this session, so the log stays readable.
const warnedVenues = new Set<string>();

type PostProps = {
  /** App route, e.g. /event/123; also the shared link. */
  path: string;
  banner: string | null;
  title: string;
  /** Rose italic line under the banner (theme, message). */
  subtitle?: string | null;
  authorName: string;
  authorAvatar: string | null;
  /** "Interbelic · 1,2 km" */
  placeLine: string;
  startsAt: string;
  count: number;
  /** Parties only; outings have no ticket. */
  price?: number | null;
  /** Multi-day events show their date range instead of the start time. */
  endsAt?: string | null;
  currency?: Currency;
  /** Spots left / full / going — the first thing under the author's name. */
  status?: { label: string; color: ThemeColor };
  /** What the share button sends. */
  post: SharedPost;
  /** A public venue: a missing banner means the venue still needs a photo in `venues`. */
  venueName?: string | null;
};

/**
 * One Discover post, Instagram-style. The header carries everything that tells posts apart —
 * who, what (party / venue / "Who's in?"), spots left, where — then the banner with who/when/price.
 */
export function FeedPost({ path, banner, title, subtitle, authorName, authorAvatar, placeLine, startsAt, endsAt, count, price, currency, status, post, venueName }: PostProps) {
  const styles = useDesignStyles(makeStyles);
  const t = useT();
  const theme = useTheme();
  const fonts = useThemeFonts();
  const [broken, setBroken] = useState(false);
  const [sharing, setSharing] = useState(false);
  const showImage = !!banner && !broken;
  const d = ticketDate(startsAt);

  useEffect(() => {
    if (!__DEV__ || !venueName || showImage || warnedVenues.has(venueName)) return;
    warnedVenues.add(venueName);
    console.warn(
      broken
        ? `[venues] Photo failed to load for "${venueName}": ${banner}`
        : `[venues] No photo for "${venueName}" yet — upload one to the venues bucket and add a row to public.venues.`,
    );
  }, [venueName, showImage, broken, banner]);

  return (
    <>
    {/* The sheet sits outside the Pressable, so taps inside it never open the post. */}
    <ShareSheet visible={sharing} onClose={() => setSharing(false)} post={post} path={path} title={title} startsAt={startsAt} />
    <Pressable onPress={() => router.push(path as Href)} style={({ pressed }) => ({ gap: 8, opacity: pressed ? 0.85 : 1 })}>
      <Row gap={10}>
        <Avatar uri={authorAvatar} name={authorName} size={36} />
        <View style={{ flex: 1, gap: 2 }}>
          {/* One line, so every header is the same height and banners line up in the desktop grid. */}
          <ThemedText numberOfLines={1} style={{ fontSize: 15, lineHeight: 22 }}>
            <ThemedText type="bold" style={{ fontSize: 15 }}>
              {authorName}
            </ThemedText>
            <ThemedText themeColor="textSecondary" style={{ fontSize: 15 }}>
              {' · '}
            </ThemedText>
            <ThemedText style={{ fontSize: 18, fontFamily: fonts.display }}>{title}</ThemedText>
          </ThemedText>
          <ThemedText type="mono" themeColor="textSecondary" numberOfLines={1} style={{ fontSize: 11 }}>
            {status ? (
              <ThemedText type="mono" themeColor={status.color} style={{ fontSize: 11 }}>
                {status.label}
                {placeLine ? ' · ' : ''}
              </ThemedText>
            ) : null}
            {placeLine}
          </ThemedText>
        </View>
        <IconButton name="paper-plane-outline" size={22} label={t('common.share')} onPress={() => setSharing(true)} />
      </Row>

      <View style={[styles.banner, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
        {showImage ? (
          <>
            <Image
              source={{ uri: banner }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={200}
              cachePolicy="memory-disk"
              recyclingKey={banner}
              onError={(e) => {
                if (__DEV__) console.warn('[banner] failed to load', banner, e.error);
                setBroken(true);
              }}
            />
            <LinearGradient colors={SCRIM} locations={[0.35, 0.6, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
          </>
        ) : (
          // No photo (yet): a bundled night-lights backdrop tinted with the theme, and the
          // name as a typographic poster in cream — same contrast rules as a real photo.
          <View style={styles.poster}>
            <Image source={BANNER_FALLBACK} style={StyleSheet.absoluteFill} contentFit="cover" />
            <LinearGradient
              colors={[tint(theme.primary, 0.18), 'rgba(14,17,32,0.25)', tint(theme.accent, 0.18)]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />
            <LinearGradient colors={SCRIM} locations={[0.35, 0.6, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
            <ThemedText type="label" style={{ color: CREAM, opacity: 0.85 }}>
              {d.weekday} · {d.day} {d.month}
            </ThemedText>
            <ThemedText
              style={{ fontFamily: fonts.display, fontSize: 30, lineHeight: 34, textAlign: 'center', color: CREAM }}
              numberOfLines={3}>
              {title}
            </ThemedText>
            <View style={[styles.rule, { backgroundColor: CREAM, opacity: 0.5 }]} />
          </View>
        )}
        <View style={styles.overlay} pointerEvents="none">
          <View style={styles.pill}>
            <Ionicons name="people" size={14} color={CREAM} />
            <ThemedText type="mono" style={styles.pillText}>
              {t('feed.going', { n: count })}
            </ThemedText>
          </View>
          <View style={styles.pill}>
            <ThemedText type="mono" style={styles.pillText}>
              {endsAt && isMultiDay(startsAt, endsAt) ? formatDateRange(startsAt, endsAt) : feedWhen(startsAt)}
              {price !== undefined ? ` · ${formatPrice(price, currency)}` : ''}
            </ThemedText>
          </View>
        </View>
      </View>

      {subtitle ? (
        <ThemedText type="small" themeColor="accent" italic numberOfLines={2}>
          {subtitle}
        </ThemedText>
      ) : null}
    </Pressable>
    </>
  );
}

export function PartyPost({ event }: { event: DiscoverEvent }) {
  const t = useT();
  const full = event.capacity != null && event.going_count >= event.capacity;
  return (
    <FeedPost
      path={`/event/${event.id}`}
      post={{ event: event.id }}
      banner={event.banner_url}
      title={event.title}
      subtitle={event.theme ? t('card.theme', { theme: event.theme }) : null}
      authorName={event.host_name}
      authorAvatar={event.host_avatar}
      // "Costinești · Constanța · 12 km": the exact town, then the county (when it says something new).
      placeLine={[event.venue_name ?? event.area, event.county !== (event.venue_name ?? event.area) ? event.county : null, formatDistance(event.distance_m)]
        .filter(Boolean)
        .join(' · ')}
      startsAt={event.starts_at}
      endsAt={event.ends_at}
      count={event.going_count}
      price={event.ticket_price}
      currency={event.currency}
      venueName={event.venue_name}
      status={
        event.joined
          ? { label: t('status.going'), color: 'success' }
          : full
            ? { label: t('status.full'), color: 'textSecondary' }
            : event.capacity != null
              ? { label: t('card.spotsLeft', { n: event.capacity - event.going_count }), color: 'primary' }
              : undefined
      }
    />
  );
}

export function OutingPost({ outing, distanceM, isMine }: { outing: OutingCard; distanceM?: number; isMine?: boolean }) {
  const t = useT();
  const name = isMine ? t('card.you') : outing.author_name;
  return (
    <FeedPost
      path={`/outing/${outing.id}`}
      post={{ outing: outing.id }}
      banner={outing.place_photo_url}
      title={outing.venue_name ?? t('card.whoIsIn')}
      subtitle={outing.message ? `„${outing.message}”` : null}
      authorName={name}
      authorAvatar={outing.author_avatar}
      placeLine={[
        outing.venue_name ? t('feed.goingOut') : t('feed.lookingForCompany'),
        distanceM != null ? formatDistance(distanceM) : outing.city,
      ]
        .filter(Boolean)
        .join(' · ')}
      startsAt={outing.starts_at}
      // The author is going too.
      count={Number(outing.join_count) + 1}
      venueName={outing.venue_name}
      status={outing.joined_by_me ? { label: t('status.going'), color: 'success' } : undefined}
    />
  );
}

const makeStyles = () =>
  StyleSheet.create({
    // 4:3 landscape: compact, so several posts fit on a phone screen.
    banner: { aspectRatio: 4 / 3, borderRadius: Radius.lg, borderWidth: 1, overflow: 'hidden' },
    poster: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.two, padding: Spacing.three, paddingBottom: 56 },
    rule: { width: 48, height: 1 },
    overlay: {
      position: 'absolute',
      left: 12,
      right: 12,
      bottom: 12,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-end',
    },
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: 'rgba(14,17,32,0.84)',
      borderRadius: Radius.pill,
      paddingHorizontal: 12,
      paddingVertical: 7,
    },
    pillText: { color: CREAM, fontSize: 12 },
  });

