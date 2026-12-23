import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { CountySheet } from '@/components/discover-filters';
import { ThemedText } from '@/components/themed-text';
import { FieldLabel, Icon } from '@/components/ui';
import { COUNTIES } from '@/constants/counties';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useT } from '@/lib/i18n';

/** County picker for an event; stores the county's name ("Constanța"), filled in from the place when picked. */
export function CountyField({ value, onChange }: { value: string | null; onChange: (county: string) => void }) {
  const t = useT();
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const county = COUNTIES.find((c) => c.name === value) ?? null;
  return (
    <View style={{ gap: Spacing.two }}>
      <FieldLabel>{t('eventForm.county')}</FieldLabel>
      <Pressable
        accessibilityRole="button"
        onPress={() => setOpen(true)}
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
        <Icon name="map-outline" size={18} color="textSecondary" />
        <ThemedText themeColor={value ? 'text' : 'textSecondary'} style={{ flex: 1 }} numberOfLines={1}>
          {value ?? t('eventForm.countyPlaceholder')}
        </ThemedText>
        <Icon name="chevron-down" size={16} color="textSecondary" />
      </Pressable>
      <ThemedText type="small" themeColor="textSecondary">
        {t('eventForm.countyHelp')}
      </ThemedText>
      <CountySheet
        visible={open}
        value={county}
        located={null}
        onClose={() => setOpen(false)}
        onPick={(c) => {
          onChange(c.name);
          setOpen(false);
        }}
      />
    </View>
  );
}
