import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import { useT } from '@/lib/i18n';

/** The amber tick next to a verified organizer's name; `label` adds "VERIFIED". */
export function VerifiedBadge({ size = 16, label }: { size?: number; label?: boolean }) {
  const theme = useTheme();
  const t = useT();
  return (
    <View
      accessible
      accessibilityLabel={t('verified.a11y')}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
      <Ionicons name="checkmark-circle" size={size} color={theme.primary} />
      {label ? (
        <ThemedText type="label" themeColor="primary" style={{ fontSize: 10, letterSpacing: 1 }}>
          {t('verified.label')}
        </ThemedText>
      ) : null}
    </View>
  );
}
