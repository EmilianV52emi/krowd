---
name: party-ui-minimalist
description: PYPA UI rules — themed colours across Late Set, Retro and Minimalist (light + dark), readable text over venue banners, Romanian microcopy and plurals, placeholders that fit small iPhones. Use when building or changing any screen, component, copy or i18n string.
---

# PYPA UI — clean, themed, Romanian-first

## 1. Themes: never hard-code colours
- Designs live in `src/constants/theme.ts`: `late-set` (default), `retro`, `minimalist`, each with light + dark palettes.
- Colours come from `useTheme()` (`theme.text`, `theme.backgroundElement`, `theme.border`, `theme.primary`, `theme.accent`…) or `themeColor="…"` on `ThemedText`. Fonts from `useThemeFonts()`; radii/spacing from `Radius` / `Spacing`.
- Styles that depend on the design go through `useDesignStyles(makeStyles)`.
- Only allowed literal colours: text-on-photo (`CREAM` + midnight pill in `src/components/feed-post.tsx`) and the `#0E1120` brand background in `public/`.
- Reuse `src/components/ui.tsx` (`Screen`, `Button`, `TextField`, `EmptyState`, `Badge`, `Row`, `Icon`) before writing a new primitive. Modals, sheets and date pickers must use `theme.background` / `backgroundElement`, never white.
- Check each change in all 3 designs × light/dark (Settings → design).

## 2. Text over venue banners
- Any text on a photo sits on the `SCRIM` gradient or a solid `rgba(14,17,32,0.84)` pill (see `FeedPost`). No text shadows/glow.
- Missing photo → the themed gradient poster, never a flat grey box. `expo-image` with `onError` fallback is required for remote images.

## 3. Romanian copy & plurals
- All strings in `src/lib/i18n.tsx` (`en` + `ro` dictionaries, same keys). No literal UI text in components (brand names like "Google Maps" excepted).
- Counts use `{n}`; add `#one` (and in Romanian `#other` for 20+ → "de") to `PLURALS` when the noun/verb changes: `1 vine` / `2 vin`; `1 loc liber` / `5 locuri libere` / `20 de locuri libere`; `1 grup` / `3 grupuri`; `1 persoană`.
- Tone: short, friendly, "tu" form, correct diacritics (ș ț ă â î, not ş ţ). Errors go through `errorMessage()` from `src/lib/errors.ts` — never show `e.message` raw.

## 4. Fit on a 375 pt iPhone
- Placeholders ≤ ~28 characters (e.g. `Locuri, petreceri, oameni`, `Nume sau @utilizator`); the label/heading carries the explanation.
- Single-line text in rows/cards gets `numberOfLines={1}`; buttons ≤ 2–3 words.
- Inputs ≥ 16 px font, tap targets ≥ 44 pt.

## 5. Empty states
Every list (Home, Discover, Friends, Profile, notifications) renders `EmptyState` with an icon, a one-line title and a real next action (create, invite, change filters) — never a blank screen or fake data.
