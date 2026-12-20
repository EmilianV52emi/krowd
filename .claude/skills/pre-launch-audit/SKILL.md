---
name: pre-launch-audit
description: Pre-deploy gate for PYPA's web/PWA build. Use before every Netlify/Vercel deploy or when asked "is it ready to ship?" — runs typecheck, lint, DB tests, env checks, SPA fallback check and the web export, and reports pass/fail per step.
---

# Pre-launch audit (web / PWA)

Run from the repo root (`npm` project — `package-lock.json`). Stop at the first failure, fix it, re-run that step. Report a table: step · pass/fail · note.

## 1. Types & lint
```bash
npx tsc --noEmit
npx expo lint
npx expo-doctor
```

## 2. Database
```bash
npm run test:db          # must end with: ALL CHECKS PASSED
```
Every file in `supabase/migrations/` must be listed in `supabase/tests/schema.test.mjs` (except `*_cron.sql`). Confirm new migrations were pushed: `npx supabase migration list` (Local = Remote).

## 3. Env vars
- `src/lib/supabase.ts` reads exactly `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
- Both present and non-empty in `.env.local` (check length, **never print values**):
  `grep -E '^EXPO_PUBLIC_SUPABASE_(URL|PUBLISHABLE_KEY)=.+' .env.local | cut -d= -f1`
- Key starts with `sb_publishable_` (or is a JWT anon key) — never `sb_secret_` / service_role.
- For Git deploys, the same two vars are set in Netlify/Vercel env settings (they are inlined at build time).

## 4. SPA routing fallback
- `app.json` → `expo.web.output` is `"single"`.
- Cloudflare: `wrangler.jsonc` → `assets.directory: "./dist"`, `not_found_handling: "single-page-application"`. There is NO `public/_redirects` (Cloudflare rejects `/* /index.html 200` as an infinite loop). Validate with `npx wrangler deploy --dry-run`.
- `netlify.toml` has the `/*` → `/index.html` 200 redirect; `vercel.json` has the `/(.*)` → `/index.html` rewrite and `outputDirectory: "dist"`.

## 5. Web export
```bash
rm -rf dist && npm run build:web   # env check + expo export -p web --clear
```
Then verify:
- `dist/index.html` contains `manifest.json` and `apple-mobile-web-app-capable`.
- `dist/` has `manifest.json`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `favicon.png`, `_headers`, `_expo/static/js/web/entry-*.js`.
- `grep -rlE "service_role|SERVICE_ROLE" dist` → empty.
- Bundle contains the project ref from `EXPO_PUBLIC_SUPABASE_URL` (proves env was inlined).
- (The "Error while reading cache, falling back to a full crawl" Metro warning is harmless.)

## 6. Smoke test (optional, local)
`npx serve -s dist` → open `/`, `/discover`, a deep link like `/event/test` (must load the app, not 404), sign in, open Discover.

## Report
List failures first with `file:line` and the fix applied; end with the exact deploy command (Netlify drop of `dist/`, or Git push with env vars set) and remind to add the site URL in Supabase → Authentication → URL Configuration.
