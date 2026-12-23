import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { CalendarSheet, CountySheet } from '@/components/discover-filters';
import { OutingPost, PartyPost } from '@/components/feed-post';
import { ThemedText } from '@/components/themed-text';
import { EmptyState, FilterPill, Grid, Icon, IconButton, Loading, Row, Screen, TextField } from '@/components/ui';
import { countyAt, countyById, countyCircle, type County } from '@/constants/counties';
import { Gutter, Radius, Spacing } from '@/constants/theme';
import { useDiscoverEvents } from '@/features/events';
import { useFeedOutings, useNearbyOutings } from '@/features/outings';
import { useTheme } from '@/hooks/use-theme';
import { inRange, rangeLabel, sameRange, todayRange, weekendRange, type DayRange } from '@/lib/dates';
import { distanceM } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { useCurrentLocation } from '@/lib/location';
import type { DiscoverEvent, OutingCard } from '@/lib/types';
import { useMe } from '@/providers/auth-provider';

const COUNTY_KEY = 'pypa.county';
// The server answers within 50 km of a point; a county's circle is clamped to that.
const MAX_RADIUS = 50_000;

type Post = { kind: 'party'; at: string; event: DiscoverEvent } | { kind: 'outing'; at: string; outing: OutingCard };

/** Lower-case, without diacritics: "Băneasa" matches "baneasa". */
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Everything a search can hit: the place, the party's name and theme, who posted, the message. */
function searchText(p: Post) {
  const parts =
    p.kind === 'party'
      ? [p.event.title, p.event.theme, p.event.venue_name, p.event.area, p.event.county, p.event.host_name]
      : [p.outing.venue_name, p.outing.city, p.outing.address, p.outing.author_name, p.outing.author_username, p.outing.message];
  return fold(parts.filter(Boolean).join(' '));
}

function readCounty() {
  try {
    return countyById(localStorage.getItem(COUNTY_KEY));
  } catch {
    return null;
  }
}

function saveCounty(c: County | null) {
  try {
    if (c) localStorage.setItem(COUNTY_KEY, c.id);
    else localStorage.removeItem(COUNTY_KEY);
  } catch {
    // best-effort; the pick still applies until the app closes
  }
}

/**
 * Discover: one scrolling feed of public parties and people going out in a county,
 * friends or not — so someone with no friends on the app still finds a night out.
 * The county comes from your location (or your pick); dates narrow it down.
 */
export default function DiscoverScreen() {
  const t = useT();
  const me = useMe();
  const theme = useTheme();
  const location = useCurrentLocation(true);
  const [picked, setPicked] = useState<County | null>(readCounty);
  const [range, setRange] = useState<DayRange | null>(null);
  const [sheet, setSheet] = useState<'county' | 'dates' | null>(null);
  const [query, setQuery] = useState('');

  const located = location.coords ? countyAt(location.coords.lat, location.coords.lng) : null;
  const waitingForLocation = location.status === 'loading' || location.status === 'idle';
  // Your pick, else where you are, else Bucharest once we know location won't tell us.
  const county = picked ?? located ?? (waitingForLocation ? null : countyById('bucuresti'));

  const circle = county ? countyCircle(county) : null;
  const radius = circle ? Math.min(circle.radiusM, MAX_RADIUS) : 0;
  const parties = useDiscoverEvents(circle?.center ?? null, radius, county?.name ?? null);
  const nearby = useNearbyOutings(circle?.center ?? null, radius);
  const feed = useFeedOutings();

  const inCounty = (lat: number, lng: number) => !!county && countyAt(lat, lng)?.id === county.id;
  // Parties carry their county ("Constanța" = Mamaia, Costinești, Vama Veche…). Older ones without it
  // fall back to the map point, or the town name mentioning the county.
  const partyInCounty = (e: DiscoverEvent) =>
    !!county &&
    (e.county
      ? fold(e.county) === fold(county.name)
      : inCounty(e.approx_lat, e.approx_lng) || (!!e.area && fold(e.area).includes(fold(county.name))));

  // Friends' + public outings (de-duplicated) and public parties in the county and dates, soonest first.
  const outings = new Map<string, OutingCard>();
  for (const o of [...(feed.data ?? []), ...(nearby.data ?? [])]) outings.set(o.id, o);
  const posts: Post[] = [
    ...(parties.data ?? [])
      .filter((e) => partyInCounty(e) && inRange(e.starts_at, range))
      .map((event) => ({ kind: 'party' as const, at: event.starts_at, event })),
    ...[...outings.values()]
      .filter((o) => inCounty(o.lat, o.lng) && inRange(o.starts_at, range))
      .map((outing) => ({ kind: 'outing' as const, at: outing.starts_at, outing })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  // Search narrows what's already in the county and dates — "is anyone going to Interbelic?"
  const words = fold(query.trim()).split(/\s+/).filter(Boolean);
  const shown = words.length ? posts.filter((p) => words.every((w) => searchText(p).includes(w))) : posts;

  const dist = (p: { lat: number; lng: number }) => (location.coords ? distanceM(location.coords, p) : undefined);
  const loading = !county || parties.isPending || feed.isPending;

  const presets: { label: string; range: DayRange | null }[] = [
    { label: t('discover.anytime'), range: null },
    { label: t('when.today'), range: todayRange() },
    { label: t('discover.weekend'), range: weekendRange() },
  ];
  const custom = !presets.some((p) => sameRange(p.range, range));
  const whenLabel = range ? rangeLabel(range) : t('discover.anytime');

  return (
    <Screen
      header={{
        kicker: county ? `${county.name} · ${whenLabel}` : t('discover.title'),
        title: t('discover.title'),
      }}
      wide
      refreshing={parties.isRefetching || nearby.isRefetching || feed.isRefetching}
      onRefresh={() => {
        parties.refetch();
        nearby.refetch();
        feed.refetch();
      }}
      style={{ gap: Spacing.five }}>
      <View style={{ gap: Spacing.three, marginBottom: -Spacing.three }}>
        <View style={{ maxWidth: 560 }}>
          <TextField
            placeholder={t('discover.searchPlaceholder')}
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
            returnKeyType="search"
            style={{ paddingLeft: 46, paddingRight: query ? 46 : 18 }}
          />
          <View pointerEvents="none" style={{ position: 'absolute', left: 16, top: 17 }}>
            <Icon name="search" size={20} color="textSecondary" />
          </View>
          {query ? (
            <View style={{ position: 'absolute', right: 6, top: 7 }}>
              <IconButton name="close-circle" label={t('common.clear')} color="textSecondary" size={20} onPress={() => setQuery('')} />
            </View>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('discover.chooseCounty')}
          onPress={() => setSheet('county')}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            alignSelf: 'flex-start',
            gap: Spacing.two,
            minHeight: 44,
            paddingHorizontal: Spacing.three,
            borderRadius: Radius.pill,
            borderWidth: 1,
            borderColor: theme.text,
            opacity: pressed ? 0.7 : 1,
          })}>
          <Icon name="location" size={18} color="primary" />
          <ThemedText type="bold">{county?.name ?? t('discover.chooseCounty')}</ThemedText>
          <Icon name="chevron-down" size={16} color="textSecondary" />
        </Pressable>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -Gutter.width }}
          contentContainerStyle={{ paddingHorizontal: Gutter.width }}>
          <Row>
            {presets.map((p) => (
              <FilterPill key={p.label} label={p.label} selected={sameRange(p.range, range)} onPress={() => setRange(p.range)} />
            ))}
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: custom }}
              onPress={() => setSheet('dates')}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: Spacing.one,
                minHeight: 36,
                paddingHorizontal: 14,
                borderRadius: Radius.pill,
                borderWidth: 1,
                borderColor: custom ? theme.text : theme.border,
                backgroundColor: custom ? theme.text : 'transparent',
                opacity: pressed ? 0.7 : 1,
              })}>
              <Icon name="calendar-outline" size={16} color={custom ? 'background' : 'textSecondary'} />
              <ThemedText type="small" themeColor={custom ? 'background' : 'textSecondary'}>
                {custom && range ? rangeLabel(range) : t('discover.pickDates')}
              </ThemedText>
            </Pressable>
          </Row>
        </ScrollView>
      </View>

      {loading ? (
        <Loading />
      ) : shown.length ? (
        <Grid minItemWidth={220} maxColumns={6} gap={Spacing.four}>
          {shown.map((p) =>
            p.kind === 'party' ? (
              <PartyPost key={`e-${p.event.id}`} event={p.event} />
            ) : (
              <OutingPost key={`o-${p.outing.id}`} outing={p.outing} distanceM={dist(p.outing)} isMine={p.outing.author_id === me.id} />
            ),
          )}
        </Grid>
      ) : (
        <EmptyState
          icon={words.length ? 'search-outline' : 'sparkles-outline'}
          title={
            words.length
              ? t('discover.noMatchTitle', { q: query.trim() })
              : t(range ? 'discover.emptyDatesTitle' : 'discover.emptyCountyTitle', { county: county.name })
          }
          body={words.length ? t('discover.noMatchBody') : t('discover.emptyBody')}
        />
      )}

      <CountySheet
        visible={sheet === 'county'}
        value={county}
        located={located}
        onClose={() => setSheet(null)}
        onPick={(c) => {
          setPicked(c);
          saveCounty(c);
          setSheet(null);
        }}
        onUseLocation={() => {
          setPicked(null);
          saveCounty(null);
          setSheet(null);
          if (!location.coords) location.request();
        }}
      />
      <CalendarSheet
        visible={sheet === 'dates'}
        value={range}
        onClose={() => setSheet(null)}
        onApply={(r) => {
          setRange(r);
          setSheet(null);
        }}
      />
    </Screen>
  );
}
