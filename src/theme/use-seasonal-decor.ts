import { useColorScheme } from '@/hooks/use-color-scheme';
import { usePreferences } from '@/lib/preferences';
import { christmasActive, isChristmasDesign } from '@/theme/seasonal';

/**
 * Whether to draw the holiday decorations (backdrop motifs, snow on the menu): only in
 * a Christmas design, while the season is on, and unless the user switched them off.
 */
export function useSeasonalDecor(): { on: boolean; scheme: 'light' | 'dark' } {
  const { design, seasonalDecor } = usePreferences();
  const scheme = useColorScheme();
  return { on: seasonalDecor && isChristmasDesign(design) && christmasActive(), scheme };
}
