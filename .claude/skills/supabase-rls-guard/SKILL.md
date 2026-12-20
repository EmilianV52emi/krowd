---
name: supabase-rls-guard
description: Security and free-tier guard for PYPA's Supabase backend. Use when writing or reviewing anything in supabase/migrations, supabase/functions, src/features or src/lib/supabase.ts — new tables, policies, RPCs, Storage buckets, uploads or queries.
---

# Supabase RLS guard

Migrations live in `supabase/migrations/` (timestamped, never edit an applied one — add a new file). The PGlite suite `supabase/tests/schema.test.mjs` runs them all; new migrations must be added to its `migrations` array.

## 1. Every table has RLS
For each `create table public.X` in a new migration, require in the same file:
- `alter table public.X enable row level security;`
- explicit policies `to authenticated` (never `to anon`/`public`) for each operation the app does; omitted operations stay denied.
- Writes scoped to the owner: `with check (<owner_col> = auth.uid())` — e.g. `host_id` (events), `author_id` (outings), `user_id` (guests, contributions, memories), `id` (profiles).
- Tables written only by functions/triggers (`notifications`, `user_devices`, `venues`) get **no** insert/update policy.

## 2. Functions
- `security definer` functions must `set search_path = public` (or `''`) and check `auth.uid()` themselves.
- Trigger/internal helpers: `revoke execute ... from public, anon, authenticated;`.
- Raise user-facing errors in plain English; map new ones in `src/lib/errors.ts` (`SERVER` list) to an i18n key.

## 3. No secrets in the client
- Client env is only `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (read in `src/lib/supabase.ts`).
- `SUPABASE_SERVICE_ROLE_KEY`, `GOOGLE_PLACES_KEY`, `WEBHOOK_SECRET` exist only in `supabase/functions/*` via `Deno.env.get` / `npx supabase secrets set`.
- Check: `grep -rnE "service_role|SERVICE_ROLE|sb_secret_" src app.config.ts .env.example` → must be empty. (In `dist/`, the only hit allowed is supabase-js's own `sb_secret_` prefix check.)

## 4. Storage
- Buckets `avatars`, `covers`, `memories`: public read, writes only to `<auth.uid()>/…` (`storage.foldername(name))[1] = auth.uid()::text`), `file_size_limit = 2097152`, `allowed_mime_types = {image/jpeg,image/png,image/webp}`.
- `venues` bucket: public read, no client write policy (dashboard/service role only).
- Uploads go through `uploadPhoto` in `src/lib/photos.ts` (crop → ≤1080 px → JPEG 0.78 → 2 MB check → retry). Don't add another upload path.

## 5. Lean queries (free tier)
- `select` named columns, never `select('*')` on lists; paginate/limit feeds.
- Prefer one RPC/view (`discover_events`, `outing_cards`, `feed_outings`) over N+1 client queries.
- React Query: set `staleTime` on data that rarely changes (e.g. `usePhotoCredit` uses `Infinity`); avoid `refetchInterval` polling — use the existing realtime publication instead.
- New realtime tables need a reason: each adds connections/messages to the quota.

## Verify
`npm run test:db` must print `ALL CHECKS PASSED`; add a check proving a stranger is denied for every new table/RPC.
