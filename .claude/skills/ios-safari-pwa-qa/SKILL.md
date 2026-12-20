---
name: ios-safari-pwa-qa
description: QA checklist for PYPA as a PWA on iPhone Safari ("Add to Home Screen"). Use when adding or changing screens, inputs, modals, layout or native modules, or before a web deploy, to catch iOS-only breakage (notch, auto-zoom, 100vh, native APIs that crash on web).
---

# iOS Safari PWA QA

PYPA ships to iPhone testers as a web build (`app.json` → `web.output: "single"`), installed from Safari. Check every item that touches the change; report each issue as `file:line` with the fix.

## 1. Safe areas (notch / home indicator)
- `public/index.html` must keep `viewport-fit=cover` and `apple-mobile-web-app-status-bar-style=black-translucent`: content draws under the status bar.
- Every screen must sit in `Screen` (`src/components/ui.tsx`) or use `SafeAreaView` / `useSafeAreaInsets` from `react-native-safe-area-context`. Flag absolute-positioned headers, FABs, sheets (`discover-filters.tsx`, `share-sheet.tsx`, `notifications-drawer.tsx`) that ignore the top or bottom inset.
- Bottom sheets and tab bars: padding ≥ `insets.bottom`.

## 2. Height & keyboard
- `public/index.html`: `#root` is `position: fixed` with `--app-top` / `--app-height` set by an inline script — keyboard open → `visualViewport` area; standalone drawn under the status bar (probe of `env(safe-area-inset-top)` > 0) → full `screen` height (WebKit bug 313800); otherwise (Safari tab, or an icon installed with an opaque status bar, WebKit 336512) → `innerHeight`. Footers live in `Screen`'s `footer` (outside the ScrollView, `paddingBottom: 12 + insets.bottom`), never `position: fixed`. **Never** put `position: fixed` on `html`/`body` (WebKit bug 237961: gap at the bottom in standalone — the tab bar floated) and don't use `bottom: 0` to size the app. Test both in a Safari tab AND from the Home Screen icon.
- Never `height: '100vh'` / `window.innerHeight` in components; use `flex: 1`. Scrolling happens inside `ScrollView`/`FlatList`.
- No `KeyboardAvoidingView` on web (`enabled={Platform.OS !== 'web'}`) — it would shrink the screen a second time.

## 3. Inputs — no auto-zoom
- iOS zooms into any focused field under 16px. Every `TextInput`, `TextField` (`ui.tsx`) and raw `<input>` (`date-time-field.web.tsx`) needs `fontSize >= 16`. Grep: `fontSize: 1[0-5]` near inputs.
- `maximum-scale=1` stays in the viewport meta.
- `TextField` defaults to `autoComplete="off"` (no contacts/password AutoFill bar on search, titles, messages). Fields that ARE personal data pass a real value: `email`, `name`, `current-password`, `new-password`, `one-time-code`.

## 4. Manifest & install
- `public/manifest.json`: `display: "standalone"`, `start_url: "/"`, `theme_color`/`background_color` `#0E1120`, icons `/icon-192.png`, `/icon-512.png` + `/icon-maskable-512.png` (generated from `assets/brand/krowd-logo-source.webp` on `#0b0d14`).
- `public/apple-touch-icon.png` (180 px, opaque) is linked from `public/index.html`.
- After `npx expo export -p web`, `dist/` must contain `manifest.json`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `favicon.png`, `_headers`.

## 5. Native-only APIs need a web path
A module that crashes or is missing on web must have a `*.web.ts(x)` sibling or a `Platform.OS === 'web'` guard. Existing pairs — keep them in sync when the native file's exports change:

| Native | Web |
|---|---|
| `src/components/event-map.tsx` (react-native-maps) | `event-map.web.tsx` (Google / Apple Maps buttons) |
| `src/components/date-time-field.tsx` (datetimepicker) | `date-time-field.web.tsx` (`<input type="datetime-local">`) |
| `src/lib/push.ts` (expo-notifications) | `push.web.ts` (no-op; in-app bell still works) |
| `src/lib/local-storage.ts` (expo-sqlite) | `local-storage.web.ts` |

Grep new imports of `react-native-maps`, `expo-notifications`, `expo-haptics`, `@react-native-community/datetimepicker`, `expo-glass-effect`, `@expo/ui`, `expo-sqlite` outside these files and flag them.

## 6. Known iOS PWA limits (don't "fix", just don't regress)
No web push, no offline (no service worker on purpose), separate login from Safari, storage may be evicted after weeks unused, camera = iOS file picker.
