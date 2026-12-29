import { useState, type PropsWithChildren } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button, Divider, Icon, IconButton, Row, TextField } from '@/components/ui';
import { COUNTIES, type County } from '@/constants/counties';
import { Radius, Spacing } from '@/constants/theme';
import { useLayout } from '@/hooks/use-layout';
import { useDesignStyles } from '@/hooks/use-design-styles';
import { useTheme } from '@/hooks/use-theme';
import { dayKey, fromKey, type DayRange } from '@/lib/dates';
import { localeTag, useT } from '@/lib/i18n';

const WEB_FULL_VIEWPORT: ViewStyle | null =
  Platform.OS === 'web'
    ? ({ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, width: '100vw', height: '100vh', zIndex: 1000 } as unknown as ViewStyle)
    : null;

/** Bottom sheet on a phone, a centred card on a computer (`maxWidth` widens the card, e.g. two months). */
function Sheet({
  visible,
  title,
  onClose,
  maxWidth,
  children,
}: PropsWithChildren<{ visible: boolean; title: string; onClose: () => void; maxWidth?: number }>) {
  const styles = useDesignStyles(makeStyles);
  const t = useT();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { wide } = useLayout();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={[{ flex: 1 }, WEB_FULL_VIEWPORT]}>
        <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel={t('common.close')} />
        {/* On a phone the dock starts below the notch, so a tall sheet (the county list) never runs under it. */}
        <View style={[styles.dock, wide ? styles.dockWide : { top: insets.top + Spacing.two }]} pointerEvents="box-none">
          <View
            style={[
              styles.sheet,
              wide ? styles.sheetWide : styles.sheetPhone,
              { flexShrink: 1, backgroundColor: theme.background, borderColor: theme.border },
              wide && maxWidth ? { maxWidth } : null,
              !wide && { paddingBottom: Math.max(insets.bottom, Spacing.three) },
            ]}>
            <Row style={{ justifyContent: 'space-between' }}>
              <ThemedText type="heading">{title}</ThemedText>
              <IconButton name="close" label={t('common.close')} onPress={onClose} />
            </Row>
            {children}
          </View>
        </View>
      </View>
    </Modal>
  );
}

// --- Dates -----------------------------------------------------------------------

/**
 * Month calendar. Tap a day for that day; tap a later day next for a period from–to.
 * Past days are off: Discover only lists what's still ahead.
 */
export function CalendarSheet({
  visible,
  value,
  onClose,
  onApply,
}: {
  visible: boolean;
  value: DayRange | null;
  onClose: () => void;
  onApply: (range: DayRange | null) => void;
}) {
  const t = useT();
  const [draft, setDraft] = useState<DayRange | null>(value);
  const [month, setMonth] = useState(() => {
    const d = value ? fromKey(value.from) : new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  // Start from the current filter each time the sheet opens.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setDraft(value);
      const d = value ? fromKey(value.from) : new Date();
      setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
    }
  }

  const tap = (key: string) => {
    if (draft && draft.from === draft.to && key > draft.from) setDraft({ from: draft.from, to: key });
    else setDraft({ from: key, to: key });
  };

  return (
    <Sheet visible={visible} title={t('calendar.title')} onClose={onClose}>
      <ThemedText type="small" themeColor="textSecondary">
        {t('calendar.hint')}
      </ThemedText>
      <MonthGrid month={month} onMonth={setMonth} range={draft} onTap={tap} />
      <Row>
        <Button title={t('discover.anytime')} variant="ghost" onPress={() => onApply(null)} />
        <Button title={t('calendar.apply')} style={{ flex: 1 }} disabled={!draft} onPress={() => onApply(draft)} />
      </Row>
    </Sheet>
  );
}

/** One month, Monday first. Days before `minKey` (default: today) are off. Also used by the event date picker. */
export function MonthGrid({
  month,
  onMonth,
  range,
  onTap,
  minKey,
}: {
  month: Date;
  onMonth: (d: Date) => void;
  range: DayRange | null;
  onTap: (key: string) => void;
  minKey?: string;
}) {
  const styles = useDesignStyles(makeStyles);
  const t = useT();
  const theme = useTheme();
  const today = dayKey(new Date());
  const first = minKey ?? today;
  const firstMonth = new Date(fromKey(first).getFullYear(), fromKey(first).getMonth(), 1);
  const canGoBack = month > firstMonth;

  const title = new Intl.DateTimeFormat(localeTag(), { month: 'long', year: 'numeric' }).format(month);
  // Monday-first week; weekday names from a known Monday.
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(localeTag(), { weekday: 'narrow' }).format(new Date(2024, 0, 1 + i)),
  );
  const lead = (month.getDay() + 6) % 7;
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = [
    ...Array<null>(lead).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1)),
  ];
  while (cells.length % 7) cells.push(null);

  return (
    <View style={{ gap: Spacing.two }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <IconButton
          name="chevron-back"
          label={t('calendar.prev')}
          color={canGoBack ? 'text' : 'border'}
          onPress={() => canGoBack && onMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
        />
        <ThemedText type="bold" style={{ textTransform: 'capitalize' }}>
          {title}
        </ThemedText>
        <IconButton
          name="chevron-forward"
          label={t('calendar.next')}
          onPress={() => onMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
        />
      </Row>
      <View style={styles.week}>
        {weekdays.map((w, i) => (
          <ThemedText key={i} type="label" themeColor="textSecondary" style={styles.weekday}>
            {w}
          </ThemedText>
        ))}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, row) => (
        <View key={row} style={styles.week}>
          {cells.slice(row * 7, row * 7 + 7).map((d, i) => {
            if (!d) return <View key={i} style={styles.cell} />;
            const key = dayKey(d);
            const past = key < first;
            const edge = !!range && (key === range.from || key === range.to);
            const inside = !!range && key > range.from && key < range.to;
            return (
              <View
                key={i}
                style={[
                  styles.cell,
                  inside && { backgroundColor: theme.warningSoft },
                  range && range.from !== range.to && key === range.from && { backgroundColor: theme.warningSoft, borderTopLeftRadius: 22, borderBottomLeftRadius: 22 },
                  range && range.from !== range.to && key === range.to && { backgroundColor: theme.warningSoft, borderTopRightRadius: 22, borderBottomRightRadius: 22 },
                ]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: edge, disabled: past }}
                  disabled={past}
                  onPress={() => onTap(key)}
                  style={({ pressed, hovered }) => [
                    styles.day,
                    edge && { backgroundColor: theme.primaryFill },
                    !edge && key === today && { borderWidth: 1, borderColor: theme.text },
                    !edge && hovered && !past && { backgroundColor: theme.backgroundSelected },
                    { opacity: past ? 0.3 : pressed ? 0.7 : 1 },
                  ]}>
                  <ThemedText type={edge ? 'smallBold' : 'small'} themeColor={edge ? 'onPrimary' : 'text'}>
                    {d.getDate()}
                  </ThemedText>
                </Pressable>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

// --- County ----------------------------------------------------------------------

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function CountySheet({
  visible,
  value,
  located,
  onClose,
  onPick,
  onUseLocation,
}: {
  visible: boolean;
  value: County | null;
  /** The county the phone is in, when known. */
  located: County | null;
  onClose: () => void;
  onPick: (c: County) => void;
  /** Discover only: "use where I am". Left out in forms. */
  onUseLocation?: () => void;
}) {
  const styles = useDesignStyles(makeStyles);
  const t = useT();
  const theme = useTheme();
  const [q, setQ] = useState('');
  const list = q.trim() ? COUNTIES.filter((c) => fold(c.name).includes(fold(q.trim()))) : COUNTIES;

  const row = (c: County) => (
    <Pressable
      key={c.id}
      accessibilityRole="radio"
      accessibilityState={{ selected: value?.id === c.id }}
      onPress={() => onPick(c)}
      style={({ pressed, hovered }) => [
        styles.countyRow,
        { backgroundColor: hovered ? theme.backgroundElement : 'transparent', opacity: pressed ? 0.7 : 1 },
      ]}>
      <ThemedText type={value?.id === c.id ? 'bold' : 'default'} style={{ flex: 1 }}>
        {c.name}
      </ThemedText>
      {value?.id === c.id ? <Icon name="checkmark" color="primary" /> : null}
    </Pressable>
  );

  return (
    <Sheet visible={visible} title={t('discover.chooseCounty')} onClose={onClose}>
      <TextField placeholder={t('discover.searchCounty')} value={q} onChangeText={setQ} autoCorrect={false} />
      {onUseLocation ? (
        <>
          <Pressable
            accessibilityRole="button"
            onPress={onUseLocation}
            style={({ pressed }) => [styles.countyRow, { opacity: pressed ? 0.7 : 1 }]}>
            <Icon name="navigate-outline" color="primary" />
            <ThemedText type="bold" themeColor="primary" style={{ flex: 1 }}>
              {located ? t('discover.useMyLocationIn', { county: located.name }) : t('discover.useMyLocation')}
            </ThemedText>
          </Pressable>
          <Divider />
        </>
      ) : null}
      <ScrollView style={{ maxHeight: 360 }} keyboardShouldPersistTaps="handled">
        {list.map(row)}
      </ScrollView>
    </Sheet>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    scrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(7, 8, 15, 0.55)' },
    dock: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'flex-end' },
    dockWide: { top: 0, justifyContent: 'center' },
    sheet: { width: '100%', maxWidth: 440, gap: Spacing.three, padding: Spacing.four, borderWidth: 1 },
    sheetPhone: { borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl, borderBottomWidth: 0, maxWidth: 560 },
    sheetWide: { borderRadius: Radius.xl },
    week: { flexDirection: 'row' },
    weekday: { flex: 1, textAlign: 'center', letterSpacing: 0 },
    cell: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' },
    day: { width: 40, height: 40, borderRadius: Math.min(Radius.pill, 20), alignItems: 'center', justifyContent: 'center' },
    countyRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 46, paddingHorizontal: Spacing.two, borderRadius: Radius.md },
  });

/** The sheet the date pickers sit in (bottom sheet on a phone, card on a computer). */
export { Sheet as PickerSheet };
