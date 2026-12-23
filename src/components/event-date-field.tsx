import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { MonthGrid, PickerSheet } from '@/components/discover-filters';
import { ThemedText } from '@/components/themed-text';
import { TimeWheel } from '@/components/time-wheel';
import { Button, Chip, FieldLabel, Icon, Row } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useLayout } from '@/hooks/use-layout';
import { useTheme } from '@/hooks/use-theme';
import { dayKey, fromKey, type DayRange } from '@/lib/dates';
import { formatEventDate, isMultiDay } from '@/lib/format';
import { useT } from '@/lib/i18n';

type Props = {
  startsAt: Date;
  /** Set for a multi-day event (or a one-night party saved earlier with an end time). */
  endsAt: Date | null;
  onChange: (v: { startsAt: Date; endsAt: Date | null }) => void;
  /** New events can't start in the past; editing keeps the event's own date reachable. */
  allowPast?: boolean;
};

const QUICK_TIMES = ['20:00', '21:00', '22:00', '23:00'];

const atTime = (day: Date, minutes: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(minutes / 60), minutes % 60);
const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();

/**
 * One "Date & time" row. Opens a calendar like Booking's: tap a day for a one-day event, tap a
 * later day next for a festival / weekend (the days between light up), tap again to start over.
 * The start time sits under the calendar. Saves to starts_at / ends_at as before.
 */
export function EventDateField({ startsAt, endsAt, onChange, allowPast }: Props) {
  const t = useT();
  const theme = useTheme();
  const { wide } = useLayout();
  const [open, setOpen] = useState(false);
  // When the sheet opened: "now" for the can't-start-in-the-past check (read in the tap, not during render).
  const [openedAt, setOpenedAt] = useState(0);
  const multi = !!endsAt && isMultiDay(startsAt, endsAt);

  const initialRange = (): DayRange => ({ from: dayKey(startsAt), to: multi && endsAt ? dayKey(endsAt) : dayKey(startsAt) });
  const [draft, setDraft] = useState<DayRange>(initialRange);
  const [minutes, setMinutes] = useState(() => minutesOf(startsAt));
  const [month, setMonth] = useState(() => new Date(startsAt.getFullYear(), startsAt.getMonth(), 1));

  const today = dayKey(new Date());
  // Editing an event that already started: its own day stays tappable.
  const minKey = allowPast && dayKey(startsAt) < today ? dayKey(startsAt) : today;

  const openSheet = () => {
    setDraft(initialRange());
    setMinutes(minutesOf(startsAt));
    setMonth(new Date(startsAt.getFullYear(), startsAt.getMonth(), 1));
    setOpenedAt(Date.now());
    setOpen(true);
  };

  // First tap: the start. A later day next: the end. Any tap after a period (or on the same day): start over.
  const tap = (key: string) => setDraft((d) => (d.from === d.to && key > d.from ? { from: d.from, to: key } : { from: key, to: key }));

  const apply = () => {
    const start = atTime(fromKey(draft.from), minutes);
    let end: Date | null = null;
    if (draft.to !== draft.from) end = atTime(fromKey(draft.to), minutes);
    // One day picked: keep a same-night end time saved earlier (e.g. 22:00–04:00) if it still fits.
    else if (endsAt && !multi && endsAt > start && endsAt.getTime() - start.getTime() < 24 * 3600_000) end = endsAt;
    onChange({ startsAt: start, endsAt: end });
    setOpen(false);
  };

  const nextMonth = new Date(month.getFullYear(), month.getMonth() + 1, 1);
  const draftStart = atTime(fromKey(draft.from), minutes);
  const draftEnd = draft.to !== draft.from ? atTime(fromKey(draft.to), minutes) : null;

  return (
    <View style={{ gap: Spacing.two }}>
      <FieldLabel>{t('eventForm.dateTime')}</FieldLabel>
      <Pressable
        accessibilityRole="button"
        onPress={openSheet}
        style={({ pressed }) => ({
          minHeight: 54,
          paddingHorizontal: Spacing.three,
          borderWidth: 1,
          borderColor: theme.border,
          borderRadius: Radius.md,
          backgroundColor: theme.backgroundElement,
          flexDirection: 'row',
          alignItems: 'center',
          gap: Spacing.two,
          opacity: pressed ? 0.7 : 1,
        })}>
        <Icon name="calendar-outline" size={18} color="textSecondary" />
        <ThemedText style={{ flex: 1 }} numberOfLines={1}>
          {formatEventDate(startsAt, multi ? endsAt : null)}
        </ThemedText>
        <Icon name="chevron-down" size={16} color="textSecondary" />
      </Pressable>

      <PickerSheet visible={open} title={t('eventForm.dateTime')} onClose={() => setOpen(false)} maxWidth={wide ? 760 : undefined}>
        {/* Scrolls on a small phone (calendar + time wheel can be taller than the screen); Done stays below. */}
        <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: Spacing.three }} showsVerticalScrollIndicator={false}>
          <ThemedText type="small" themeColor="textSecondary">
            {t('calendar.hint')}
          </ThemedText>
          {wide ? (
            // Computer: two months side by side, arrows on the first move both.
            <Row style={{ alignItems: 'flex-start' }} gap={Spacing.four}>
              <View style={{ flex: 1 }}>
                <MonthGrid month={month} onMonth={setMonth} range={draft} onTap={tap} minKey={minKey} />
              </View>
              <View style={{ flex: 1 }}>
                <MonthGrid month={nextMonth} onMonth={(d) => setMonth(new Date(d.getFullYear(), d.getMonth() - 1, 1))} range={draft} onTap={tap} minKey={minKey} />
              </View>
            </Row>
          ) : (
            <MonthGrid month={month} onMonth={setMonth} range={draft} onTap={tap} minKey={minKey} />
          )}

          <View style={{ gap: Spacing.two }}>
            <FieldLabel>{t('eventForm.startTime')}</FieldLabel>
            {/* Scroll / flick / mouse-wheel, or tap a number; the chips below scroll it too. */}
            <TimeWheel minutes={minutes} onChange={setMinutes} />
            <Row style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
              {QUICK_TIMES.map((q) => {
                const [h, m] = q.split(':').map(Number);
                const value = h * 60 + m;
                return <Chip key={q} label={q} selected={minutes === value} onPress={() => setMinutes(value)} />;
              })}
            </Row>
          </View>

          <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
            {formatEventDate(draftStart, draftEnd)}
          </ThemedText>
        </ScrollView>
        {/* A new event can't start in the past (today at an hour that's gone). */}
        <Button title={t('common.done')} disabled={!allowPast && draftStart.getTime() < openedAt} onPress={apply} />
      </PickerSheet>
    </View>
  );
}

