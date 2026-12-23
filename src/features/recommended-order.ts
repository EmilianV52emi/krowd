// Ordering for Home's Recommended rail. No runtime imports, so the unit tests can load it.
//
// - User's county known: that county's official events first (featured, then soonest). After them,
//   featured events from elsewhere, marked "nationwide". With nothing local, everything else
//   (featured first), still marked, so the rail is never empty while official events exist.
// - County unknown: everything, featured first, then soonest; nothing marked.

export type RecommendedLike = {
  id: string;
  starts_at: string;
  is_featured?: boolean;
  county?: string | null;
  lat?: number | null;
  lng?: number | null;
};

export type Ranked<T> = { event: T; nationwide: boolean };

/** Lower-case, without diacritics: "Constanța" matches "constanta". */
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

const byFeaturedThenSoonest = (a: RecommendedLike, b: RecommendedLike) =>
  Number(!!b.is_featured) - Number(!!a.is_featured) || a.starts_at.localeCompare(b.starts_at);

/**
 * @param userCounty the user's county name ("Constanța"), or null when unknown
 * @param countyOf works out the county of a map point, for older events saved without one
 */
export function rankRecommended<T extends RecommendedLike>(
  events: T[],
  userCounty: string | null,
  countyOf: (lat: number, lng: number) => string | null,
  max = 12,
): Ranked<T>[] {
  const sorted = [...events].sort(byFeaturedThenSoonest);
  if (!userCounty) return sorted.slice(0, max).map((event) => ({ event, nationwide: false }));

  const mine = fold(userCounty);
  const countyOfEvent = (e: T) => e.county ?? (e.lat != null && e.lng != null ? countyOf(e.lat, e.lng) : null);
  const local = sorted.filter((e) => {
    const c = countyOfEvent(e);
    return !!c && fold(c) === mine;
  });
  const elsewhere = sorted.filter((e) => !local.includes(e));
  // With local events, only the featured ones from elsewhere earn a spot; without, all of them do.
  const others = local.length ? elsewhere.filter((e) => e.is_featured) : elsewhere;

  return [
    ...local.map((event) => ({ event, nationwide: false })),
    ...others.map((event) => ({ event, nationwide: true })),
  ].slice(0, max);
}

/** "Constanța" from a free-text city like "constanta" or "Cluj-Napoca" (profile's home city). */
export function countyFromCity(city: string | null | undefined, countyNames: string[]): string | null {
  if (!city?.trim()) return null;
  const c = fold(city);
  return countyNames.find((n) => c === fold(n) || c.startsWith(fold(n))) ?? null;
}
