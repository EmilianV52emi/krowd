import '@/lib/local-storage';

import { countyById, type County } from '@/constants/counties';

// The county picked on Discover, remembered on this device (also Home's fallback for Recommended).

const COUNTY_KEY = 'pypa.county';

export function readCounty(): County | null {
  try {
    return countyById(localStorage.getItem(COUNTY_KEY));
  } catch {
    return null;
  }
}

export function saveCounty(c: County | null) {
  try {
    if (c) localStorage.setItem(COUNTY_KEY, c.id);
    else localStorage.removeItem(COUNTY_KEY);
  } catch {
    // best-effort; the pick still applies until the app closes
  }
}
