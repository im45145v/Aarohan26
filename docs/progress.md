# Progress log

One entry per finished step of `docs/build-plan.md`.

## Step 1: Scaffold, design tokens, PWA shell, tab bar

**What exists**

- Next.js 16 (App Router, webpack builds), TypeScript strict, Tailwind v4, ESLint, Prettier, Vitest, pnpm.
- shadcn/ui-style components in `src/components/ui`: button, sheet, tabs, badge, skeleton, sonner. They were written by hand in the shadcn "new-york" style because the shadcn registry was unreachable when this step was built; re-adding them with the CLI later is safe. Icons: `lucide-react`.
- **Design tokens** live only in `src/app/globals.css` (`:root` block, semantic names from the design skill, 9 category pastels, radii, shadows, glass recipe, page gradient). `@theme inline` maps them to Tailwind utilities. The manifest and viewport theme colour read `--accent` from that file (`src/lib/tokens.ts`).
- **Brand colour is a placeholder** (`--accent: #2251d3`, marked `TODO brand colour`). Change it and re-derive `--accent-*`, `--tint` and the page gradient in that one block.
- **Font:** Poppins 400/500/600/700/800 via `next/font/local` (woff2 files in `src/app/fonts`, OFL licence alongside), so it is self-hosted and builds need no network.
- **App shell:** `src/app/(app)/layout.tsx` holds a glass header (logo mark, page title, offline pill, bell and chat placeholders) and a fixed 5-tab bar (Home, Events, Scores, Map, Me). From 1024px the header becomes the top nav. Each tab is a placeholder page with an empty state.
- **Event clock:** `src/lib/clock.ts` (`getNow`, `getPhase`: teaser, pre, live, post). Teaser means more than 14 days before the first fest day (`TEASER_LEAD_DAYS`). The fest day boundaries are midnight in `FEST_TIMEZONE`. `?mockNow=ISO` is honoured, and kept in sessionStorage, only when `ALLOW_MOCK_NOW=true`; `?mockNow=` clears it. Home shows a different placeholder hero per phase. Tests: `src/lib/clock.test.ts`.
- **Env:** `src/lib/env.ts` (zod; separate server and public schemas). Only the app and fest variables are required now; everything else is optional until its step. Fest dates are read at build time because the pages are prerendered.
- **Time zone helpers:** `src/lib/time.ts` always formats in the event zone, never the viewer's.
- **PWA:** `src/app/manifest.ts`, placeholder PNG icons (192, 512, maskable 512, apple touch) in `public/icons`, and a Serwist service worker (`src/app/sw.ts`, built by `next.config.ts` to `public/sw.js`). It precaches only the five tab routes, `/offline`, the manifest, icons and Next build assets; there is no runtime caching. Failed page navigations redirect to `/offline`. A new version shows an "Update" toast. Home has a dismissible install card (remembered in localStorage), and the header shows an orange "Offline" pill when `navigator.onLine` is false. The service worker is disabled in `pnpm dev`; test it with `pnpm build && pnpm start`.

**How to run**

```bash
pnpm install
cp .env.example .env.local   # app and fest variables are required
pnpm dev                     # http://localhost:3000
pnpm build && pnpm start     # production build, service worker active
pnpm lint && pnpm typecheck && pnpm test
```

Try the phases: `/?mockNow=2026-10-01T00:00:00Z` (teaser), `2026-11-25T00:00:00Z` (pre), `2026-12-02T04:30:00Z` (live), `2026-12-10T00:00:00Z` (post).

**Notes and hooks for later steps**

- No database, auth or API routes yet. Bell and chat buttons are placeholders (step 8).
- TypeScript is pinned to 6.0 because typescript-eslint does not support 7.x yet.
- Switching tabs keeps the header and tab bar mounted (they live in the shared layout); each tab page itself is a separate route.
