import { StyleSheet, Text, type TextProps } from 'react-native';

import type { FontSet, ThemeColor } from '@/constants/theme';
import { useDesign } from '@/hooks/use-theme';

export type ThemedTextProps = TextProps & {
  /**
   * display/title/heading — the design's display face (Instrument Serif in Late Set), for names of parties and screens.
   * default/bold/small/smallBold — the sans (Hanken Grotesk), for the interface.
   * label/mono — the mono (DM Mono), for dates, times and statuses ("VIN · 17 OCT · 22:00").
   */
  type?: 'display' | 'title' | 'heading' | 'default' | 'bold' | 'small' | 'smallBold' | 'label' | 'mono';
  themeColor?: ThemeColor;
  italic?: boolean;
};

export function ThemedText({ style, type = 'default', themeColor, italic, ...rest }: ThemedTextProps) {
  const { colors: theme, fonts, shape } = useDesign();
  const serif = type === 'display' || type === 'title' || type === 'heading';
  return (
    <Text
      style={[
        { color: theme[themeColor ?? 'text'] },
        styles[type],
        { fontFamily: type === 'heading' && fonts.heading ? fonts.heading : fonts[FAMILY[type]] },
        serif && shape.displayTracking && !(type === 'heading' && fonts.heading) ? { letterSpacing: shape.displayTracking } : null,
        italic && (serif ? { fontFamily: fonts.displayItalic } : { fontStyle: 'italic' }),
        style,
      ]}
      {...rest}
    />
  );
}

const FAMILY: Record<NonNullable<ThemedTextProps['type']>, keyof FontSet> = {
  display: 'display',
  title: 'display',
  heading: 'display',
  default: 'sans',
  bold: 'sansSemiBold',
  small: 'sans',
  smallBold: 'sansSemiBold',
  label: 'mono',
  mono: 'mono',
};

const styles = StyleSheet.create({
  display: { fontSize: 52, lineHeight: 54, letterSpacing: -0.5 },
  title: { fontSize: 40, lineHeight: 44 },
  heading: { fontSize: 24, lineHeight: 28 },
  default: { fontSize: 16, lineHeight: 23 },
  bold: { fontSize: 16, lineHeight: 23 },
  small: { fontSize: 14, lineHeight: 20 },
  smallBold: { fontSize: 14, lineHeight: 20 },
  label: { fontSize: 11, lineHeight: 15, letterSpacing: 2, textTransform: 'uppercase' },
  mono: { fontSize: 12, lineHeight: 17 },
});
