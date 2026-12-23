import type { DesignId } from '@/constants/theme';

// The design for someone who never picked one in Settings: Christmas during the holidays,
// Minimalist the rest of the year. A design picked by hand always wins (src/lib/preferences.tsx).
// No runtime imports, so the unit tests can load it directly.

/** 1 December – 7 January, inclusive (local time). */
export function isChristmasWindow(date: Date = new Date()): boolean {
  const month = date.getMonth();
  return month === 11 || (month === 0 && date.getDate() <= 7);
}

export function getDefaultTheme(date: Date = new Date()): DesignId {
  return isChristmasWindow(date) ? 'christmas-cozy' : 'minimalist';
}
