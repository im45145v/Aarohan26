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

## Step 2: Accounts, profiles and roles

- MongoDB connection pooling is cached across hot reloads and serverless invocations. College, FestSettings, User, OtpCode, AuditLog and rate-limit models are in `src/models`. Run `pnpm seed` to upsert the five colleges and create the singleton. The initial host is IIM Ranchi as a placeholder; change `FestSettings.hostCollegeId` when confirmed. Transactions for bootstrap and role grants require a replica set (as in Atlas).
- Sign in with email and a six-digit OTP. The code is HMAC-hashed using `AUTH_SECRET`, expires after `OTP_TTL_MINUTES`, is consumed atomically, and locks after five failed attempts until expiry. Resending is limited to once every 30 seconds; Mongo-backed per-email and per-IP limits apply. Requests do not query whether an account exists. `ADMIN_BOOTSTRAP_EMAILS` grants an admin role only when the account is first created, with its audit record in the same transaction.
- Auth.js v5 Credentials with JWT sessions was chosen because it supports an application-owned code verification function and custom sign-in page; no password or email-provider token is needed. The session exposes only the user ID. `src/lib/authz.ts` reloads the account and grants per request and defines `profile:edit-own`, `user:read`, and `role:assign`; POC college IDs come from database grants, never request scope. Grant roles with `pnpm exec tsx scripts/grant-role.ts EMAIL college_poc --college iim-ranchi` (other roles omit `--college`). This operational CLI has database write access and writes an audit record. Event-manager event scopes will be managed in step 7.
- Profile completion needs name, college and acceptance of terms and privacy. Other fields and marketing consent are optional. ID uploads are private presigned S3 PUTs limited to JPEG, PNG or PDF and 5 MiB: size, content type and SHA-256 checksum are signed, then the server checks object metadata and file signature before attaching it. Viewing is owner/admin only. Configure S3 CORS for the app origin, PUT and `Content-Type`, and grant the server `s3:PutObject`, `s3:GetObject` and `s3:DeleteObject`. Configure a lifecycle policy for abandoned uploads; an interrupted upload may leave an unattached private object.
- Delete account signs out, marks `deletedAt`, removes profile details, roles and consent, and deletes the attached ID object before removing its key. Name and email remain for potential financial records; deleted accounts cannot sign in again. Local browser data is not cleared. `/me` is no longer precached because it contains private data.
- For local setup, copy `.env.example` to `.env.local`, configure `MONGODB_URI`, `MONGODB_DB` and a random `AUTH_SECRET` of at least 32 characters, plus `APP_AWS_REGION` and `SES_FROM_EMAIL`. Use SES credentials or the AWS default credential chain. New SES accounts are sandboxed: sender and recipients must be verified until production access is granted. OTPs are **never printed to the console**. For local delivery without SES, set `DEV_SES_ENDPOINT` to a loopback-only SES-compatible test server and use test credentials; it is forbidden in production. Do not expose a test mailbox to others.
- Configure the trusted deployment proxy to overwrite `X-Forwarded-For`; the rightmost forwarded address is used for rate limiting, with a shared `unknown` bucket when absent. Never expose the application directly while trusting a client-supplied forwarding header.
- `pnpm test` covers authz, OTP, profile validation and ID restrictions; `MONGO_TEST_URI='mongodb://…/?directConnection=true' pnpm test` additionally runs the isolated Mongo integration cases using the `aarohan_otp_integration_test` database. `pnpm lint`, `pnpm typecheck` and `pnpm build` are the other checks.
- SES and S3 were exercised with local compatible test services, not live AWS. Official Auth.js Credentials and SES SDK search results were consulted, but direct vendor documentation access failed in this environment; verify the current AWS/Auth.js documentation and deployment settings before production.

## Step 3: Public events catalog

- `pnpm seed` adds 10 placeholder sports, 5 venues and 16 example events. The catalog upserts only missing records: subsequent seeds do not reset event edits or registration counts. The example slots use the first three configured fest days; update the dates and sample rules before publication.
- `/events` is publicly browsable and filterable by day, sport, category, participation, price, venue, registration state and text. `/events/[slug]` provides a shareable detail page and Open Graph metadata. On desktop it shows the list beside the selected detail; on mobile it replaces the list. Dates use `FEST_TIMEZONE` (Asia/Kolkata in the example).
- `src/lib/event-schema.ts` validates event configurations including team sizes and fest boundaries; `src/server/events.ts` derives registration state from the window and confirmed capacity, with a 24-hour closing-soon threshold. `?mockNow=ISO` is honoured on catalog requests only when `ALLOW_MOCK_NOW=true`. The fee display uses integer paise. Register remains a placeholder for step 4.
- Catalog pages are network-only for now: `/events` was removed from the service-worker precache to avoid serving stale registration states. Offline catalog data is a later step.
- `MONGO_TEST_URI='mongodb://…/?directConnection=true' pnpm test` also runs catalog integration tests against an isolated temporary database. The usual `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` commands remain available.

## Step 4: Registration and teams

- Solo and team registrations, selection review, progressive profile fields, clash warnings, invitations, and roster management are available without changing public browsing. New sign-ins can optionally pick events after the minimal profile; selections remain on the device and merge into the signed-in account. Email invitations appear under Me; invite links are `/join/[code]`.
- All registration state changes live in `src/server/registration.ts`. MongoDB must be a replica set: team changes, approval/audit records, and free-event capacity updates use transactions. Free confirmations atomically reserve one person or one team place and issue an opaque QR token and short code. Paid entries remain `pending_payment` with no capacity hold; checkout and payment confirmation are step 5. There are no ticket screens yet.
- College approval is exposed by `POST /api/registrations/[id]/college-approval` and `POST /api/teams/[id]/college-approval` with `{ "decision": "approve" | "reject", "note"?: "..." }`. Rejection requires a note; a rejected team is unlocked while its registrations remain pending until resubmission. `registration:approve-college` and `team:approve-college` in `src/lib/authz.ts` require an enabled event and an admin or a POC grant matching the registration's college. Approval changes are audited.
- The unique `(userId, eventId)` index preserves cancelled records: someone who leaves or is removed from a team cannot create another registration for that event in this step. No refunds, seat holds or payment processing are implemented.
- On a fresh seed, Table Tennis Singles Mixed is a free open-window example. Seeding never overwrites existing event prices or counts; update existing sample databases explicitly if needed.
- `MONGO_TEST_URI='mongodb://…/?directConnection=true' pnpm test` runs isolated replica-set integration tests, including concurrent free registrations, roster capacity and college approval. Use `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build` for the standard checks.

## Step 6: My events, schedule views, following and local catalog

- The Events tab now supports list, day timeline, sport, venue and live-now URL-addressable views. Filters remain in the URL, and the schedule uses the same public catalog data in every view.
- Public catalog data is cached in IndexedDB through Dexie. `GET /api/catalog/version` returns a small SHA-256-derived version, and `GET /api/catalog` supplies events, sports, venues and fest settings. The client refreshes only when the version changes and renders the cached bundle offline.
- `Star` records server-side follows for event and sport targets. `POST /api/stars` is idempotent and `GET /api/stars` lists the signed-in user's follows. Local follows are stored under `aarohan26-offline`, merge on sign-in and remain available after sign-out. The header exposes the local follow count.
- Event details add Follow, Share and Add to calendar. Calendar exports use standard `.ics` files with IST/UTC slot times. Me > Registrations includes a whole-schedule `.ics` download and warns about overlapping registrations without blocking them.
- Home now uses real registration and live/next event data for pre-event and live phases; post-event remains a placeholder until Step 10.
- Offline schedule navigation uses a runtime-cached Events shell, while private routes remain network-only. Event pages themselves are not added to the service-worker precache.
- Vitest covers live-now/next grouping, registration clash detection, catalog version checks and local/server star merge precedence.
- Run `pnpm lint && pnpm typecheck && pnpm test && pnpm build`. Offline behavior requires a browser visit once online to warm the Dexie catalog and Events shell.
