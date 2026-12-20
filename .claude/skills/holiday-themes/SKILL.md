---
name: holiday-themes
description: Implement reversible seasonal/holiday themes in Expo Web/RN with strict contrast, subtle background motifs, and snowy UI accents.
---

# Holiday Themes Rules
1. Never hardcode holiday colors inside screens; keep everything behind a seasonal config flag (`ENABLE_CHRISTMAS_THEMES` / expiration date after New Year).
2. Background illustrations (trees, gifts, branches) must use low opacity (`0.04`–`0.09`), `pointerEvents="none"`, and a scrim/overlay so text and cards always pass contrast.
3. Snow caps on buttons/tabs must be lightweight SVG/CSS overlays (`pointerEvents="none"`) that never alter hit targets or break `env(safe-area-inset-bottom)`.
4. Respect `prefers-reduced-motion` and keep `expo-font` / web builds clean without extra heavy PNGs.
