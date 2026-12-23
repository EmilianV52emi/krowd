import '@/lib/local-storage';

import { getLocales } from 'expo-localization';

// Ticket currencies. Each event has its own; the user's pick (or their phone's region) is the default for new ones.

export const CURRENCIES = ['RON', 'EUR', 'USD', 'GBP'] as const;
export type Currency = (typeof CURRENCIES)[number];

const KEY = 'krowd.currency';
const EURO = new Set(['AT', 'BE', 'CY', 'DE', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PT', 'SI', 'SK']);

export const isCurrency = (v: unknown): v is Currency => CURRENCIES.includes(v as Currency);

function fromTag(tag: string): Currency | null {
  const [lang, ...rest] = tag.split(/[-_]/);
  const region = rest.find((p) => /^[a-z]{2}$/i.test(p))?.toUpperCase();
  if (region === 'RO' || region === 'MD') return 'RON';
  if (region === 'US') return 'USD';
  if (region === 'GB') return 'GBP';
  if (region && EURO.has(region)) return 'EUR';
  if (lang?.toLowerCase() === 'ro') return 'RON';
  return null;
}

/** The phone / browser's currency: ro → RON, euro countries → EUR, en-US → USD, en-GB → GBP, else RON. */
export function getDefaultCurrency(): Currency {
  const tags: string[] = [];
  try {
    const l = getLocales()[0];
    if (isCurrency(l?.currencyCode)) return l.currencyCode;
    if (l?.languageTag) tags.push(l.regionCode ? `${l.languageTag.split('-')[0]}-${l.regionCode}` : l.languageTag);
  } catch {
    // no locale info: fall through to Intl / navigator
  }
  try {
    tags.push(Intl.DateTimeFormat().resolvedOptions().locale);
  } catch {
    // older engines
  }
  if (typeof navigator !== 'undefined' && navigator.language) tags.push(navigator.language);
  for (const tag of tags) {
    const c = fromTag(tag);
    if (c) return c;
  }
  return 'RON';
}

/** What new events start with: the user's own pick, else the phone's. */
export function preferredCurrency(): Currency {
  try {
    const v = localStorage.getItem(KEY);
    if (isCurrency(v)) return v;
  } catch {
    // storage blocked: use the phone's
  }
  return getDefaultCurrency();
}

export function setPreferredCurrency(c: Currency) {
  try {
    localStorage.setItem(KEY, c);
  } catch {
    // best-effort; applies until the app closes
  }
}
