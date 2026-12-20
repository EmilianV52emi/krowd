import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect } from 'react-native-svg';

import { useTheme } from '@/hooks/use-theme';
import { useSeasonalDecor } from '@/theme/use-seasonal-decor';

// Hand-drawn-ish Christmas line art behind a screen: a sketched tree, gifts with bows,
// pine & berry sprigs, a candle and a few small stars. Drawn in the text colour at ~6 %
// opacity, kept to the edges, and a scrim of the background over the reading column —
// it should be noticed only on a second look. Static (nothing moves), so it is fine with
// prefers-reduced-motion. Vector only: no PNGs in the bundle.

const OPACITY = 0.06;

function Tree({ color }: { color: string }) {
  return (
    <G stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none">
      <Path d="M60 12 L42 40 L52 40 L34 66 L46 66 L26 94 L94 94 L74 66 L86 66 L68 40 L78 40 Z" />
      <Path d="M54 108 L54 94 M66 108 L66 94 M50 108 L70 108" />
      <Path d="M60 4 L62.5 9 L68 9.5 L64 13 L65.5 18.5 L60 15.5 L54.5 18.5 L56 13 L52 9.5 L57.5 9 Z" />
      <Path d="M40 58 Q60 64 78 54 M34 84 Q60 92 86 80" />
      <Circle cx={48} cy={52} r={2.5} />
      <Circle cx={70} cy={74} r={2.5} />
      <Circle cx={44} cy={82} r={2.5} />
    </G>
  );
}

function Gift({ color }: { color: string }) {
  return (
    <G stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none">
      <Rect x={18} y={48} width={84} height={58} rx={4} />
      <Rect x={12} y={36} width={96} height={14} rx={3} />
      <Line x1={60} y1={36} x2={60} y2={106} />
      <Path d="M60 36 C48 18 30 22 36 32 C40 38 52 37 60 36 C68 37 80 38 84 32 C90 22 72 18 60 36 Z" />
    </G>
  );
}

function Sprig({ color }: { color: string }) {
  return (
    <G stroke={color} strokeWidth={2} strokeLinecap="round" fill="none">
      <Path d="M10 100 Q50 70 108 20" />
      {[0, 1, 2, 3, 4, 5, 6].map((i) => {
        const x = 22 + i * 12;
        const y = 92 - i * 10.5;
        return <Path key={i} d={`M${x} ${y} l-10 -6 M${x} ${y} l4 -12`} />;
      })}
      <Circle cx={70} cy={62} r={4} />
      <Circle cx={78} cy={66} r={4} />
      <Circle cx={73} cy={71} r={4} />
    </G>
  );
}

function Candle({ color }: { color: string }) {
  return (
    <G stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none">
      <Rect x={48} y={44} width={24} height={60} rx={3} />
      <Path d="M60 44 L60 36" />
      <Path d="M60 34 C52 26 58 16 60 10 C62 16 68 26 60 34 Z" />
      <Path d="M40 104 L80 104" />
    </G>
  );
}

function Sparkle({ color }: { color: string }) {
  return <Path d="M60 40 L64 56 L80 60 L64 64 L60 80 L56 64 L40 60 L56 56 Z" stroke={color} strokeWidth={2} fill="none" strokeLinejoin="round" />;
}

type Motif = { C: (p: { color: string }) => React.ReactElement; size: number; style: object; rotate?: number };

// Edges and corners only; the middle stays clear for text.
const MOTIFS: Motif[] = [
  { C: Tree, size: 150, style: { top: 70, left: -28 } },
  { C: Sprig, size: 140, style: { top: 10, right: -24 }, rotate: 10 },
  { C: Sparkle, size: 46, style: { top: 210, right: 36 } },
  { C: Gift, size: 120, style: { top: '46%', right: -30 }, rotate: -8 },
  { C: Sparkle, size: 36, style: { top: '38%', left: 18 } },
  { C: Candle, size: 110, style: { bottom: 170, left: -20 } },
  { C: Sprig, size: 130, style: { bottom: 40, right: -18 }, rotate: 190 },
  { C: Gift, size: 96, style: { bottom: 70, left: '38%' }, rotate: 6 },
  { C: Sparkle, size: 30, style: { bottom: 260, right: 64 } },
];

export function SeasonalBackdrop() {
  const { on } = useSeasonalDecor();
  const theme = useTheme();
  if (!on) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden', zIndex: 0 }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[StyleSheet.absoluteFill, { opacity: OPACITY }]}>
        {MOTIFS.map(({ C, size, style, rotate }, i) => (
          <View key={i} style={[{ position: 'absolute', width: size, height: size }, style, rotate ? { transform: [{ rotate: `${rotate}deg` }] } : null]}>
            <Svg width="100%" height="100%" viewBox="0 0 120 120">
              <C color={theme.text} />
            </Svg>
          </View>
        ))}
      </View>
      {/* Readability scrim: fades the motifs out towards the reading column. */}
      <LinearGradient
        colors={[`${theme.background}00`, `${theme.background}B3`, `${theme.background}B3`, `${theme.background}00`]}
        locations={[0, 0.3, 0.7, 1]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}
