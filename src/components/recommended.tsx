import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Row, Section } from '@/components/ui';
import { BANNER_FALLBACK } from '@/constants/images';
import { Gutter, Radius, Spacing } from '@/constants/theme';
import { useRecommendedEvents } from '@/features/events';
import { useDesignStyles } from '@/hooks/use-design-styles';
import { useTheme } from '@/hooks/use-theme';
import type { Currency } from '@/lib/currency';
import { eventWhenLine, formatPrice } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { isTicketUrl, openTicketUrl } from '@/lib/tickets';
import type { RecommendedEvent } from '@/lib/types';

// Text on photos: cream on a solid midnight pill (same as the feed posts).
const CREAM = '#F1E9DA';
const PILL = 'rgba(14,17,32,0.84)';
const CARD_WIDTH = 264;

/** "60 lei" → "From 60 lei", "€70" → "From €70"; free stays "Free". */
export function ticketPriceLabel(price: number | null | undefined, t: ReturnType<typeof useT>, currency?: Currency) {
  return price == null || Number(price) === 0 ? formatPrice(price) : t('official.from', { price: formatPrice(price, currency) });
}

/** Home: official events from verified organizers, as a row of posters. Renders nothing when there are none. */
export function RecommendedRail() {
  const t = useT();
  const events = useRecommendedEvents();
  if (!events.data?.length) return null;
  return (
    <Section title={t('home.recommended')}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -Gutter.width }}
        contentContainerStyle={{ paddingHorizontal: Gutter.width, gap: Spacing.three }}>
        {events.data.map((e) => (
          <PosterCard key={e.id} event={e} />
        ))}
      </ScrollView>
    </Section>
  );
}

function PosterCard({ event: e }: { event: RecommendedEvent }) {
  const styles = useDesignStyles(makeStyles);
  const theme = useTheme();
  const t = useT();
  const uri = e.cover_url ?? e.place_photo_url;
  const [broken, setBroken] = useState(false);
  const verified = !!e.host?.is_verified_organizer;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={e.title}
      onPress={() => router.push(`/event/${e.id}`)}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: theme.backgroundElement, borderColor: theme.border, opacity: pressed ? 0.8 : 1 },
      ]}>
      <View style={styles.poster}>
        <Image
          source={uri && !broken ? { uri } : BANNER_FALLBACK}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={200}
          onError={() => setBroken(true)}
        />
        {verified ? (
          <View style={styles.pill}>
            <Ionicons name="checkmark-circle" size={13} color={CREAM} />
            <ThemedText type="label" style={styles.pillText}>
              {t('verified.label')}
            </ThemedText>
          </View>
        ) : null}
      </View>
      <View style={styles.body}>
        <ThemedText type="heading" numberOfLines={1}>
          {e.title}
        </ThemedText>
        <ThemedText type="label" themeColor="primary" numberOfLines={1}>
          {eventWhenLine(e.starts_at, e.ends_at)}
        </ThemedText>
        {e.place_name || e.area ? (
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
            {[e.place_name ?? e.area, e.county !== (e.place_name ?? e.area) ? e.county : null].filter(Boolean).join(' · ')}
          </ThemedText>
        ) : null}
        <Row style={{ justifyContent: 'space-between', marginTop: Spacing.one }}>
          <ThemedText type="mono" themeColor="textSecondary" numberOfLines={1} style={{ flex: 1 }}>
            {ticketPriceLabel(e.ticket_price, t, e.currency)}
          </ThemedText>
          {isTicketUrl(e.ticket_url) ? (
            <Button
              small
              icon="ticket-outline"
              title={t('official.getTickets')}
              onPress={(ev) => {
                // The card opens the event; this button goes straight to the ticket shop.
                ev?.stopPropagation?.();
                openTicketUrl(e.ticket_url);
              }}
            />
          ) : null}
        </Row>
      </View>
    </Pressable>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    card: { width: CARD_WIDTH, borderWidth: 1, borderRadius: Radius.lg, overflow: 'hidden' },
    poster: { aspectRatio: 16 / 10, width: '100%' },
    pill: {
      position: 'absolute',
      top: 8,
      left: 8,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: PILL,
      borderRadius: Radius.pill,
      paddingHorizontal: 8,
      paddingVertical: 3,
    },
    pillText: { color: CREAM, fontSize: 10, letterSpacing: 1 },
    body: { padding: Spacing.three, gap: 2 },
  });
