import type { Currency } from '@/lib/currency';

// Domain types mirroring supabase/migrations. Once you have a hosted project,
// `npx supabase gen types typescript --linked > src/lib/database.types.ts`
// can replace these with generated ones.

export type Profile = {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  bio: string | null;
  home_city: string | null;
  base_music: Partial<MusicPrefs>;
  /** A club / festival / promoter checked by the Krowd team (set by an admin only). */
  is_verified_organizer?: boolean;
  /** Joined through an invite link without an account (anonymous sign-in). Set by the database. */
  is_guest?: boolean;
  created_at: string;
};

export type FriendshipStatus = 'none' | 'friends' | 'incoming' | 'outgoing' | 'blocked';

export type RsvpStatus = 'invited' | 'going' | 'maybe' | 'declined';

export type MusicPrefs = {
  genres: string[];
  veto?: string;
  energy?: number; // 1–5
  era?: number; // 0 = throwbacks, 1 = brand new
  request?: string;
};

export type Vibe = {
  respondents: number;
  ready: boolean;
  genres: { genre: string; pct: number }[];
  avoid: string[];
  energy: number | null;
  era: number | null;
  requests: string[];
  computed_at: string;
};

export type PartyEvent = {
  id: string;
  host_id: string;
  title: string;
  theme: string | null;
  description: string | null;
  starts_at: string;
  ends_at: string | null;
  place_name: string | null;
  address: string | null;
  google_place_id: string | null;
  lat: number | null;
  lng: number | null;
  cover_url: string | null;
  guest_can_invite: boolean;
  /** Some "who brings what" categories can be a shared shopping list with a split receipt. */
  split_bill_enabled: boolean;
  /** Guests can share Spotify / YouTube links; off for concerts or fixed DJ sets. */
  music_requests_enabled: boolean;
  /** Anyone with the invite link can join with just a name, no account (20261230000001_guest_join.sql). */
  allow_guests?: boolean;
  /** Set when the host cancelled the party (it stays, so guests can see why). */
  canceled_at: string | null;
  cancel_reason: string | null;
  visibility: EventVisibility;
  capacity: number | null;
  /** Neighbourhood/city shown on Discover before someone joins. */
  area: string | null;
  /** null = free. */
  ticket_price: number | null;
  /** The ticket price's currency (RON unless the host picked another). */
  currency?: Currency;
  /** County name as in constants/counties ("Constanța"), so Discover shows a whole county. */
  county?: string | null;
  /** The venue's photo from PYPA's venue database; `cover_url` (the host's own banner) wins when set. */
  place_photo_url: string | null;
  /** The place is a business, so its name and photo may show before joining. */
  venue_public: boolean;
  /** 'official_event': posted by a verified organizer, public, with a ticket link. */
  event_kind?: EventKind;
  /** External ticket shop (http/https only). */
  ticket_url?: string | null;
  /** Shown first under Recommended on Home (verified hosts only). */
  is_featured?: boolean;
  invite_code: string;
  vibe_cache: Vibe | null;
  created_at: string;
};

export type EventVisibility = 'private' | 'public';

export type EventKind = 'party' | 'official_event';

/** An official / featured event on Home's Recommended rail. */
export type RecommendedEvent = Pick<
  PartyEvent,
  | 'id'
  | 'title'
  | 'starts_at'
  | 'ends_at'
  | 'place_name'
  | 'area'
  | 'county'
  | 'cover_url'
  | 'place_photo_url'
  | 'ticket_price'
  | 'currency'
  | 'ticket_url'
  | 'is_featured'
  | 'lat'
  | 'lng'
> & { host: Pick<Profile, 'id' | 'display_name' | 'is_verified_organizer'> | null };

/** A public party as listed on Discover — no address, location rounded to ~1 km. */
export type DiscoverEvent = {
  id: string;
  title: string;
  theme: string | null;
  starts_at: string;
  area: string | null;
  host_id: string;
  host_name: string;
  host_avatar: string | null;
  going_count: number;
  capacity: number | null;
  distance_m: number;
  approx_lat: number;
  approx_lng: number;
  joined: boolean;
  /** Only for real venues (clubs, bars); null for home parties. */
  venue_name: string | null;
  banner_url: string | null;
  ticket_price: number | null;
  county?: string | null;
  currency?: Currency;
  /** Multi-day events only. */
  ends_at?: string | null;
};

export type PublicEventPreview = Omit<DiscoverEvent, 'distance_m' | 'joined'> & { description: string | null };

export type EventGuest = {
  event_id: string;
  user_id: string;
  invited_by: string | null;
  status: RsvpStatus;
  responded_at: string | null;
  profile: Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_url' | 'is_guest'>;
};

export type PotluckCategory = 'drinks' | 'snacks' | 'food' | 'supplies' | 'other';

/** `bring`: guests write what they bring. `split_bill`: guests ask for things, the host buys them and splits the receipt. */
export type BringMode = 'bring' | 'split_bill';

export type PotluckItem = {
  id: string;
  event_id: string;
  name: string;
  category: PotluckCategory;
  mode: BringMode;
  qty_needed: number;
  sort: number;
  /** Shopping lists only: who buys it; null = the host. */
  shopper_id: string | null;
};

/** One guest's free-text answer under a category: "vodka, apă minerală, vin". */
export type PotluckContribution = {
  id: string;
  item_id: string;
  event_id: string;
  user_id: string;
  body: string;
  /** Split-bill lists only: the host ticked it as bought. */
  is_purchased: boolean;
  /** Split-bill lists only: only the owner pays for it. Hidden from other guests. */
  is_personal: boolean;
  /** Personal lines: the price, set by the host / shopper / payer… */
  personal_amount: number | null;
  /** …and the receipt it was on. */
  bill_id: string | null;
  created_at: string;
};

/** One receipt for the split-bill categories; a party can have several (shops, payers). */
export type EventBill = {
  id: string;
  event_id: string;
  /** "Carrefour", "Benzinărie"; null = just "Receipt". */
  title: string | null;
  paid_by: string;
  total_amount: number;
  currency: string;
  /** Path in the private `receipts` bucket. */
  receipt_path: string | null;
  created_at: string;
  updated_at: string;
};

export type FriendGroupColor = 'amber' | 'rose' | 'sage' | 'cream';

export type FriendGroup = {
  id: string;
  owner_id: string;
  name: string;
  color: FriendGroupColor;
  created_at: string;
  member_ids: string[];
};

export type OutingVisibility = 'specific' | 'friends' | 'nearby';

export type OutingCard = {
  id: string;
  author_id: string;
  /** null = "I want to go out, who's in?" — no venue yet, location is the author's rounded area. */
  venue_name: string | null;
  address: string | null;
  google_place_id: string | null;
  lat: number;
  lng: number;
  city: string | null;
  message: string | null;
  starts_at: string;
  expires_at: string;
  visibility: OutingVisibility;
  created_at: string;
  author_name: string;
  author_username: string;
  author_avatar: string | null;
  join_count: number;
  joined_by_me: boolean;
  place_photo_url: string | null;
  /** Set once the author used their one move (place and/or time). */
  changed_at: string | null;
};

export type NotificationKind =
  | 'event_canceled'
  | 'friend_request'
  | 'friend_accepted'
  | 'event_invite'
  | 'rsvp'
  | 'potluck_claim'
  | 'outing_invite'
  | 'outing_join'
  | 'outing_cancelled'
  | 'outing_changed'
  | 'event_reminder'
  /** A friend sent you a Discover post. */
  | 'post_shared'
  /** A friend posted a night out (for friends or anyone nearby). */
  | 'friend_out';

export type AppNotification = {
  id: string;
  user_id: string;
  actor_id: string | null;
  kind: NotificationKind;
  event_id: string | null;
  outing_id: string | null;
  data: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
  actor: Pick<Profile, 'id' | 'display_name' | 'avatar_url'> | null;
  event: Pick<PartyEvent, 'id' | 'title'> | null;
  outing: { id: string; venue_name: string | null } | null;
};

export type Place = {
  placeId: string | null;
  name: string;
  address: string;
  lat: number;
  lng: number;
  city: string | null;
  /** A business (club, bar…) rather than a home address. */
  isVenue?: boolean;
  /** From PYPA's venue database (community or Wikimedia Commons photo) — never Google. */
  photoUrl?: string | null;
  /** Author + licence for a Wikimedia photo. */
  photoCredit?: string | null;
};

/** "I was there": a party on someone's profile, with a copy of its name, date, place and banner. */
export type Memory = {
  id: string;
  /** null once the host deleted the party; the post stays. */
  event_id: string | null;
  user_id: string;
  photo_url: string | null;
  caption: string | null;
  title: string;
  starts_at: string;
  place_name: string | null;
  banner_url: string | null;
  created_at: string;
};

/** A Spotify / YouTube link a guest shared for a party. */
export type EventTrack = {
  id: string;
  event_id: string;
  user_id: string;
  url: string;
  platform: 'spotify' | 'youtube' | 'youtube_music';
  kind: 'track' | 'playlist' | 'album' | 'artist' | 'video' | 'other';
  title: string | null;
  thumbnail_url: string | null;
  created_at: string;
  profile?: { id: string; display_name: string; avatar_url: string | null; username: string };
};
