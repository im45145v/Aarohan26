---
name: event-pwa-mobile
description: PWA shell, offline behavior, mobile performance, accessibility and AWS Amplify deployment for the event app. Use whenever editing manifest, service worker, installability, offline cache, push notifications, tab bar layout, images, Core Web Vitals, accessibility, amplify.yml, infra or deployment.
---

# PWA, Mobile and Deploy

## PWA
- Valid manifest with icons (192, 512, maskable), theme color from tokens, `display: standalone`.
- Cache strategy: app shell cache-first; schedule/scores network-first with cached fallback; never cache authenticated responses.
- Offline: schedule and favorites readable offline with an "offline" banner; writes queue or show a clear failure.
- Notifications (optional): match reminders and live-score alerts, opt-in only.

## Performance and a11y
- Target LCP under 2.5s on mid-range phones over 4G. Use `next/image`, route-level code splitting, avoid large client bundles.
- Semantic HTML, labels, focus order, `aria-live` for live score changes (polite).
- Respect safe-area insets for the bottom tab bar.

## Deploy (Amplify)
- Build with pnpm as in `amplify.yml`. Env vars are set in Amplify console, mirrored as names only in `.env.example`.
- Run lint, typecheck and tests before merging.
