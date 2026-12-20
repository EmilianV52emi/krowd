import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { FieldLabel, Icon, Row } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useDesignStyles } from '@/hooks/use-design-styles';
import { useTheme } from '@/hooks/use-theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { formatWhen } from '@/lib/format';
import { localeTag } from '@/lib/i18n';

type Props = {
  label: string;
  value: Date;
  onChange: (d: Date) => void;
  minimumDate?: Date;
};

export function DateTimeField({ label, value, onChange, minimumDate }: Props) {
  const styles = useDesignStyles(makeStyles);
  const theme = useTheme();
  const scheme = useColorScheme();

  if (Platform.OS === 'ios') {
    return (
      <Row style={{ justifyContent: 'space-between' }}>
        <FieldLabel>{label}</FieldLabel>
        <DateTimePicker
          value={value}
          mode="datetime"
          display="compact"
          minuteInterval={15}
          minimumDate={minimumDate}
          accentColor={theme.primary}
          locale={localeTag()}
          themeVariant={scheme === 'light' ? 'light' : 'dark'}
          onValueChange={(_e, d) => onChange(d)}
        />
      </Row>
    );
  }

  // Android: date dialog, then time dialog.
  const open = () =>
    DateTimePickerAndroid.open({
      value,
      mode: 'date',
      minimumDate,
      onValueChange: (_e, date) => {
        DateTimePickerAndroid.open({
          value: date,
          mode: 'time',
          is24Hour: true,
          onValueChange: (_e2, time) => {
            const next = new Date(date);
            next.setHours(time.getHours(), time.getMinutes(), 0, 0);
            onChange(next);
          },
        });
      },
    });

  return (
    <View style={{ gap: Spacing.two }}>
      <FieldLabel>{label}</FieldLabel>
      <Pressable
        onPress={open}
        style={[styles.field, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
        <Icon name="calendar-outline" color="primary" />
        <ThemedText>{formatWhen(value)}</ThemedText>
      </Pressable>
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    field: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.two,
      borderWidth: 1,
      borderRadius: Radius.md,
      paddingHorizontal: 18,
      minHeight: 54,
    },
  });
