import { Designs } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { usePreferences } from '@/lib/preferences';

/** The picked design, in light or dark. */
export function useDesign() {
  const { design } = usePreferences();
  const scheme = useColorScheme();
  const d = Designs[design];
  return { scheme, colors: d.colors[scheme], fonts: d.fonts, shape: d.shape };
}

/** The current palette. */
export function useTheme() {
  return useDesign().colors;
}

/** The current design's font families. */
export function useThemeFonts() {
  return useDesign().fonts;
}
