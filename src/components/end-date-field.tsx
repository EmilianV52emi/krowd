import { Switch, View } from 'react-native';

import { DateTimeField } from '@/components/date-time-field';
import { ThemedText } from '@/components/themed-text';
import { ErrorText, Row } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useT } from '@/lib/i18n';

type Props = {
  startsAt: Date;
  /** null = a one-day event (no end date). */
  endsAt: Date | null;
  onChange: (endsAt: Date | null) => void;
};

/** A day after the start, same time: a sensible first guess for a festival's last day. */
const dayAfter = (d: Date) => new Date(d.getTime() + 24 * 3600_000);

/** "Multi-day" switch for festivals and weekends: turning it on opens "Ends at". */
export function EndDateField({ startsAt, endsAt, onChange }: Props) {
  const t = useT();
  const theme = useTheme();
  return (
    <View style={{ gap: Spacing.three }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <ThemedText type="bold">{t('eventForm.multiDay')}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {t('eventForm.multiDayHelp')}
          </ThemedText>
        </View>
        <Switch
          value={!!endsAt}
          onValueChange={(on) => onChange(on ? dayAfter(startsAt) : null)}
          trackColor={{ true: theme.primaryFill, false: theme.backgroundSelected }}
          thumbColor={theme.text}
        />
      </Row>
      {endsAt ? (
        <>
          <DateTimeField label={t('eventForm.ends')} value={endsAt} onChange={onChange} minimumDate={startsAt} />
          {endsAt <= startsAt ? <ErrorText message={t('eventForm.endsBeforeStart')} /> : null}
        </>
      ) : null}
    </View>
  );
}

/** The end must come after the start (the database refuses anything else). */
export const endInvalid = (startsAt: Date, endsAt: Date | null) => !!endsAt && endsAt <= startsAt;
