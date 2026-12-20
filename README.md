# Krowd

A 100% user-to-user social app for **private parties** and **going out**. There are no admin, promoter or business roles: every user can host a party, post where they're heading, and invite friends. Every permission comes from a relationship (author, host, guest, friend, nearby) and is enforced in Postgres Row Level Security.

**Stack:** Expo SDK 57 · Expo Router · TypeScript · TanStack Query · Supabase (Postgres + PostGIS, Auth, Realtime, Storage, Edge Functions, pg_cron).

**Design — "Late Set":** calm nightlife, retro-contemporary. Midnight `#0E1120`, cream `#F1E9DA`, one amber accent `#E9A23B` (plus rose and sage for statuses); paper `#F4EEE3` in light mode. Instrument Serif for titles, Hanken Grotesk for the UI, DM Mono for dates and labels; parties are drawn as ticket stubs. Tokens live in `src/constants/theme.ts`.

**Languages:** Romanian and English (`src/lib/i18n.tsx`). The phone's language is used unless the user picks one in Profile or on the sign-in screen.

## Features

| Module | What's in it |
| --- | --- |
| **Profiles & friends** | Email-code sign-in, onboarding with avatar upload, friend requests (accept, decline, cancel), unfriend, block/unblock, report, user search |
| **Party planner** | Create/edit/delete events with a theme, date, place (Google Places search) and map preview, plus a **Navigate** button that opens Google Maps. Invite friends or share an invite link (`pypa://join/<code>`); hosts can let guests invite too. A party can be **private** (invite only) or **public** (listed on Discover, optional guest limit, exact address shown only after joining) |
| **RSVP + music vibe** | Going / Maybe / Can't go with +1s and a 30-second music form (3 ranked genres, a veto, energy, era, a song request). The server blends the answers into a genre mix, an energy level and a suggested arc for the night. Each guest's answers stay private |
| **Potluck** | Host adds items with quantities. Guests claim with +/- and the server prevents over-claiming. Live updates via Realtime; declining an RSVP releases your claims |
| **Discover / going out** | Public parties and people going out nearby, friends or not — so someone with no friends on the app can still find a night out. Post "I'm going to X", or just "I want to go out, who's in?" without a venue (shown as a ~1 km area). Visibility *public*, *all friends* or *specific friends*; map and list views with a radius filter, "I'm coming too", automatic expiry the morning after |
| **Notifications** | In-app activity inbox plus Expo push for friend requests, invites, RSVPs, potluck claims, outing joins, and a reminder 2 hours before an event |

## Project layout

```
src/
  app/                    routes (expo-router)
    _layout.tsx           providers + auth guards (Stack.Protected)
    sign-in.tsx, onboarding.tsx
    (tabs)/               Home (invites + my plans) · Discover · + · Profile (friends + settings)
    create                one sheet for "a party" or "going out"
    event/[id]/           party page with potluck + music vibe inline; edit, rsvp, invite sheets
    outing/[id], user/[id], notifications, profile-edit, join/[code]
  features/               React Query hooks per domain (events, potluck, outings, friends, …)
  lib/i18n.tsx            RO/EN dictionaries + useT()
  components/             UI kit + feature components (place picker, maps, music form, …)
  lib/                    supabase client, types, push, location, maps, formatting
  providers/auth-provider.tsx
supabase/
  migrations/             schema, RLS, RPCs, vibe algorithm, triggers, cron jobs, Discover (public parties)
  functions/places        Google Places proxy (keeps the API key server-side)
  functions/send-push     notifications → Expo push (called by a DB webhook)
  tests/schema.test.mjs   checks of the schema, RLS rules, RPCs and vibe/potluck logic, run in PGlite
```

## Setup

### 1. Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. Link it and push the schema:
   ```bash
   npx supabase login
   npx supabase link --project-ref <your-ref>
   npx supabase db push
   ```
   The second migration enables `pg_cron`. If it fails, enable **pg_cron** under Database → Extensions and push again.
3. **Auth → Email templates**: the app signs in with a 6-digit code. Paste `supabase/templates/magic_link.html` into both the *Magic Link* and *Confirm signup* templates (they use `{{ .Token }}`).
4. Deploy the Edge Functions and set their secrets:
   ```bash
   npx supabase secrets set GOOGLE_PLACES_KEY=<places-api-key> WEBHOOK_SECRET=<random-string>
   npx supabase functions deploy places
   npx supabase functions deploy send-push
   ```
5. **Database → Webhooks → Create**: table `notifications`, event `INSERT`, type *Supabase Edge Functions* → `send-push`. Add the HTTP header `x-webhook-secret: <same random string>`.

### 2. Google APIs

In Google Cloud, enable **Places API (New)** for the server key used by the `places` function. For Android map tiles, also enable **Maps SDK for Android** and restrict that key to your package name. iOS uses Apple Maps and needs no key.

### 3. App

```bash
cp .env.example .env.local     # fill in Supabase URL + publishable key, GOOGLE_MAPS_ANDROID_KEY
npx eas-cli@latest init        # creates the EAS project (needed for push tokens)
```

Before your first build, change `ios.bundleIdentifier` and `android.package` in `app.json` (they're placeholders).

Maps, push notifications and the date picker are native modules, so run the app in a **development build**, not Expo Go:

```bash
npx eas-cli@latest build --profile development --platform android   # or ios
npx expo start
```

## Checks

```bash
npm run typecheck    # tsc
npx expo lint
npm run test:db      # runs the real migration in PGlite (Postgres + PostGIS) and checks RLS, RPCs, vibe & potluck logic
```

## How the music vibe works

Implemented in `compute_event_vibe()` in the migration and cached on `events.vibe_cache` by triggers.

- **Guest weight:** `w = (going ? 1 : 0.5) × (1 + 0.5 × plus_ones) × (host ? 1.5 : 1)`
- **Genre score:** each guest's ranked picks earn `w × [1.0, 0.7, 0.5]`. A veto subtracts `1.5 × w`. The score is normalized by total weight, and the top 5 positive genres are shown as percentages.
- **Energy:** weighted *median*, so one outlier can't swing it. **Era:** weighted mean.
- The vibe is only shown once at least 3 guests have answered.

## Next steps (post-MVP)

- Spotify playlist export
- Per-event chat (Supabase Realtime)
- Event photo wall
- Contact-book friend discovery
- A web RSVP page for people without the app
- Universal links (`https://`) for invites
- Sentry crash reporting
- Generated DB types (`npx supabase gen types typescript --linked`)
