import { View } from 'react-native';

import { FieldLabel } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme, useThemeFonts } from '@/hooks/use-theme';

type Props = {
  label: string;
  value: Date;
  onChange: (d: Date) => void;
  minimumDate?: Date;
};

/** Dark theme background → the browser draws its picker (iOS wheel, calendar) dark too. */
const isDark = (hex: string) => {
  const m = /^#([0-9a-f]{6})/i.exec(hex);
  if (!m) return true;
  const n = parseInt(m[1], 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 128;
};

const toLocalInput = (d: Date) => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export function DateTimeField({ label, value, onChange, minimumDate }: Props) {
  const theme = useTheme();
  const fonts = useThemeFonts();
  return (
    <View style={{ gap: Spacing.two }}>
      <FieldLabel>{label}</FieldLabel>
      <input
        type="datetime-local"
        value={toLocalInput(value)}
        min={minimumDate ? toLocalInput(minimumDate) : undefined}
        onChange={(e) => e.target.value && onChange(new Date(e.target.value))}
        style={{
          boxSizing: 'border-box',
          width: '100%',
          minHeight: 54,
          padding: '14px 18px',
          borderRadius: Radius.md,
          // 16 px or more: iOS Safari doesn't zoom the page when the field is focused.
          fontSize: 16,
          fontFamily: fonts.sans,
          colorScheme: isDark(theme.background) ? 'dark' : 'light',
          accentColor: theme.primary,
          WebkitAppearance: 'none',
          border: `1px solid ${theme.border}`,
          background: theme.backgroundElement,
          color: theme.text,
        }}
      />
    </View>
  );
}
