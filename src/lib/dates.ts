import { localeTag } from '@/lib/i18n';

// Whole days in the phone's time zone, as 'YYYY-MM-DD' keys (they sort and compare as strings).

export type DayRange = { from: string; to: string };

const pad = (n: number) => String(n).padStart(2, '0');

export function dayKey(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromKey(key: string) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(d: Date, n: number) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

export const todayRange = (): DayRange => ({ from: dayKey(new Date()), to: dayKey(new Date()) });

/** Friday to Sunday of this week; from today if the weekend has already started. */
export function weekendRange(): DayRange {
  const now = new Date();
  const dow = now.getDay(); // 0 = Sunday
  const untilSunday = dow === 0 ? 0 : 7 - dow;
  const friday = dow === 0 || dow >= 5 ? now : addDays(now, 5 - dow);
  return { from: dayKey(friday), to: dayKey(addDays(now, untilSunday)) };
}

export const sameRange = (a: DayRange | null, b: DayRange | null) => a?.from === b?.from && a?.to === b?.to;

export function inRange(iso: string, range: DayRange | null) {
  if (!range) return true;
  const k = dayKey(new Date(iso));
  return k >= range.from && k <= range.to;
}

/** "Sat 18 Oct", "18 – 22 Oct", "30 Oct – 2 Nov" */
export function rangeLabel(range: DayRange) {
  const from = fromKey(range.from);
  const to = fromKey(range.to);
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const f = (opts: Intl.DateTimeFormatOptions, d: Date) => new Intl.DateTimeFormat(localeTag(), opts).format(d).replace('.', '');
  if (range.from === range.to) return cap(f({ weekday: 'short', day: 'numeric', month: 'short' }, from).replace(',', ''));
  if (from.getMonth() === to.getMonth()) return `${from.getDate()} – ${f({ day: 'numeric', month: 'short' }, to)}`;
  return `${f({ day: 'numeric', month: 'short' }, from)} – ${f({ day: 'numeric', month: 'short' }, to)}`;
}
