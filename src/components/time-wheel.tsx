import { useEffect, useRef } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useT } from '@/lib/i18n';

const ROW = 40;
const VISIBLE = 3; // rows on screen; the middle one is the pick
const PAD = ((VISIBLE - 1) / 2) * ROW; // empty space above / below so 00 and the last value reach the middle

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);

const two = (n: number) => String(n).padStart(2, '0');

// Web: the browser snaps (mouse wheel, trackpad, touch) — scroll-snap on the list, each row centred.
const webSnapList = (Platform.OS === 'web' ? { scrollSnapType: 'y mandatory', overscrollBehavior: 'contain' } : {}) as ViewStyle;
const webSnapRow = (Platform.OS === 'web' ? { scrollSnapAlign: 'center' } : {}) as ViewStyle;

/** One scrolling column of numbers. Scroll, flick, mouse-wheel or tap a number. */
function WheelColumn({ values, value, onChange, label }: { values: number[]; value: number; onChange: (v: number) => void; label: string }) {
  const ref = useRef<ScrollView>(null);
  const index = Math.max(0, values.indexOf(value));
  // What the wheel itself last reported, so an outside change (a chip) scrolls it but its own scroll doesn't fight it.
  const reported = useRef(value);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scrollToIndex = (i: number, animated: boolean) => ref.current?.scrollTo({ y: i * ROW, animated });

  useEffect(() => {
    if (value === reported.current) return;
    reported.current = value;
    scrollToIndex(Math.max(0, values.indexOf(value)), true);
  }, [value, values]);

  useEffect(() => () => {
    if (settle.current) clearTimeout(settle.current);
  }, []);

  const pickAt = (y: number) => {
    const i = Math.min(values.length - 1, Math.max(0, Math.round(y / ROW)));
    if (values[i] !== reported.current) {
      reported.current = values[i];
      onChange(values[i]);
    }
  };

  // Phone: momentum / drag end. Web has no momentum events: wait for the scroll to rest.
  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => pickAt(e.nativeEvent.contentOffset.y);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (Platform.OS !== 'web') return;
    const y = e.nativeEvent.contentOffset.y;
    if (settle.current) clearTimeout(settle.current);
    settle.current = setTimeout(() => pickAt(y), 120);
  };

  return (
    <ScrollView
      ref={ref}
      accessibilityLabel={label}
      style={[styles.column, webSnapList]}
      contentContainerStyle={{ paddingVertical: PAD }}
      showsVerticalScrollIndicator={false}
      snapToInterval={ROW}
      decelerationRate="fast"
      scrollEventThrottle={16}
      nestedScrollEnabled
      contentOffset={{ x: 0, y: index * ROW }}
      // Web ignores contentOffset: put the wheel on the current value once it has a size.
      onLayout={() => scrollToIndex(index, false)}
      onMomentumScrollEnd={onEnd}
      onScrollEndDrag={onEnd}
      onScroll={onScroll}>
      {values.map((v, i) => (
        <Pressable
          key={v}
          accessibilityRole="button"
          accessibilityState={{ selected: v === value }}
          accessibilityLabel={`${label} ${two(v)}`}
          onPress={() => {
            reported.current = v;
            scrollToIndex(i, true);
            onChange(v);
          }}
          style={[styles.row, webSnapRow]}>
          <ThemedText
            type={v === value ? 'heading' : 'default'}
            themeColor={v === value ? 'text' : 'textSecondary'}
            style={{ fontVariant: ['tabular-nums'] }}>
            {two(v)}
          </ThemedText>
        </Pressable>
      ))}
    </ScrollView>
  );
}

/** Hours (00–23) and minutes (every 5) as two wheels, with a band marking the pick. `minutes` = minutes since midnight. */
export function TimeWheel({ minutes, onChange }: { minutes: number; onChange: (minutes: number) => void }) {
  const t = useT();
  const theme = useTheme();
  const hour = Math.floor(minutes / 60) % 24;
  // A time saved off the 5-minute grid (22:07) shows on the nearest step.
  const minute = Math.min(55, Math.round((minutes % 60) / 5) * 5);
  return (
    <View style={styles.wheel}>
      <View pointerEvents="none" style={[styles.band, { backgroundColor: theme.backgroundSelected }]} />
      <WheelColumn values={HOURS} value={hour} label={t('eventForm.hours')} onChange={(h) => onChange(h * 60 + minute)} />
      <ThemedText type="heading" style={styles.colon}>
        :
      </ThemedText>
      <WheelColumn values={MINUTES} value={minute} label={t('eventForm.minutes')} onChange={(m) => onChange(hour * 60 + m)} />
    </View>
  );
}

const styles = StyleSheet.create({
  wheel: { height: ROW * VISIBLE, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.two },
  band: { position: 'absolute', left: 0, right: 0, top: PAD, height: ROW, borderRadius: Radius.md },
  column: { width: 72, height: ROW * VISIBLE, flexGrow: 0 },
  row: { height: ROW, alignItems: 'center', justifyContent: 'center' },
  colon: { lineHeight: ROW },
});
