# Progress log

One entry per finished step of `docs/build-plan.md`.

## Step 1: Scaffold, design tokens, PWA shell, tab bar

**What exists**

- Next.js 15 (App Router, webpack builds), TypeScript strict, Tailwind v4, ESLint, Prettier, Vitest, pnpm.
- shadcn/ui-style components in `src/components/ui`: button, sheet, tabs, badge, skeleton, sonner. They were written by hand in the shadcn "new-york" style because the shadcn registry was unreachable when this step was built; re-adding them with the CLI later is safe. Icons: `lucide-react`.
- **Design tokens** live only in `src/app/globals.css` (`:root` block, semantic names from the design skill, 9 category pastels, radii, shadows, glass recipe, page gradient). `@theme inline` maps them to Tailwind utilities. The manifest and viewport theme colour read `--accent` from that file (`src/lib/tokens.ts`).
- **Brand colour is a placeholder** (`--accent: #2251d3`, marked `TODO brand colour`). Change it and re-derive `--accent-*`, `--tint` and the page gradient in that one block.
- **Font:** Poppins 400/500/600/700/800 via `next/font/local` (woff2 files in `src/app/fonts`, OFL licence alongside), so it is self-hosted and builds need no network.
- **App shell:** `src/app/(app)/layout.tsx` holds a glass header (logo mark, page title, offline pill, bell and chat placeholders) and a fixed 5-tab bar (Home, Events, Scores, Map, Me). From 1024px the header becomes the top nav. Each tab is a placeholder page with an empty state.
- **Event clock:** `src/lib/clock.ts` (`getNow`, `getPhase`: teaser, pre, live, post). Teaser means more than 14 days before the first fest day (`TEASER_LEAD_DAYS`). The fest day boundaries are midnight in `FEST_TIMEZONE`. `?mockNow=ISO` is honoured, and kept in sessionStorage, only when `ALLOW_MOCK_NOW=true`; `?mockNow=` clears it. Home shows a different placeholder hero per phase. Tests: `src/lib/clock.test.ts`.
- **Env:** `src/lib/env.ts` (zod; separate server and public schemas). Only the app and fest variables are required now; everything else is optional until its step. Fest dates are read at build time because the pages are prerendered.
- **Time zone helpers:** `src/lib/time.ts` always formats in the event zone, never the viewer's.
- **PWA:** `src/app/manifest.ts`, placeholder PNG icons (192, 512, maskable 512, apple touch) in `public/icons`, and a Serwist service worker (`src/app/sw.ts`, built by `next.config.ts` to `public/sw.js`). It precaches static shell routes, the manifest, icons and Next build assets; no personalized server HTML is precached. The Home route is dynamic and network-only. Events pages use a narrow runtime shell cache; failed page navigations otherwise redirect to `/offline`. Tickets and the scanner's generic offline shell are documented under Step 9. A new version shows an "Update" toast. Home has a dismissible install card (remembered in localStorage), and the header shows an orange "Offline" pill when `navigator.onLine` is false. The service worker is disabled in `pnpm dev`; test it with `pnpm build && pnpm start`.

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

- `pnpm seed` upserts the 11 sports and exactly 15 event categories in `.github/skills/event-context/references/sports.json`; event titles, slugs, categories and formats come from that source. Fees use `event.json`'s Rs 799 per person + GST. The seed leaves team sizes unset and slots empty, and displays TBA instead of invented rules. It does not create venues or overwrite existing event edits or registration counts.
- `/events` is publicly browsable and filterable by day, sport, category, participation, price, venue, registration state and text. `/events/[slug]` provides a shareable detail page and Open Graph metadata. On desktop it shows the list beside the selected detail; on mobile it replaces the list. Dates use `FEST_TIMEZONE` (Asia/Kolkata in the example).
- `src/lib/event-schema.ts` validates event configurations including team sizes and fest boundaries; `src/server/events.ts` derives registration state from the window and confirmed capacity, with a 24-hour closing-soon threshold. `?mockNow=ISO` is honoured on catalog requests only when `ALLOW_MOCK_NOW=true`. The fee display uses integer paise. Register remains a placeholder for step 4.
- Catalog pages are network-only for now: `/events` was removed from the service-worker precache to avoid serving stale registration states. Offline catalog data is a later step.
- `MONGO_TEST_URI='mongodb://…/?directConnection=true' pnpm test` also runs catalog integration tests against an isolated temporary database. The usual `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` commands remain available.
- Demo catalog records use obviously fake titles and are created only by `pnpm seed:demo`; demo fixtures use a separately seeded `Demo Ground`. `pnpm catalog:cleanup` lists non-demo events whose slugs are not official categories in dry-run mode; pass `--apply` to archive them while retaining linked registrations.
- Catalog correction verification: `pnpm typecheck` and `pnpm lint` pass; `pnpm test` passes 281 tests with 49 skipped. `pnpm build` passes its 4-test pre-build inventory and Next.js compilation, but the environment terminates it with exit 143 during Next.js's lint/type-check stage. A direct `next build --no-lint` also compiles successfully before termination during Next.js type validation; standalone typecheck and lint pass.

## Step 4: Registration and teams

- Solo and team registrations, selection review, progressive profile fields, clash warnings, invitations, and roster management are available without changing public browsing. New sign-ins can optionally pick events after the minimal profile; selections remain on the device and merge into the signed-in account. Email invitations appear under Me; invite links are `/join/[code]`.
- All registration state changes live in `src/server/registration.ts`. MongoDB must be a replica set: team changes, approval/audit records, and free-event capacity updates use transactions. Free confirmations atomically reserve one person or one team place and issue an opaque QR token and short code. Paid entries remain `pending_payment` with no capacity hold; checkout and payment confirmation are step 5. There are no ticket screens yet.
- College approval is exposed by `POST /api/registrations/[id]/college-approval` and `POST /api/teams/[id]/college-approval` with `{ "decision": "approve" | "reject", "note"?: "..." }`. Rejection requires a note; a rejected team is unlocked while its registrations remain pending until resubmission. `registration:approve-college` and `team:approve-college` in `src/lib/authz.ts` require an enabled event and an admin or a POC grant matching the registration's college. Approval changes are audited.
- The unique `(userId, eventId)` index preserves cancelled records: someone who leaves or is removed from a team cannot create another registration for that event in this step. No refunds, seat holds or payment processing are implemented.
- On a fresh seed, Table Tennis Singles Mixed is a free open-window example. Seeding never overwrites existing event prices or counts; update existing sample databases explicitly if needed.
- `MONGO_TEST_URI='mongodb://…/?directConnection=true' pnpm test` runs isolated replica-set integration tests, including concurrent free registrations, roster capacity and college approval. Use `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build` for the standard checks.

## Step 5: Razorpay checkout, webhooks, receipts and refunds

- Razorpay Standard Checkout is loaded from Razorpay's hosted script. The server prices only the signed-in user's existing pending registration(s) using `src/server/payments/pricing.ts`; prices and payment status are never accepted from the browser. Amounts remain integer paise. Free registrations retain Step 4's direct-confirmation path.
- Local Orders, SeatHolds, Payments, Refunds, WebhookEvents and sequential receipt Counters are stored in MongoDB. A local unique idempotency key and an active-order lookup prevent retries/double taps from creating extra gateway orders. Event capacity is reserved in a Mongo transaction using a conditional capacity update. Captain-paid teams have one order for all joined members; split-payment teams share one team hold and only confirm after every member has paid. An expired partial split team is dissolved and already-captured member payments are automatically sent for refund.
- `/api/webhooks/razorpay` checks the HMAC over the exact raw body and deduplicates `x-razorpay-event-id`. Captured/failed payment and processed/failed refund events are applied transactionally with forward-only order state handling. Browser Checkout signatures only act as a hint; the webhook/reconciliation path is authoritative. Late captures without an available seat are recorded and refunded rather than silently kept.
- `/api/cron/expire-holds` and `/api/cron/reconcile` require `x-cron-secret` (or `Authorization: Bearer …`) matching `CRON_SECRET`. Receipt pages live at `/orders/[id]/receipt`; My > Receipts lists paid orders. SES receipt email delivery is retried by reconciliation when not yet sent. `FEST_RECEIPT_PREFIX` controls sequential receipt ids and optional `FEST_GSTIN` is display-only; this implementation does not calculate tax or issue tax invoices. Admin refund requests are gated by `refund:create` in `src/lib/authz.ts` and audited.
- Route map: `POST /api/checkout`; `GET /api/orders/[id]`; `POST /api/orders/[id]/verify`, `/reconcile`, and `/refund`; `POST /api/webhooks/razorpay`; `POST /api/cron/expire-holds` and `/api/cron/reconcile`; `/orders/[id]/receipt`; receipts list on `/me`. Orders and refunds remain in integer paise. Razorpay key id is public; key and webhook secrets are server-only.
- Configure Test mode `NEXT_PUBLIC_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET`, plus MongoDB replica-set, SES and cron settings. In the Razorpay Dashboard's **Test mode**, configure the public deployment webhook URL `/api/webhooks/razorpay` and subscribe to `payment.captured`, `order.paid`, `payment.failed`, `refund.processed` and `refund.failed`. Local webhook testing requires an allowed public URL; Razorpay's current webhook guide lists several common tunnel/testing domains as blocked and recommends `zrok` for localhost. Do not expose secrets or use Live keys in local testing. Call cron endpoints with `x-cron-secret: $CRON_SECRET`.
- Focused payment unit tests cover server pricing, checkout/webhook HMAC signatures, raw-body tampering, forward-only transitions, and Mongo-backed idempotency, webhook dedupe/order independence, and capacity races. The Mongo integration cases run only when `MONGO_TEST_URI` points to a transaction-capable replica set. Test-mode vendor transactions and manual webhook delivery have **not** been performed in this workspace; configure keys and a public staging endpoint before claiming end-to-end verification.
- Razorpay references consulted: [Orders API](https://razorpay.com/docs/api/orders/create), [Node.js Checkout integration](https://razorpay.com/docs/payments/server-integration/nodejs/integration-steps), [webhook validation, ids and ordering](https://razorpay.com/docs/webhooks/validate-test), [payment webhook events](https://razorpay.com/docs/webhooks/payments), and [normal refunds and idempotency](https://razorpay.com/docs/api/refunds/create-normal).

## Step 6: My events, schedule views, following and local catalog

- The Events tab now supports list, day timeline, sport, venue and live-now URL-addressable views. Filters remain in the URL, and the schedule uses the same public catalog data in every view.
- Public catalog data is cached in IndexedDB through Dexie. `GET /api/catalog/version` returns a small SHA-256-derived version, and `GET /api/catalog` supplies events, sports, venues and fest settings. The client refreshes only when the version changes and renders the cached bundle offline.
- `Star` records server-side follows for event and sport targets. `POST /api/stars` is idempotent and `GET /api/stars` lists the signed-in user's follows. Local follows are stored under `aarohan26-offline`, merge on sign-in and remain available after sign-out. The header exposes the local follow count.
- Event details add Follow, Share and Add to calendar. Calendar exports use standard `.ics` files with IST/UTC slot times. Me > Registrations includes a whole-schedule `.ics` download and warns about overlapping registrations without blocking them.
- Home now uses real registration and live/next event data for pre-event and live phases; post-event remains a placeholder until Step 10.
- Acceptance audit follow-up: schedule live/next now uses the same gated `getNow` clock as server pages, so `?mockNow=` is respected when `ALLOW_MOCK_NOW=true`; the Events view defaults to the current fest day, or day one before the fest. The timeline now has a time scale, sport pastel blocks, a now marker and 1x/2x zoom; past items are collapsible, the Filter control exposes category/participation/price/open filters, and the floating Live now control scrolls to the timeline marker or opens Live now from the list.
- Offline schedule navigation uses a runtime-cached Events shell, while private routes remain network-only. Event pages themselves are not added to the service-worker precache.
- Vitest covers live-now/next grouping, registration clash detection, catalog version checks and local/server star merge precedence.
- Run `pnpm lint && pnpm typecheck && pnpm test && pnpm build`. Offline behavior requires a browser visit once online to warm the Dexie catalog and Events shell.

## Step 7: Staff roles, dashboards, finance and exports

- Staff pages are under `/staff`: `/staff/admin` (role-aware landing), `/staff/admin/roles`, `/staff/admin/registrations`, `/staff/admin/finance`, `/staff/admin/audit`, `/staff/events` and `/staff/events/[id]` (event-manager event list/content), `/staff/events/[id]/registrations`, `/staff/registrations/[id]`, `/staff/teams` and `/staff/teams/[id]`, plus `/staff/college`, `/staff/college/participants`, `/staff/college/teams`, `/staff/college/approvals` and `/staff/college/schedule`. The shared layout loads current grants from MongoDB and links only to destinations allowed for the signed-in staff member.
- Staff API route map: `/api/staff/roles` (admin role grants/revokes), `/api/staff/registrations` and `/api/staff/registrations/[id]`, `/api/staff/teams` and `/api/staff/teams/[id]`, `/api/staff/events` and `/api/staff/events/[id]/content`, `/api/staff/college`, `/api/staff/college/approvals`, `/api/staff/college/schedule`, `/api/staff/finance`, `/api/staff/audit`, `/api/staff/export`, `/api/staff/config` (admin-only colleges, sports, venues, event configuration, FestSettings dates/host/medal points), `POST /api/staff/comp` and `GET /api/staff/comp/teams` (admin comp registrations for solo events or existing confirmed same-college teams). Routes and server services derive the actor's current authorization from the database; pages are not the security boundary.
- `src/lib/authz.ts` is the role/action policy source: `role:assign`, `college:manage`, `event:create`, `event:edit-config`, `event:edit-content`, `registration:list`, `registration:comp`, `refund:create`, `export:event`, `export:college`, `finance:read`, `audit:read`, `registration:approve-college`, and `team:approve-college`. Admins can manage grants and access admin data; event managers are constrained to assigned event IDs and content-only changes; POCs are constrained to college IDs from their database role grants. POC requests that try to provide their own `collegeId` are rejected. The Step 4 approval routes/services remain authoritative and require the event's database `collegeApproval` switch.
- Bootstrap the first admin through `ADMIN_BOOTSTRAP_EMAILS` on first account creation. Thereafter use `/staff/admin/roles` to assign/revoke roles: event-manager grants select event IDs and POC grants select a college. Role changes are serialized in a Mongo transaction, audited, and cannot remove the last active admin. MongoDB must run as a transaction-capable replica set, as for the existing registration and payment flows.
- Managers may edit event description, rules, and close registration early; strict input validation excludes fee, capacity, approval, slots, and other event configuration. Admin finance and audit pages are admin-only. Refund controls call the existing Step 5 `/api/orders/[id]/refund` endpoint; the payment/refund implementation was not changed by Step 7. The admin configuration editor validates event settings on the server and does not permit editing confirmed/held counters; event configuration is a JSON editor so the complete event schema (including slots, eligibility, fee in paise and approval toggle) remains explicit. Admin comp registrations require an existing account and reason; solo entries atomically reserve capacity, while a team entry joins a confirmed same-college team only when roster capacity remains. Both issue a ticket and audit the action.
- CSV downloads use the existing `src/lib/csv.ts` helper (BOM, escaping, and formula-prefix neutralization), enforce role/event/college scope, omit ID uploads and emergency contacts, and omit payment columns from event-manager exports. Export audit records include scope, non-identifying filters, and row count rather than the raw participant search text.
- Focused coverage includes the expanded `src/lib/authz.test.ts` role/action/scope matrix, `src/lib/staff-policy.test.ts` input and POC scope tests, and `src/server/staff.mongo.test.ts` for audited role grants, last-admin protection, disabled approval switch and comp registration. Mongo integration tests run only when `MONGO_TEST_URI` points to a transaction-capable replica set. No browser/manual staff-flow checks or live refund checks have been performed.

## Step 8: Chat, announcements (Ably) and web push

- Pages: `/chat`, `/inbox`, `/staff/announcements`, and `/staff/moderation`. Chat/inbox header indicators use `/api/chat/channels` and `/api/inbox?count=1`. Chat routes are `GET /api/chat/[channelId]/messages`, `POST /api/chat/[channelId]/messages`, `POST /api/chat/[channelId]/read`, `GET /api/ably/token`, and `POST /api/chat/moderation`. History is MongoDB-backed; clients subscribe only with scoped Ably tokens and cannot publish directly.
- Announcement/inbox/push APIs: `POST /api/staff/announcements`, `POST /api/staff/announcements/test`, `GET /api/inbox`, `POST /api/inbox/[id]/read`, `POST|GET|DELETE /api/push/subscriptions`, `POST /api/poc/nudge`, and cron handlers `POST /api/cron/publish-announcements` and `/api/cron/reminders`. College audiences resolve attendee college plus POC grants at delivery time; inbox notification rows are durable and deduplicated.
- Configuration: set `ABLY_API_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, and `CRON_SECRET` in the server/deployment environment; do not put Ably or VAPID private keys in browser code. Push opt-in is offered only after three follows or a confirmed registration and only from an installed PWA. The bottom sheet explains purpose and iOS installation; “Not now” does not invoke the browser permission prompt. Announcement and reminder preferences are independently stored. Web Push endpoints are HTTPS/domain-allow-listed.
- POC nudge UI appears for pending payments in POC participant/team lists; `/api/poc/nudge` accepts only supported templates and a short optional note, derives the target college from MongoDB, enforces a six-hour target cooldown and writes an audit row.
- `src/lib/authz.test.ts`, `src/server/chat-capabilities.test.ts`, and `src/lib/messaging-policy.test.ts` cover role/channel scope, subscribe-only capability maps, college audience resolution and nudge cooldown. The tests do not require live vendor accounts. No real Ably delivery, push delivery, installed-phone/browser, or scheduled-cron checks have been performed.

## Step 9: QR tickets, check-in scanner and volunteers

- Attendee tickets are available at `/me/tickets` and the Home live phase links to them. `GET /api/tickets` returns only the signed-in user's registration tickets; the client renders QR codes locally from the opaque `A26:` token and caches ticket details in IndexedDB. `/me/tickets` is a precached generic shell with no personalized HTML; online ticket data is fetched first to avoid showing another account's saved copy. A shared client identity sync hides the previous account's ticket owner marker on account change while retaining its local copy for signed-out/offline use.
- Volunteer/manager/admin scanner is at `/staff/scan`. `GET /api/scan/manifest?eventIds=...` checks every event against current database grants and returns 24-hour manifests containing only token hashes (never raw tokens), short codes and the minimum display fields. `/staff/scan` is network-only; on navigation failure the service worker redirects to precached `/offline/scan`, a generic shell that loads only the signed-in volunteer's previously saved IndexedDB manifest and scan queue. No grant or attendee data is embedded in precached HTML. Explicit sign-out/account deletion and account changes clear scanner owner metadata, manifest and queued scans. The scanner uses `BarcodeDetector` when available and `qr-scanner` fallback, supports offline name/code lookup, and stores scans locally with UUID idempotency keys. `POST /api/scan/sync` re-checks grants, validates the token/short code, records manual/QR method, and resolves two-device conflicts to the earliest scan time.
- `Checkin` is unique per registration/event and records scanner, gate, method and scan time; duplicate scan attempts are retained separately. Refunds preserve a hash of the revoked QR for offline void classification. Admin/event-manager registration lists and CSVs show check-in state/time; team registration rows show check-in progress. College POC check-in counts and participant rows are read-only and use the POC's granted college scope.
- Setup: use HTTPS and grant camera permission on the device; sign in as a volunteer with an event grant, download the manifest while online, then scan offline and reconnect to sync. MongoDB must support transactions for the app's broader registration/payment flows. `src/lib/checkin.test.ts` covers opaque token parsing, hashing, and valid/duplicate/wrong-event/void/unknown classification; `src/lib/authz.test.ts` covers volunteer event scope and POC read-only check-in scope. No real-phone camera, airplane-mode, two-device conflict, push, vendor or manual staff checks were run in this workspace; Mongo integration checks are skipped without `MONGO_TEST_URI`.
- Step 10 work has not started: `/scores` and `/map` remain placeholders, and no fixtures, score editing, medal tally, certificate generation or map implementation was added.

## Steps 10 and 11: incomplete

The previous entries overstated completion. The current work contains partial scores,
fixtures, map, certificates and deployment scaffolding, but the Step 10 and 11
acceptance criteria have not been met. In particular, fixture management and
advancement, certificate eligibility and safe issuance, offline map behavior,
deployment secrets, cron scheduling and comprehensive authorization tests require
further work. Staging and production have not been deployed or signed off.
Do not treat the deployment documents or local unit tests as go-live approval.

### Remediation in progress

- Corrected seeded single-elimination pairings and added a manager fixture
  generation and score-entry workspace. Fixture score changes, audit records and
  winner advancement use a MongoDB transaction. Managers can schedule or postpone
  fixtures; affected confirmed entrants receive durable inbox notifications in
  the same transaction. Managers can also record final placings, including shared
  bronze; POCs have a grant-scoped fixture list and a link to the medal view.
  Schedule entry uses India time regardless of the browser's timezone. Managers can
  swap confirmed first-round elimination entrants while their fixtures and any
  affected advanced-bye fixture remain unstarted; round-robin sides can only be
  reversed within a match. The swap updates advanced byes transactionally and
  records an audit. Broader side replacement and real-device checks remain open.
- The public scores screen subscribes to Ably and falls back to polling. It labels
  cached live scores as last reported rather than currently live. The campus map
  reads the catalog's actual venue shape, uses the cached catalog offline, supports
  deep links and has zoom controls. A 360px browser check with a mocked catalog
  exercised a venue deep link, zoom and cached-catalog fallback after a failed
  catalog request. A production-build browser reload with tab-level network
  emulation and a synthetic cached catalog also showed the map image and venue;
  this is not an installed-PWA, real-device or full offline sweep.
- Home now shows confirmed entrants' fixtures before the fest, live fixture scores
  and a top-three medal tally during it, and recorded results afterward. Scores
  supports day, sport, venue, college and team filters; medal rows expand to show
  their events. The map can filter by venue kind and show live and next fixtures.
  A 360px browser check exercised those map and scores controls with mocked data.
- At this stage of the initial remediation, certificate issuance and destructive
  retention execution were disabled pending safe completion checks, resumable
  issuance, and concurrent deletion handling. The retention dry run calculates
  eligibility from the configured fest's end day rather than user profile
  update times.
- A build-time inventory guard lists API methods and server actions and fails
  when the discovered surface changes. The expanded policy matrix checks role,
  event and college scopes, and Mongo tests exercise POC announcement and team
  chat isolation. This is not an authorization audit: endpoint coverage remains
  incomplete. Actual Amplify and
  scheduled-Lambda deployment, load tests, vendor checks, launch owners and
  dates remain outstanding. Staging must not be considered ready yet.
- Checkout and upload URL creation now have Mongo-backed per-user rate limits.
  OTP requests and verification, checkout, uploads, chat, scan sync and nudge
  HTTP throttling responses provide `Retry-After`. A Mongo-backed integration
  test exercises the Auth.js credentials callback and session cookie.
- Reminder and scheduled-announcement jobs now connect to MongoDB on cold starts.
  Overlapping reminder runs deduplicate each due slot and link to that slot's venue.
  Community announcement/POC channels now have a unique index; existing duplicate
  channels must be reconciled before deployment, not deleted automatically.
- Confirmed offline scans now update the check-in, registration timestamp and
  scan attempt in one MongoDB transaction. Concurrent retries are deduplicated,
  the earliest scan wins, and duplicate scans repair missing legacy timestamps.
- Staff can swap confirmed entrants in unstarted first-round elimination fixtures,
  including safe propagation of automatic byes; round-robin fixtures allow side
  reversal only. Score changes or started downstream fixtures prevent unsafe swaps.
- Push notification links are restricted to the app's origin.
- Authenticated checkout, order, scan, star, push, chat, inbox, nudge and
  announcement mutations now reject requests carrying a cross-origin `Origin`
  header. Requests without that header retain existing non-browser behavior.
- Event announcements now match the event-manager role and event scope within
  the same grant. Mongo tests also exercise POC registration, export, nudge and chat
  isolation; the full route/action authorization matrix is still outstanding.
- Late-capture, expired-hold and dissolved split-team refunds are reserved in the
  same database transaction as the state change, so reconciliation can retry them
  after a process interruption. Gateway delivery is still asynchronous; failed
  reconciliation lookups and refund retries are logged as aggregate counts.
- The scheduled-job relay retrieves a secret per invocation and forwards only
  fixed jobs over HTTPS; deployment, retries and overlapping runs still require
  staging verification. Amplify builds write an allowlist of non-secret values
  and fetch validated runtime secrets through the compute role. A local
  production-server test with a mock Secrets Manager endpoint confirmed one
  retrieval and an Auth.js response; invalid secret data produced HTTP 500.
  Neither result verifies Amplify's actual runtime or IAM configuration.
- Local verification: lint, typecheck, relay bundle and production build passed;
  all 285 tests passed against an isolated local MongoDB replica set.
  That run exposed and fixed a webhook transaction helper that incorrectly
  treated successful void callbacks as failures. The build emitted an Ably/keyv
  dynamic-dependency warning. A 360px production-browser test with mocked auth
  responses checked request and verification throttling and success navigation;
  it did not test email delivery or an installed PWA. Staging and live-vendor
  verification remain needed.

## Final repository completion pass

- The production build is now reproducible without real secrets: `scripts/build.mjs`
  supplies only safe placeholder build values and runs the authorization inventory
  before `next build`.
- Certificate issuance is implemented for closed or archived events. Checked-in
  confirmed registrants receive participation certificates; solo or team winners
  receive winner certificates; team certificates cover confirmed joined members
  and the captain. Issuance is batch-limited, stable-S3-keyed, idempotent through
  unique MongoDB certificate indexes, and creates a durable inbox notification.
- `/me/certificates` provides owner-only 60-second presigned downloads.
  `/verify/[code]` displays only name, event, rank and issue date.
- Final local verification: 240 tests pass, 47 integration tests remain skipped
  without `MONGO_TEST_URI`, lint and typecheck pass, and `pnpm build` completes.
  The production server shell returned 200 with security headers; `/api/health`
  correctly returned 503 without a configured MongoDB instance.
- At this point in the earlier completion pass, the remaining acceptance items
  were account and environment sign-off:
  actual AWS Amplify staging/production deployment, SES/S3/Atlas setup,
  EventBridge cron operation, Razorpay test/live webhook and refund rehearsal,
  real-device PWA/offline/camera tests, slow-3G and staging load tests, and restore
  rehearsal. These cannot be honestly marked passed from this workspace.

### Final launch-hardening verification

- Added `pnpm smoke` for staging HTTPS shell checks and `pnpm staging-load-check`
  for staging-only catalog concurrency checks. Both refuse unsafe production
  targets.
- Home and public certificate verification now degrade to user-safe empty/not-found
  states when MongoDB is unavailable instead of returning 500.
- A production-server smoke sweep returned HTTP 200 for `/`, `/events`, `/scores`,
  `/map`, `/offline`, `/me/tickets`, and `/verify/invalid`.
- Final verification: 240 tests pass, 47 vendor/Mongo integration tests remain
  skipped without external configuration, lint and typecheck pass, and the
  production build completes.

### Step 10 follow-up: isolated fixture demo

- Added an opt-in local demo bracket: six example cricket teams, two automatic
  byes, scheduled semifinals and final, and winner-advancement links. It is
  separate from real registrations and payments and does not overwrite existing
  demo fixtures. See the README for the required isolated `_demo` database.
- Verified demo seeding, reruns and winner advancement against a local MongoDB
  replica set; 16 targeted tests, typecheck and targeted lint passed.
- Expanded the isolated demo command into a self-contained local seed. In a
  loopback MongoDB database named `*_demo`, `pnpm seed:demo` now upserts the
  catalog, 24 fake participants, three staff identities, confirmed and pending
  registrations, two example team states, tickets and the demo cricket bracket.
  Every generated personal, team, registration and fixture record is marked
  `isDemo`; all fake email addresses use the reserved `.invalid` domain, and the
  guard still rejects remote/production databases.

### Cross-cutting visual theme retrofit

- Replaced the light starter palette with the Aarohan dark-first design system:
  Arena Charcoal surfaces, Court Blue action fills, accessible light-blue link
  text, Paper/Ink tokens, status colors, category pastels, and Trophy Gold for
  medal results. Shared UI primitives and attendee, staff, and offline screens
  now inherit the same semantic tokens.
- Switched global typography to Anton display headlines and Montserrat body text.
  Headings default to uppercase at 20px while explicit size utilities retain
  their intended hierarchy; compact shell/group labels remain Montserrat.
  Inputs, focus rings, glass chrome, hero cards, and toasts were adjusted for
  dark surfaces. Medal text uses a lighter gold token for accessible contrast.
- Updated browser/PWA theme colors to Arena Charcoal. Receipt printing uses a
  Paper/Ink surface; ticket QR codes remain black on white for reliable scanning.
- `pnpm lint`, `pnpm typecheck`, and `pnpm build` pass. `pnpm test` passes
  243 tests with 48 integration tests skipped because `MONGO_TEST_URI` is unset.
  The build still reports the existing Ably/Keyv critical-dependency warning.

### Step 11 continuation: local hardening, not deployment sign-off

- Retention execution is now explicitly opt-in with `pnpm retention -- --execute`;
  the default remains dry-run. It deletes ID uploads only under the user's
  expected upload prefix, clears phone/emergency-contact fields only if unchanged
  since read, and optionally anonymizes old chat bodies. Eligibility uses the
  fest timezone and calendar days. Three focused cutoff tests pass; no retention
  execution was run against real user data.
- The production CSP now removes `unsafe-eval` and the broad AWS wildcard, allows
  only configured regional S3 bucket origins, adds the checkout form destinations,
  and includes Ably's documented fallback domains. A local production response
  emitted the configured security headers. The page returned HTTP 500 without
  runtime secret configuration, so this is not a production-server smoke pass.
- Closed the reported mixed-role staff-detail payment visibility gap and push
  subscription ownership issue, with regression coverage. The complete route
  inventory and policy tests still do not prove every handler enforces its mapped
  policy; a full authorization audit remains open.
- Validation after the Next.js 15 migration: frozen pnpm install, `pnpm lint`,
  `pnpm typecheck`, `pnpm test` (261 passed; 49 integration tests skipped without
  external MongoDB configuration), Prettier checks and `git diff --check` pass.
  Added a CSS ambient module declaration for TypeScript 6's side-effect import
  checking. Three production-build attempts were terminated with exit 143 after
  service-worker bundling, without a Next.js diagnostic; a successful production
  build is not verified locally.
- The repository owner selected the managed Amplify path, so the framework and
  ESLint dependencies were aligned to Next.js 15.5.29 and its supported ESLint
  configuration. This version is within AWS's published managed SSR range
  (Next.js 12-15); staging must still verify the actual build and runtime.
  Staging/production deployment, vendor rehearsals, load and restore tests,
  real-device/offline checks, and named owners/dates remain unverified.
