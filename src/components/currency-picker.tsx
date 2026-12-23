import { useState } from 'react';
import { Pressable } from 'react-native';

import { ActionSheet } from '@/components/sheet';
import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { CURRENCIES, type Currency } from '@/lib/currency';
import { useT } from '@/lib/i18n';

/** The small "RON ▾" next to a price field; opens a list of the four currencies. */
export function CurrencyPicker({ value, onChange }: { value: Currency; onChange: (c: Currency) => void }) {
  const t = useT();
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t('currency.label')}: ${value}`}
        onPress={() => setOpen(true)}
        style={({ pressed }) => ({
          minHeight: 54,
          minWidth: 84,
          paddingHorizontal: Spacing.three,
          borderWidth: 1,
          borderColor: theme.border,
          borderRadius: Radius.md,
          backgroundColor: theme.backgroundElement,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: Spacing.one,
          opacity: pressed ? 0.7 : 1,
        })}>
        <ThemedText type="bold">{value}</ThemedText>
        <Icon name="chevron-down" size={16} color="textSecondary" />
      </Pressable>
      <ActionSheet
        visible={open}
        onClose={() => setOpen(false)}
        title={t('currency.label')}
        actions={CURRENCIES.map((c) => ({
          label: c === value ? `${c}  ✓` : c,
          icon: 'cash-outline' as const,
          onPress: () => onChange(c),
        }))}
      />
    </>
  );
}
