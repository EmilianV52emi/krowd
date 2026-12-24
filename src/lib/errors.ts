import { currentLang, translate, type TKey } from '@/lib/i18n';

// Turns whatever a call threw (network, auth, Storage, a Postgres exception) into
// a sentence the user can act on, in their language. Messages the app already
// wrote for people (thrown with t(...)) pass through untouched.

/** Exceptions raised by our own SQL functions, by their exact English text. */
const SERVER: [RegExp, TKey][] = [
  [/^This party is full/, 'error.partyFull'],
  [/^Pick a time in the future/, 'error.pastTime'],
  [/^This invite link is invalid or expired/, 'error.badInvite'],
  [/^Party not found|^Item not found/, 'error.notFound'],
  [/^You are not on the guest list/, 'error.notGuest'],
  [/^RSVP "going" or "maybe" to bring something/, 'error.rsvpFirst'],
  [/^You can share up to 10 links/, 'error.tooManyLinks'],
  [/^Pick at least one friend/, 'error.pickFriend'],
  [/^Too many people at once/, 'error.tooManyPeople'],
  [/^This party is not open/, 'error.notOpen'],
  [/^This party was canceled/, 'error.canceled'],
  [/^Cancel the party first/, 'error.cancelFirst'],
  [/can't be shared/, 'error.cantShare'],
  [/^Only verified organizers/, 'error.notVerified'],
  [/^Co-hosts are only for parties/, 'error.cohostParty'],
  [/^A co-host must be on the guest list/, 'error.cohostGuest'],
  [/^The shopper must be going/, 'error.shopperNotGoing'],
  [/^Whoever paid must be going/, 'error.payerNotGoing'],
  [/^Use a number like/, 'bill.invalidAmount'],
  // Guest join (20261230000001_guest_join.sql)
  [/^Create an account to do that/, 'error.needAccount'],
  [/^Guest access is off/, 'error.guestsOff'],
  [/^Your name must be 2 to 30/, 'error.guestName'],
  [/^Guests need an account to co-host/, 'error.guestCohost'],
  [/^Guests need an account to host/, 'error.guestHost'],
  [/^You already have an account/, 'error.hasAccount'],
  [/^Only the host can do that|^Only the host or the shopper|^Only the person going out|^Not allowed|row-level security|permission denied/i, 'error.notAllowed'],
  // A migration that hasn't been run yet: missing column, table or function.
  [/could not find the (.* )?(column|table|function)|(column|relation) .* does not exist|PGRST20[245]/i, 'error.schema'],
  [/^Sign in first|JWT expired|invalid JWT|refresh token|not authenticated|Auth session missing/i, 'error.session'],
];

/** Supabase Auth refusals, matched on the error code or its message (checked before the generic ones). */
const AUTH: [RegExp, TKey][] = [
  [/identity_already_exists|already linked to another user|identity is already linked/i, 'error.identityTaken'],
  [/email_exists|already been registered|email address .*already/i, 'error.emailTaken'],
  [/anonymous_provider_disabled|anonymous sign-ins are disabled/i, 'error.guestDisabled'],
  [/manual_linking_disabled|manual linking is disabled/i, 'error.linkingDisabled'],
];

const NETWORK =/Failed to fetch|Network request failed|NetworkError|fetch failed|Load failed|timed? ?out|AbortError|ECONN|ENOTFOUND/i;
const TOO_BIG = /maximum allowed size|Payload too large|entity too large|\b413\b/i;
const FILE_TYPE = /mime type|invalid_mime|not supported/i;
const RATE_LIMIT = /rate limit|too many requests|\b429\b/i;
const DUPLICATE = /duplicate key|already exists|23505/i;
// Database / API internals nobody should read.
const RAW = /violates|constraint|syntax error|column |relation |function .* does not exist|invalid input|null value|PGRST|^\{|Unexpected token|JSON|status code|Edge Function|non-2xx/i;

/** "PGRST204 · Could not find the 'x' column… · details · hint" — the real cause, for the UI and the console. */
export function errorDetail(e: unknown): string {
  if (!e || typeof e !== 'object') return typeof e === 'string' ? e : '';
  const { code, message, details, hint } = e as { code?: string; message?: string; details?: string | null; hint?: string | null };
  return [code, message, details, hint && `hint: ${hint}`].filter(Boolean).join(' · ');
}

export function errorMessage(e: unknown, fallback: TKey = 'common.somethingWrong'): string {
  const lang = currentLang();
  const message = e instanceof Error ? e.message : typeof e === 'string' ? e : '';
  if (!message) return translate(lang, fallback);
  const code = e && typeof e === 'object' && typeof (e as { code?: unknown }).code === 'string' ? (e as { code: string }).code : '';
  for (const [pattern, key] of AUTH) if (pattern.test(`${code} ${message}`)) return translate(lang, key);
  if (NETWORK.test(message)) return translate(lang, 'error.network');
  if (TOO_BIG.test(message)) return translate(lang, 'error.tooBig');
  if (FILE_TYPE.test(message)) return translate(lang, 'error.fileType');
  if (RATE_LIMIT.test(message)) return translate(lang, 'error.rateLimit');
  if (DUPLICATE.test(message)) return translate(lang, 'error.duplicate');
  const left = message.match(/^Only (\d+) left to claim/);
  if (left) return translate(lang, 'error.onlyLeft', { n: left[1] });
  for (const [pattern, key] of SERVER) {
    if (!pattern.test(message)) continue;
    // RLS refusals and missing columns say little on their own; keep the cause next to the friendly line.
    return key === 'error.notAllowed' || key === 'error.schema' ? `${translate(lang, key)}\n${errorDetail(e)}` : translate(lang, key);
  }
  if (RAW.test(message)) {
    // Never hide a database error behind a generic sentence: show what Supabase said.
    console.error('[error]', errorDetail(e), e);
    return `${translate(lang, fallback)}\n${errorDetail(e)}`;
  }
  return message;
}

/** Retries a flaky network call (uploads on mobile data) with a short back-off. */
export async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      const message = e instanceof Error ? e.message : String(e);
      // Only network hiccups are worth another try; a refused file stays refused.
      if (!NETWORK.test(message) && !/\b5\d\d\b|gateway|unavailable/i.test(message)) throw e;
      await new Promise((r) => setTimeout(r, 800 * (i + 1)));
    }
  }
  throw last;
}
