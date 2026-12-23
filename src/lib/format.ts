import type { Currency } from '@/lib/currency';
import { currentLang, localeTag, translate } from '@/lib/i18n';

// Formatters follow the app language (RO/EN); times are always 24h.

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(localeTag(), opts);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function formatTime(iso: string | Date) {
  return fmt({ hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
}

function dayOffset(d: Date) {
  const now = new Date();
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  return Math.round((startOfDay(d) - startOfDay(now)) / 86_400_000);
}

/** "Tonight · 21:00", "Tomorrow · 22:30", "Fri 17 Oct · 20:00" */
export function formatWhen(iso: string | Date) {
  const d = new Date(iso);
  const days = dayOffset(d);
  const lang = currentLang();
  const label =
    days === 0
      ? translate(lang, d.getHours() >= 17 ? 'when.tonight' : 'when.today')
      : days === 1
        ? translate(lang, 'when.tomorrow')
        : cap(fmt({ weekday: 'short', day: 'numeric', month: 'short' }).format(d).replace(',', ''));
  return `${label} · ${formatTime(d)}`;
}

/** Ticket stub parts: { weekday: 'VIN', day: '17', month: 'OCT' } */
export function ticketDate(iso: string | Date) {
  const d = new Date(iso);
  const clean = (s: string) => s.replace('.', '').toUpperCase();
  return {
    weekday: clean(fmt({ weekday: 'short' }).format(d)).slice(0, 3),
    day: String(d.getDate()),
    month: clean(fmt({ month: 'short' }).format(d)).slice(0, 3),
  };
}

/** "JOI · 15 OCT" — the kicker above screen titles. */
export function todayKicker() {
  const { weekday, day, month } = ticketDate(new Date());
  return `${weekday} · ${day} ${month}`;
}

/** "VIN · 17 OCT · 22:00" */
export function ticketLine(iso: string | Date) {
  const { weekday, day, month } = ticketDate(iso);
  return `${weekday} · ${day} ${month} · ${formatTime(iso)}`;
}

/**
 * A festival / weekend rather than a night: a later calendar day and more than 12 hours long
 * (a party from 22:00 to 04:00 stays a one-night event).
 */
export function isMultiDay(starts: string | Date, ends: string | Date | null | undefined) {
  if (!ends) return false;
  const a = new Date(starts);
  const b = new Date(ends);
  return a.toDateString() !== b.toDateString() && b.getTime() - a.getTime() > 12 * 3600_000;
}

/** "3–5 aug.", "30 iul. – 2 aug." (in English "3–5 Aug"). */
export function formatDateRange(starts: string | Date, ends: string | Date) {
  const a = new Date(starts);
  const b = new Date(ends);
  const month = (d: Date) => fmt({ month: 'short' }).format(d);
  if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) return `${a.getDate()}–${b.getDate()} ${month(b)}`;
  return `${a.getDate()} ${month(a)} – ${b.getDate()} ${month(b)}`;
}

/** The date field: "19 ian. 2027 · 22:00", or "19–22 ian. 2027 · 22:00" / "30 ian. – 2 feb. 2027 · 22:00". */
export function formatEventDate(starts: Date, ends: Date | null) {
  const day = (d: Date, withYear: boolean) =>
    fmt({ day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) }).format(d);
  const time = formatTime(starts);
  if (!ends || !isMultiDay(starts, ends)) return `${day(starts, true)} · ${time}`;
  const sameYear = starts.getFullYear() === ends.getFullYear();
  const sameMonth = sameYear && starts.getMonth() === ends.getMonth();
  if (sameMonth) return `${starts.getDate()}–${day(ends, true)} · ${time}`;
  return `${day(starts, !sameYear)} – ${day(ends, true)} · ${time}`;
}

/** The event's when-line: the date range for a multi-day event, else "VIN · 17 OCT · 22:00". */
export function eventWhenLine(starts: string | Date, ends?: string | Date | null) {
  return ends && isMultiDay(starts, ends) ? formatDateRange(starts, ends) : ticketLine(starts);
}

export function timeAgo(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return translate(currentLang(), 'ago.now');
  // 'short', not 'narrow': in Romanian 'narrow' prints "-3 m" instead of "acum 3 min".
  const rtf = new Intl.RelativeTimeFormat(localeTag(), { numeric: 'always', style: 'short' });
  const say = (n: number, unit: Intl.RelativeTimeFormatUnit) => rtf.format(-n, unit).replace(/\.$/, '');
  if (s < 3600) return say(Math.floor(s / 60), 'minute');
  if (s < 86400) return say(Math.floor(s / 3600), 'hour');
  return say(Math.floor(s / 86400), 'day');
}

/** Great-circle distance in metres. */
export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6_371_000;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function formatDistance(m: number) {
  const n = new Intl.NumberFormat(localeTag(), { maximumFractionDigits: m < 10_000 ? 1 : 0 });
  return m < 1000 ? `${Math.round(m / 50) * 50 || 50} m` : `${n.format(m / 1000)} km`;
}

/** "SÂM · 22:00" — short day + time for feed posts (just the time when it's today). */
export function feedWhen(iso: string | Date) {
  const d = new Date(iso);
  return dayOffset(d) === 0 ? formatTime(d) : `${ticketDate(d).weekday} · ${formatTime(d)}`;
}

/** "50 lei", "49,90 lei", or "Free" / "Gratis" when there's no price. */
/** "60 lei", "€70", "$25", "£30" (each event's own currency); 0 / none → "Free". */
export function formatPrice(price: number | null | undefined, currency: Currency = 'RON') {
  if (price == null || Number(price) === 0) return translate(currentLang(), 'feed.free');
  if (currency === 'RON') return `${new Intl.NumberFormat(localeTag(), { maximumFractionDigits: 2 }).format(Number(price))} lei`;
  try {
    return new Intl.NumberFormat(localeTag(), { style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(Number(price));
  } catch {
    return `${Number(price)} ${currency}`;
  }
}
