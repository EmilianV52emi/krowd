import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { snowColors } from '@/theme/christmas';
import { useSeasonalDecor } from '@/theme/use-seasonal-decor';

// A thin layer of snow resting on top of a bar or a button. Purely decorative: it sits in
// an absolutely positioned, pointerEvents="none" box, so it never changes a size, a hit
// target, an alignment or the safe-area padding underneath.

// viewBox 0 0 100 10: a flat top with soft drips. Stretched to the bar's width.
const BAR =
  'M0 0 H100 V3.2 C97 3.2 96.5 6.5 94.5 6.5 C92.5 6.5 92.6 3.4 89 3.4 C84 3.4 83 5 79 5 C75.5 5 75 3.2 70 3.2 ' +
  'C66 3.2 66.3 7.8 63.5 7.8 C60.8 7.8 61.2 3.5 57 3.5 C52 3.5 51.5 5.2 47 5.2 C43 5.2 42.5 3.3 37.5 3.3 ' +
  'C34 3.3 34.3 6.8 31.8 6.8 C29.3 6.8 29.6 3.4 25 3.4 C20 3.4 19.5 5 15 5 C11 5 10.5 3.2 6 3.2 ' +
  'C3.5 3.2 3.8 6 2 6 C0.6 6 0.4 3.4 0 3.4 Z';

// viewBox 0 0 52 16: a rounded cap for a 52 px round button (the "+" in the tab bar).
const BUTTON =
  'M6 12 C6 5 15 1 26 1 C37 1 46 5 46 12 C46 14 44 14.5 42.5 13 C41 11.5 39.5 15.5 37 15 C34.5 14.5 35 11.5 32 11.5 ' +
  'C29 11.5 29.5 14 26 14 C22.5 14 23 11.5 20 11.5 C17 11.5 17.5 15.5 14.5 15 C12 14.6 12 11.5 10 12.5 C8 13.5 6 14 6 12 Z';

export function SnowCap({ variant, style }: { variant: 'bar' | 'button'; style?: StyleProp<ViewStyle> }) {
  const { on, scheme } = useSeasonalDecor();
  if (!on) return null;
  const { fill, edge } = snowColors(scheme);
  const bar = variant === 'bar';
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        { position: 'absolute' },
        bar ? { top: 0, left: 0, right: 0, height: 8 } : { top: -6, left: 0, right: 0, height: 16 },
        style,
      ]}>
      <Svg width="100%" height="100%" viewBox={bar ? '0 0 100 10' : '0 0 52 16'} preserveAspectRatio={bar ? 'none' : 'xMidYMid meet'}>
        <Path d={bar ? BAR : BUTTON} fill={fill} stroke={edge} strokeWidth={bar ? 0.15 : 0.6} />
      </Svg>
    </View>
  );
}
