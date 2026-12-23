// =============================================================================
// Seasonal (Christmas) switch — the ONLY place that decides whether the holiday
// designs and decorations exist.
//
// Off when any of these is true:
//   - SEASONAL_CHRISTMAS_ENABLED = false
//   - today is after SEASONAL_CHRISTMAS_UNTIL (the app goes back on its own)
//   - the build sets EXPO_PUBLIC_SEASONAL=off   (EXPO_PUBLIC_SEASONAL=on forces it on)
// Users can also hide just the decorations (backdrop + snow) in Settings.
// When off, a saved Christmas design falls back to the default design.
//
// Removing it for good after New Year (no other screen knows about it):
//   1. delete src/theme/ (seasonal.ts, christmas.ts, use-seasonal-decor.ts) and
//      src/components/seasonal-backdrop.tsx, src/components/snow-cap.tsx
//   2. src/constants/theme.ts      → remove `...ChristmasDesigns`, the two imports and
//                                    the isChristmasDesign/christmasActive check in designAvailable
//   3. src/components/ui.tsx       → remove <SeasonalBackdrop /> in Screen
//   4. src/app/sign-in.tsx         → remove the two <SeasonalBackdrop />
//   5. src/app/(tabs)/_layout.tsx  → remove tabBarBackground and the two <SnowCap … />
//   6. src/app/settings.tsx        → remove <SeasonalToggle /> and its function
//   7. src/lib/preferences.tsx     → remove `seasonalDecor` / setSeasonalDecor
//   8. src/lib/i18n.tsx            → remove the 'seasonal.*' keys
//   9. optionally `npm uninstall react-native-svg` if nothing else uses it
//   `npx tsc --noEmit` then lists anything left behind.
// =============================================================================

export const SEASONAL_CHRISTMAS_ENABLED = true;
/** Last day of the season, Bucharest time (inclusive). */
export const SEASONAL_CHRISTMAS_UNTIL = '2027-01-07';

/** The Christmas design ids (also registered in Designs while the season is on). */
export const CHRISTMAS_DESIGN_IDS = ['christmas-cozy', 'christmas-pine'] as const;
export type ChristmasDesignId = (typeof CHRISTMAS_DESIGN_IDS)[number];

const override = process.env.EXPO_PUBLIC_SEASONAL;

/** Whether the Christmas season is on right now. */
export function christmasActive(now: Date = new Date()): boolean {
  if (override === 'off') return false;
  if (override === 'on') return true;
  if (!SEASONAL_CHRISTMAS_ENABLED) return false;
  // End of the last day in Bucharest (UTC+2 in winter).
  return now.getTime() < Date.parse(`${SEASONAL_CHRISTMAS_UNTIL}T23:59:59+02:00`);
}

export const isChristmasDesign = (id: string): id is ChristmasDesignId =>
  (CHRISTMAS_DESIGN_IDS as readonly string[]).includes(id);
