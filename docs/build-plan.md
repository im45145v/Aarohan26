# Aarohan26 build plan (GitHub Copilot, step by step)

Aarohan26 is the web app for a sports fest between the eastern IIMs (seeded: IIM Ranchi, IIM Calcutta, IIM Bodh Gaya, IIM Sambalpur, IIM Shillong; the list is configurable). Participants browse events, register (solo or team), pay per event, follow fixtures and live scores, chat, and check in with a QR code. Organisers get role-scoped dashboards.

This plan has **11 steps**. Each step is one self-contained prompt for GitHub Copilot, followed by a test checklist and a "done when" line. The product and design rules live in the three skills; every prompt points at the ones it needs:

- `skills/event-app-ux-philosophy/SKILL.md`: what screens exist, offline-first, phase-based Home.
- `skills/event-app-design-style/SKILL.md`: colours, type, components, motion.
- `skills/event-design-system/SKILL.md`: Aarohan-specific brand colors, typography, and dark-first UI rules. It takes precedence over the portable visual guide wherever they conflict.
- `skills/event-registration-and-payments/SKILL.md`: accounts, registration, teams, checkout, webhooks, QR check-in, organiser tools, privacy.

The original Step 1 entry records the light starter theme. The cross-cutting theme retrofit in `docs/progress.md` supersedes that visual baseline: use Arena Charcoal with Anton/Montserrat for current and future UI work.

## How to use this plan with Copilot

1. Use **Copilot agent mode** (VS Code or your IDE) or the Copilot coding agent from a GitHub issue. Copilot reads `.github/copilot-instructions.md` automatically, and `AGENTS.md` in agent modes that support it. The prompts below also name every file to read, so they work either way. In VS Code you can add `#file:skills/.../SKILL.md` to a prompt to attach a file.
2. **One step per chat session and per branch.** Start a new session, `git switch -c step-NN-short-name`, paste the prompt, and let it run.
3. **Review the diff** before accepting. If Copilot drifts into later steps, stop it and say: "Revert anything outside this step's scope."
4. Run the step's **"Test before moving on"** checklist yourself (phone-sized browser, then a real phone for steps 1, 6, 9).
5. Run `pnpm typecheck && pnpm lint && pnpm test`. Commit, open a PR, merge to `main`, then start the next step in a fresh session.
6. Every step ends by appending a short entry to `docs/progress.md`. That file is how the next session learns what exists without re-reading all the code.

Rules that apply to every step (they are repeated in each prompt in short form):

- Do not implement anything from a later step. Leave a `// TODO(step N)` comment if a hook is needed.
- Money is integer paise. Times are stored in UTC and shown in the fest time zone (`Asia/Kolkata`).
- The server decides prices, roles and scope. Never trust the client for either.
- Validate every input with zod. Never log secrets, OTPs, card data, or ID-document contents.
- Use official docs for Razorpay, Ably, Auth.js, SES and S3. Do not guess API names; read the docs linked in the step and say so in the PR if something differs.

## Decisions made in this plan

| Topic | Decision | Why |
| --- | --- | --- |
| Roles | `participant` (default, implicit), `volunteer`, `event_manager`, `college_poc`, `admin` | Least privilege. See "Roles" below. |
| Volunteer | A **separate `volunteer` role**, not a capability of event manager | Volunteers are usually students recruited at the last minute. They need the scanner and nothing else: no payments, no exports, no registrant lists. Event managers can also scan for their own events. |
| College POC | One or more per college, assigned by admin, scope = own college only | Colleges need to see and nudge their own contingent without seeing others. |
| Teams | A team belongs to **one college** (the captain's college) | Fits "college vs college" medals, and makes POC scoping simple. |
| Tabs | Home, Events, Scores, Map, Me. Chat and the inbox are header icons | The UX skill allows 5 tabs. A sports fest needs Scores more than a People tab. |
| Team payment | Per-event config: `captain` (default) or `split` | `captain` ships first in step 5, `split` is the second half of the same step. |
| Not in scope | Passes, combos, add-ons, coupons, waitlist, GST invoices, phone/SMS OTP, Stripe | The skill covers them; none are in the brief. The data model leaves room. Add later as new steps. |

## Roles

| Role | Scope | Can | Cannot |
| --- | --- | --- | --- |
| `participant` | self (default for every account) | browse, star, register, pay, manage own team, see own tickets, chat in own channels | anything staff |
| `volunteer` | all events, or a list of events | open the scanner, scan, manual lookup by name or code | see payments, export, edit anything |
| `event_manager` | a list of assigned events | registrations, rosters, fixtures, scores, results, check-in, announcements and chat moderation for those events; CSV export without payment details | other events, roles, finances, refunds |
| `college_poc` | one college (`collegeId`) | see their college's participants, registrations, teams, payment status, check-in status, schedule and fixtures involving their college, medal tally; export their college's CSV; receive college-targeted announcements; use the POC channel with organisers; nudge their teams; approve/reject rosters **only for events that require college approval** | edit events, scores or fixtures; see other colleges' people; see gateway ids, ID uploads or emergency contacts; refund |
| `admin` | everything | all of the above, assign roles, finances, refunds, exports, college and event CRUD, audit log | nothing is blocked; every sensitive action is audit logged |

A user can hold several roles (for example `volunteer` plus `college_poc`). Grants are stored on the user as `roles: [{ role, eventIds?, collegeId?, grantedBy, grantedAt }]`. Role checks always read the database (not only the session token), so a revoked role stops working immediately.

## Architecture (short)

```
Phone (PWA)  ──►  Next.js on AWS Amplify (pages, server actions, route handlers)
   │                    │        │         │          │
   │                    │        │         │          └─► S3 (ID uploads, certificates; presigned URLs)
   │                    │        │         └────────────► AWS SES (OTP and receipt emails)
   │                    │        └──────────────────────► Razorpay (orders API, webhooks back to /api/webhooks/razorpay)
   │                    └───────────────────────────────► MongoDB Atlas (AWS ap-south-1), Mongoose + zod
   └──► Ably (realtime: chat, announcements, live scores; tokens minted by our server)
EventBridge Scheduler ──► /api/cron/* (hold expiry, reconciliation, reminders)  [step 11; run by hand before]
```

- **One Next.js app** for UI and API. Server code lives under `src/server`, models under `src/models`, shared helpers under `src/lib`.
- **The webhook is the source of truth for payments.** The checkout success screen is only a hint.
- **Ably is for fan-out only.** Messages and scores are validated and saved in MongoDB by our server first, then published to Ably. Clients subscribe; they do not publish directly.
- **Offline:** catalog, schedule, stars, tickets and the scanner manifest are cached in IndexedDB (Dexie). Payments and sign-in need a connection.

Suggested layout (Copilot should follow it unless a step says otherwise):

```
src/app/(public)/...        browse pages, sign-in
src/app/(app)/...           authenticated app (Home, Events, Scores, Map, Me, chat, inbox)
src/app/staff/...           role-gated dashboards (volunteer, manager, POC, admin)
src/app/api/...             route handlers (webhooks, cron, ably token, uploads)
src/components/ui/          shadcn/ui components
src/components/...          app components
src/lib/                    env.ts, db.ts, clock.ts, authz.ts, money.ts, csv.ts, ...
src/models/                 Mongoose models
src/server/                 services (registration, payments, chat, ...) used by actions and routes
scripts/                    seed.ts and one-off scripts
docs/                       build-plan.md, progress.md
```

## Data model summary

Collections (Mongoose models). `_id` is an ObjectId unless noted. All have `createdAt`/`updatedAt`. Money fields end in `Paise`.

| Collection | Key fields | Indexes |
| --- | --- | --- |
| `FestSettings` (singleton) | name, timezone, startDate, endDate, hostCollegeId, mapImagePath, phase overrides, medalPoints `{gold,silver,bronze}`, brand tokens ref | none |
| `College` | name, shortName, slug, city, logoPath, isHost | unique `slug` |
| `User` | email (verified), name, `collegeId`, programme, batch, phone, gender, rollNumber, tshirtSize, emergencyContact `{name, phone, relation}`, `idDocKey` (S3 key), `roles[] { role, eventIds[], collegeId, grantedBy, grantedAt }`, consent `{ terms, privacy, marketing, at }`, deletedAt | unique `email`; `collegeId`; multikey `roles.role`; `roles.collegeId` |
| `OtpCode` | email, codeHash, expiresAt, attempts, usedAt, ip | TTL on `expiresAt`; `email` |
| `Sport` | name, slug, iconKey, colorKey (one of the pastels) | unique `slug` |
| `Venue` | name, slug, kind, mapPoint `{x, y}` (percent of map image), notes | unique `slug` |
| `Event` | sportId, title, slug, category (`men` / `women` / `mixed`), participation (`solo` / `team`), teamMin, teamMax, minWomen (optional, mixed), feePaise, feeUnit (`per_person` / `per_team`), teamPayment (`captain` / `split`), capacity (persons or teams), `confirmedCount`, `heldCount`, regOpenAt, regCloseAt, `collegeApproval` (bool, default false), requiredProfileFields[], eligibility `{ colleges?, programmes? }`, slots[] `{ start, end, venueId, label }`, rules, status (`draft` / `open` / `closed` / `archived`), featured | unique `slug`; `sportId`; `slots.start`; `status` |
| `Registration` | userId, eventId, collegeId (copied from the user at registration), teamId?, orderId?, status (`pending_college_approval` / `draft` / `pending_payment` / `confirmed` / `cancelled` / `refunded`), answers, qrToken (opaque), shortCode, source (`self` / `comp`), checkedInAt | unique `(userId, eventId)`; unique `qrToken`; `eventId+status`; `collegeId+status`; `orderId` |
| `Team` | eventId, collegeId, name, captainId, inviteCode, members[] `{ userId, status: invited/joined/removed }`, lockedAt, collegeApproval `{ status: not_required/pending/approved/rejected, byUserId, at, note }`, status | unique `inviteCode`; unique `(eventId, name)`; `eventId`; `collegeId` |
| `SeatHold` | eventId, count, orderId, expiresAt, status (`active` / `converted` / `released`) | `orderId`; `status+expiresAt` |
| `Order` | userId, idempotencyKey, lines[] (snapshot), totalPaise, status (`created` / `awaiting_payment` / `paid` / `failed` / `expired` / `cancelled` / `partially_refunded` / `refunded`), gateway, gatewayOrderId, receiptNo, expiresAt | unique `idempotencyKey`; unique `gatewayOrderId`; `userId` |
| `Payment` | orderId, gatewayPaymentId, method, amountPaise, status, capturedAt | unique `gatewayPaymentId` |
| `Refund` | paymentId, orderId, amountPaise, reason, status, gatewayRefundId, requestedBy | unique `gatewayRefundId` (sparse) |
| `WebhookEvent` | provider, eventId, type, receivedAt, processedAt | unique `(provider, eventId)` |
| `Star` | userId, targetType (`event` / `sport` / `team` / `college`), targetId | unique `(userId, targetType, targetId)` |
| `Announcement` | title, body, link, authorId, audience `{ kind: all / event / college / role / poc, eventIds?, collegeIds?, roles? }`, publishAt, push (bool), pinned, status | `publishAt`; `audience.kind` |
| `Notification` (inbox) | userId, kind, title, body, link, readAt, announcementId? | `userId+createdAt`; TTL optional |
| `PushSubscription` | userId, endpoint, keys, userAgent | unique `endpoint` |
| `ChatChannel` | kind (`event` / `team` / `announcements` / `poc` / `dm`), name, eventId?, teamId?, memberIds? (dm), readOnlyForParticipants, ablyName | unique `ablyName` |
| `ChatMessage` | channelId, authorId, body, deletedBy?, createdAt | `channelId+createdAt` |
| `ChatRead` | userId, channelId, lastReadAt | unique `(userId, channelId)` |
| `ChatMute` | channelId (null = all), userId, until, byUserId | `userId` |
| `ChatReport` | messageId, reporterId, reason, status | `status` |
| `Fixture` | eventId, round, matchNo, slot `{ start, venueId }`, sides[] `{ teamId?, registrationId?, collegeId, label }`, status (`scheduled` / `live` / `completed` / `postponed`), score `{ sides[], detail }`, winnerSide, nextFixtureId | `eventId+round`; `slot.start`; `status`; `sides.collegeId` |
| `Result` | eventId, placings[] `{ rank, teamId?, userId?, collegeId }` | unique `eventId` |
| `Checkin` | registrationId, eventId, scannedAt, scannerId, deviceId, method (`qr` / `manual`), result, syncedAt | unique `(registrationId, eventId)`; `scannerId` |
| `Certificate` | userId, eventId, kind (`participation` / `winner`), rank?, s3Key, verifyCode, issuedAt | unique `(userId, eventId, kind)`; unique `verifyCode` |
| `AuditLog` | actorId, action, entityType, entityId, before, after, at | `entityType+entityId`; `actorId+at` |

**Scoping rule for the college POC.** Every query a POC can trigger must include `collegeId` taken from the POC's own grant in the database, never from the request. The helper `can(user, action, resource)` in `src/lib/authz.ts` is the only place roles are interpreted; routes, actions and pages call it.

## Environment variables

Copy `.env.example` (also in this repo root) to `.env.local`. Never commit real values.

```bash
# --- App and fest ---
APP_URL=http://localhost:3000
NEXT_PUBLIC_APP_URL=http://localhost:3000
FEST_NAME=Aarohan26
FEST_TIMEZONE=Asia/Kolkata
# Dates are placeholders. Set the real fest dates (YYYY-MM-DD).
FEST_START_DATE=2026-12-01
FEST_END_DATE=2026-12-03
# Test the phases without waiting: ?mockNow=2026-12-02T04:30:00Z (dev and staging only).
ALLOW_MOCK_NOW=true

# --- MongoDB Atlas (AWS ap-south-1) ---
MONGODB_URI=mongodb+srv://USER:PASSWORD@CLUSTER.mongodb.net/?retryWrites=true&w=majority
MONGODB_DB=aarohan26

# --- Auth.js ---
# Generate with: openssl rand -base64 32
AUTH_SECRET=change-me
AUTH_TRUST_HOST=true
# Comma-separated emails that become admin on first sign-in (bootstrap only).
ADMIN_BOOTSTRAP_EMAILS=you@example.com
OTP_TTL_MINUTES=10

# --- AWS (SES for email, S3 for files) ---
APP_AWS_REGION=ap-south-1
# Development only. Production should use the compute role, not keys.
APP_AWS_ACCESS_KEY_ID=
APP_AWS_SECRET_ACCESS_KEY=
SES_FROM_EMAIL=Aarohan26 <no-reply@example.com>
S3_BUCKET_UPLOADS=aarohan26-uploads-dev
S3_BUCKET_CERTIFICATES=aarohan26-certificates-dev

# --- Razorpay (use Test mode keys until go-live) ---
NEXT_PUBLIC_RAZORPAY_KEY_ID=rzp_test_xxxxxxxx
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
SEAT_HOLD_MINUTES=12

# --- Ably (server key only; browsers use short-lived tokens from /api/ably/token) ---
ABLY_API_KEY=

# --- Web push (generate a VAPID key pair once, for example with the web-push library) ---
NEXT_PUBLIC_VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
VAPID_SUBJECT=mailto:you@example.com

# --- Scheduled jobs (EventBridge Scheduler calls /api/cron/* with this header value) ---
CRON_SECRET=change-me
```

Official docs to keep open: [Next.js](https://nextjs.org/docs/app), [shadcn/ui for Next.js](https://ui.shadcn.com/docs/installation/next), [Mongoose](https://mongoosejs.com/docs/), [zod](https://zod.dev), [Auth.js](https://authjs.dev), [AWS SES (request production access)](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html), [S3 presigned uploads](https://docs.aws.amazon.com/AmazonS3/latest/userguide/PresignedUrlUploadObject.html), [Razorpay orders API](https://razorpay.com/docs/payments/server-integration/nodejs/payment-gateway/build-integration), [Razorpay webhooks](https://razorpay.com/docs/webhooks/validate-test), [Razorpay payment events](https://razorpay.com/docs/webhooks/payments), [Razorpay refunds](https://razorpay.com/docs/api/refunds), [Ably token auth](https://ably.com/docs/auth/token), [Ably docs](https://ably.com/docs), [Push API (MDN)](https://developer.mozilla.org/en-US/docs/Web/API/Push_API), [Dexie](https://dexie.org), [Serwist (service workers for Next.js)](https://serwist.pages.dev), [Amplify SSR support](https://docs.aws.amazon.com/amplify/latest/userguide/ssr-amplify-support.html), [Amplify environment variables](https://docs.aws.amazon.com/amplify/latest/userguide/environment-variables.html), [MongoDB Atlas](https://www.mongodb.com/docs/atlas/).

## Step overview

| # | Step | Branch |
| --- | --- | --- |
| 1 | Scaffold, design tokens, PWA shell, tab bar | `step-01-scaffold` |
| 2 | Auth (email OTP), profiles, colleges, roles field | `step-02-auth-profiles` |
| 3 | Events catalog (sports, solo/team, fees, categories) and seed data | `step-03-events-catalog` |
| 4 | Registration (incl. during signup) and teams | `step-04-registration-teams` |
| 5 | Razorpay checkout, webhooks, receipts, refunds | `step-05-payments` |
| 6 | My events, schedule views, starring, live now | `step-06-schedule-views` |
| 7 | Roles, admin / event manager / college POC dashboards, exports | `step-07-roles-dashboards` |
| 8 | Chat, announcements (Ably) and web push | `step-08-chat-announcements` |
| 9 | QR tickets, check-in scanner, volunteer | `step-09-qr-checkin` |
| 10 | Fixtures, live scores, brackets, medal tally, venue map, certificates | `step-10-scores-medals-certs` |
| 11 | AWS Amplify deployment and production hardening | `step-11-deploy-hardening` |

---

## Step 1: Scaffold, design tokens, PWA shell, tab bar

**Goal.** A running, installable, empty-but-beautiful Next.js app with the Aarohan26 look, five bottom tabs, a mockable event clock and an offline shell. No database, no login.

```text
You are building step 1 of 11 of the Aarohan26 app (a sports fest web app for the eastern IIMs). Work only on step 1.

Read first, in this order:
1. AGENTS.md and .github/copilot-instructions.md
2. docs/build-plan.md (sections: Decisions, Roles, Architecture, Environment variables, and "Step 1")
3. skills/event-app-design-style/SKILL.md (sections 1-6, 8, 9, 12, 13)
4. skills/event-app-ux-philosophy/SKILL.md (sections 1-3, 6, 8)

Do this:
- Scaffold a Next.js App Router + TypeScript (strict) project in the repo root with pnpm, Tailwind CSS, ESLint, Prettier and Vitest. Do not delete existing folders (skills/, .claude/, .agents/, .cursor/, .github/, docs/, scripts/). Use the src/ layout from docs/build-plan.md.
- Initialise shadcn/ui and add only: button, sheet, tabs, badge, skeleton, sonner (toast). Add lucide-react for icons.
- Design tokens: define ALL colours, radii, shadows and font settings once as CSS variables in src/app/globals.css (Tailwind v4 @theme or v3 theme.extend, whichever the scaffold gives you) using the semantic names from the design skill section 2 (--fg, --muted, --hairline, --accent, --accent-soft, --accent-wash, --tint, --panel, --live, --success, --featured, --offline, plus 9 category pastels). The brand colour is not final: pick a placeholder accent that reaches 4.5:1 contrast on white and with white label text, note "TODO brand colour" next to it, and derive the tints from it as the skill describes. Page background gradient and glass recipe as in the skill.
- Font: Poppins (weights 400, 500, 600, 700, 800) via next/font, so it is self-hosted. No other font.
- App shell: a (app) route group layout with a glass header (56px + safe area; logo mark + page title on the left, bell and chat icon placeholders on the right) and a fixed 5-tab bottom bar: Home, Events, Scores, Map, Me (lucide line icons, 12px labels, active tab = solid accent chip with bold white label, 44px targets, bottom padding max(12px, safe-area)). Above 1024px switch to a top nav. Each tab is a placeholder page with a proper empty state (icon, one bold line, one muted line). Tabs must not remount or lose scroll when switching, so keep the layout persistent.
- Event clock: src/lib/clock.ts exporting getNow() and getPhase(now) returning "teaser" | "pre" | "live" | "post", driven by FEST_START_DATE / FEST_END_DATE / FEST_TIMEZONE from env. Support a ?mockNow=ISO URL parameter (and persist it in sessionStorage) only when ALLOW_MOCK_NOW=true. Home shows a different placeholder hero per phase (teaser: countdown; pre: "Register" card; live: "Live now" card; post: "Results" card). Unit-test getPhase.
- src/lib/env.ts: zod-validated env (separate server and public schemas). In this step only the app/fest variables are required; everything else is optional until its step. Commit .env.example (already present) and do not read .env files in code except through env.ts.
- PWA: app/manifest.ts (name Aarohan26, standalone, theme colour = accent, icons placeholder SVG/PNG at 192 and 512 + maskable), a service worker (Serwist or an equivalent maintained Next.js service-worker tool; check its current docs) that precaches ONLY the app shell routes and chrome assets, serves an /offline fallback, and shows a small "Update" toast when a new version is waiting. Add an install nudge card on Home (dismissible, remembered in localStorage) and an orange "Offline" pill in the header when navigator.onLine is false.
- Accessibility: visible focus rings, prefers-reduced-motion respected, 44px targets, event time zone formatting helper in src/lib/time.ts (never the viewer's zone).
- Scripts in package.json: dev, build, start, lint, typecheck, test.
- Create docs/progress.md with a "Step 1" entry (what exists, how to run it, brand colour is a placeholder).

Constraints: no database, no auth, no API routes except what the scaffold needs. Do not add any library not listed here without saying why in the PR description. Do not start step 2 or later. Do not copy Devcon's name, logos or art.

Acceptance criteria: pnpm dev serves the app; pnpm build, pnpm lint, pnpm typecheck and pnpm test pass; the five tabs work on a 360px viewport; the tokens live in exactly one place; ?mockNow switches the Home hero between all four phases.
```

**Test before moving on**
- [ ] `pnpm install && pnpm dev` works; `pnpm build && pnpm start` works.
- [ ] At 360px wide: header, 5 tabs, safe-area padding look right; active tab is an accent chip.
- [ ] At 1280px: top nav replaces the bottom bar.
- [ ] `?mockNow=` with four dates shows four different Home heroes; without `ALLOW_MOCK_NOW=true` it does nothing.
- [ ] Chrome DevTools > Application: manifest valid, service worker active; set Network to Offline and reload a visited tab: shell loads, "Offline" pill appears.
- [ ] Lighthouse PWA/accessibility pass has no red items; OS "reduce motion" removes scale effects.
- [ ] Only Poppins is loaded; no hard-coded hex colours outside `globals.css`.

**Done when** all boxes are ticked and `docs/progress.md` has a Step 1 entry.

---

## Step 2: Accounts (email OTP), profiles, colleges, roles field

**Goal.** People can sign in with an email one-time code, finish a profile, and the system knows their college and roles. Roles are stored and enforced by one helper, but there is no role-management UI yet.

```text
You are building step 2 of 11 of the Aarohan26 app. Step 1 is done. Work only on step 2.

Read first:
1. AGENTS.md, .github/copilot-instructions.md, docs/progress.md
2. docs/build-plan.md (sections: Decisions, Roles, Data model, Environment variables, "Step 2")
3. skills/event-registration-and-payments/SKILL.md (sections 1, 3, 4, 11)
4. skills/event-app-ux-philosophy/SKILL.md (section 4 "Low-friction login", section 9 copy)
5. Official docs: Auth.js https://authjs.dev (JWT sessions, Credentials provider, custom pages), AWS SES SendEmail (AWS SDK v3, @aws-sdk/client-sesv2), Mongoose https://mongoosejs.com/docs/, zod.

Do this:
- MongoDB: src/lib/db.ts with a cached Mongoose connection safe for serverless/hot reload (MONGODB_URI, MONGODB_DB). Models in src/models: College, User (fields and indexes exactly as in docs/build-plan.md "Data model", including roles[] grants with collegeId and eventIds, consent, deletedAt), OtpCode (TTL index), AuditLog.
- Colleges: seed script scripts/seed.ts (idempotent, run with `pnpm seed`) that upserts IIM Ranchi, IIM Calcutta, IIM Bodh Gaya, IIM Sambalpur and IIM Shillong (name, shortName, slug, city). Mark the host college via a FestSettings singleton model (create it; only name, timezone, dates, hostCollegeId). Public GET of colleges is a server helper, not an API, for now.
- Email OTP flow (no passwords): POST-style server actions to request a code and verify it. Code is 6 digits generated with crypto.randomInt, stored HASHED (with a per-code salt or HMAC using AUTH_SECRET) in OtpCode, 10-minute expiry (OTP_TTL_MINUTES), single use, max 5 attempts then a cool-down, resend allowed after 30 seconds, rate-limited per email and per IP (implement a small Mongo-backed rate limiter in src/lib/rate-limit.ts). Always respond identically whether or not the email exists. Never log codes.
- Sending: src/server/email.ts using SES v2 (APP_AWS_REGION, SES_FROM_EMAIL). In development with no AWS keys, print the code to the server console instead of sending (guard with NODE_ENV !== "production"). Add plain, short HTML and text templates. Note in the PR that new SES accounts are in the sandbox and can only email verified addresses until production access is granted.
- Auth.js (next-auth v5): use JWT sessions with a Credentials-style provider that calls our own OTP verify function, OR the Email provider customised for codes, whichever Auth.js's current docs support cleanly; explain your choice in docs/progress.md. The session carries user id only. Roles are NOT trusted from the token: src/lib/authz.ts reads the user's roles from MongoDB on each protected request (add a small per-request cache).
- Bootstrap admin: emails listed in ADMIN_BOOTSTRAP_EMAILS get an admin grant on first sign-in (record it in AuditLog).
- src/lib/authz.ts: export type Role = "participant" | "volunteer" | "event_manager" | "college_poc" | "admin", and can(user, action, resource) with a typed action list. In this step implement actions: "profile:edit-own", "user:read" (self or admin), "role:assign" (admin only). Add a helper getPocCollegeIds(user) that returns the collegeIds from the user's college_poc grants (read from DB). Add unit tests covering: participant, admin, a POC for college A cannot read a user of college B, revoked grants stop working. Document the action naming convention in a comment so later steps extend the same file.
- Profile: schema in zod and form UI (shadcn) for: name, college (select from colleges), programme and batch/year, phone (Indian 10-digit, normalise to +91), gender (male / female / other / prefer not to say), roll number, T-shirt size (XS-XXL), emergency contact (name, phone, relation), and an optional college ID upload. Progressive collection: at first sign-in require ONLY name and college. Every other field is optional here and is asked later by the registration step only when an event needs it. Show a one-line reason under each field ("Used to check you into your matches"). Implement the ID upload with S3 presigned PUT (private bucket S3_BUCKET_UPLOADS, max 5 MB, jpeg/png/pdf only, key = uploads/{userId}/{uuid}), and a server-side presigned GET only for the owner and admins. Do not build any other file feature.
- Consent: a checkbox for terms and privacy (unticked by default, links to placeholder /terms and /privacy pages), marketing consent separate and optional.
- UI: /sign-in (email -> code, big 6-digit input with autofill hint autocomplete="one-time-code"), /me with profile edit, sign-out. Browsing the placeholder tabs from step 1 must still work signed out. Sign-in lives under the Me tab with one sentence of benefit copy. After sign-out nothing local is deleted.
- "Delete my account": a Me action that sets deletedAt, removes phone, emergency contact, roll number and the ID upload key, and keeps name/email only as needed by later financial records (document this in docs/progress.md).
- Append a Step 2 entry to docs/progress.md including the authz action list.

Constraints: no registration, events, payments, chat or dashboards. No role-assignment UI (that is step 7); roles are assigned only by the bootstrap and by scripts/grant-role.ts (create this small CLI: email, role, optional --college slug, writes AuditLog). Do not store raw OTPs. Do not trust client-sent user ids or college ids. Do not start step 3.

Acceptance criteria: sign-in works end to end locally with the console-printed code; 6th wrong attempt is blocked; a code cannot be reused; profile saves with only name + college; gender/phone etc. are optional; pnpm test covers authz and OTP; pnpm lint, typecheck and build pass.
```

**Test before moving on**
- [ ] `pnpm seed` twice creates 5 colleges once (no duplicates).
- [ ] Request a code, sign in; reload keeps you signed in; sign out works.
- [ ] Wrong code 5 times blocks further tries; expired code fails; reused code fails.
- [ ] Requesting codes quickly for the same email is rate-limited with a friendly message.
- [ ] A new user can finish sign-up with only name + college; other fields are optional.
- [ ] Upload a 6 MB file and a `.exe`: both are rejected. A valid ID uploads, and another user cannot fetch it.
- [ ] `pnpm tsx scripts/grant-role.ts you@example.com college_poc --college iim-ranchi` adds a grant; `authz` tests show a Ranchi POC cannot read an IIM Calcutta user.
- [ ] Remove the grant in the DB: access stops on the next request without signing out.
- [ ] Mongo: unique index on `User.email` exists; OTP documents expire by TTL.

**Done when** all boxes are ticked, secrets are not in git, and `docs/progress.md` lists the authz actions.

---

## Step 3: Events catalog (sports, solo and team, fees, categories) and seed data

**Goal.** Anyone can browse sports and events, see fees, categories, venues, slots and seats, with no login. Staff data entry is by seed script for now.

```text
You are building step 3 of 11 of the Aarohan26 app. Steps 1-2 are done. Work only on step 3.

Read first:
1. AGENTS.md, .github/copilot-instructions.md, docs/progress.md
2. docs/build-plan.md (sections: Decisions, Roles, Data model [Sport, Venue, Event], "Step 3")
3. skills/event-registration-and-payments/SKILL.md (sections 1, 2, 4 [SubEvent], 5 steps 1-4, 7 first paragraph)
4. skills/event-app-ux-philosophy/SKILL.md (sections 3, 4 "Discover sessions", 7 "Sports fest" column)
5. skills/event-app-design-style/SKILL.md (section 6 "Session / event tile", "Chips and filters", "Segmented control", section 2 category pastels)

Do this:
- Models in src/models: Sport, Venue, Event (fields and indexes as in docs/build-plan.md "Data model"). Event config includes: category (men | women | mixed), participation (solo | team) with teamMin/teamMax, feePaise + feeUnit (per_person | per_team), teamPayment (captain | split), capacity, regOpenAt/regCloseAt, collegeApproval (boolean, default false), requiredProfileFields (subset of: phone, gender, rollNumber, emergencyContact, tshirtSize, idDoc), eligibility, slots[] with venueId, rules, status, featured. Validate with zod: teamMin <= teamMax, team events need teamMin >= 2, solo events have no team fields, feePaise >= 0 (0 = free), regCloseAt after regOpenAt, slots in the fest dates.
- Seed (extend scripts/seed.ts, idempotent): about 10 sports with a pastel colorKey each (Cricket, Football, Basketball, Volleyball, Badminton, Table Tennis, Chess, Athletics 100m, Tug of War, Throwball or Carrom), 4-5 venues with mapPoint percentages, and 14-20 events mixing men/women/mixed, solo and team (for example Badminton Singles Men/Women solo, Football 7-a-side team 7-12, Basketball 3x3 mixed team 3-5 with minWomen 1, Chess solo mixed, Tug of War team 8-10). Fees from free to a few hundred rupees in paise, at least two events with collegeApproval true, at least one with teamPayment split, one free event, one with a closed registration window and one full event (capacity reached via confirmedCount). Slots span the three fest days in Asia/Kolkata.
- Server data layer src/server/events.ts: listEvents(filters), getEventBySlug, listSports, listVenues. Filters: day, sport, category, participation (solo/team), price (free/paid), venue, "open now", text search. Return a derived registrationState for the viewer-less case: upcoming | open | closing_soon | closed | full, computed from the window, capacity and the event clock (src/lib/clock.ts).
- UI under the Events tab: a catalog with event tiles exactly per the design skill (left pastel rail by sport, 2-line title, meta row with clock, pin, and category/solo-team badges, fee chip "Free" or "₹300 per team", seats-left text when under 20% remaining), filters in a bottom sheet with an applied-filter status bar and "Reset filters", day tabs for the three fest days plus All, segmented control "All sports | By sport". Event detail page /events/[slug] (opens in place on mobile, master-detail on desktop) with rules, slots, venue, fee, category, team size, eligibility, registration window, and a real primary "Register" button: disabled with a clear reason when closed or full, and otherwise showing a toast "Coming soon" (wiring is step 4). Every event has a shareable URL and Open Graph metadata. Times always in Asia/Kolkata. Skeletons and empty states per the design skill.
- Money display helper src/lib/money.ts (paise -> "₹300", never floats; unit-test it).
- Browsing is public: no sign-in required for anything in this step.
- Append a Step 3 entry to docs/progress.md.

Constraints: no registration, teams, payments, stars, schedule timeline or maps (later steps). No admin CRUD UI (step 7). Do not store prices in the client or compute totals here. Do not start step 4.

Acceptance criteria: pnpm seed fills the catalog; filters work and combine; a closed or full event shows the right state; all pages work signed out; lint, typecheck, test and build pass.
```

**Test before moving on**
- [ ] After `pnpm seed` (run twice), the catalog shows 14+ events with no duplicates.
- [ ] Each filter and combination returns the right events; Reset clears them; empty result shows the empty state.
- [ ] Free, paid per person, paid per team, mixed, women, solo, team badges all render and look consistent with the design skill (rail colour = sport).
- [ ] The full event says "Full"; the closed one says "Registration closed"; the Register button is disabled with a reason.
- [ ] Event pages open signed out, at 360px and at 1280px (master-detail).
- [ ] Times show in IST even if your laptop timezone is different.
- [ ] Invalid event config (teamMin 5, teamMax 3) is rejected by the zod schema in a unit test.

**Done when** the catalog is browsable and shareable, and the seed gives you realistic data for steps 4 to 10.

---

## Step 4: Registration (including during signup) and teams

**Goal.** A signed-in person can register for solo events and create, join and submit teams, any time or as an optional step while signing up. Paid events end at "ready to pay"; free events confirm immediately. Events that require college approval wait for the college POC.

```text
You are building step 4 of 11 of the Aarohan26 app. Steps 1-3 are done. Work only on step 4. Do NOT implement payments (step 5).

Read first:
1. AGENTS.md, .github/copilot-instructions.md, docs/progress.md
2. docs/build-plan.md (sections: Decisions, Roles, Data model [Registration, Team, Event, User], "Step 4")
3. skills/event-registration-and-payments/SKILL.md (sections 1, 2, 3 "Profile fields are progressive", 4, 5, 6.9, 13)
4. skills/event-app-ux-philosophy/SKILL.md (sections 1, 4 "Low-friction login", 8)
5. skills/event-app-design-style/SKILL.md (sections 6 "Buttons", "Bottom sheet", "Chips and filters", "Toasts", 9)

Do this:
- Models: Registration and Team (as in docs/build-plan.md "Data model"; add unique and compound indexes listed there). Registration.collegeId is copied from the user's college at registration time (server-side). Create src/server/registration.ts with the only code paths that change registration state.
- Registration status machine (forward-only except cancellation): pending_college_approval -> pending_payment | confirmed; draft -> pending_payment | confirmed; any -> cancelled. A free event (fee 0) goes straight to confirmed. A paid event goes to pending_payment and stays there (step 5 takes over). Never show "Registered" unless status is confirmed.
- Server-side eligibility checks (zod + one function checkEligibility(user, event, now)): registration window (use src/lib/clock.ts), event status open, capacity (for free events do an ATOMIC conditional update on Event.confirmedCount, never read-then-write; for paid events capacity is enforced at hold time in step 5, but show "Full" if confirmedCount + heldCount >= capacity), category vs gender (men needs gender male, women needs female, mixed any; "prefer not to say" and "other" can only join mixed events, with a plain explanation), college and programme eligibility, no duplicate registration, and event.requiredProfileFields present on the user. If fields are missing, return the list so the UI asks ONLY those fields (an inline sheet; save to the profile).
- Solo registration: registerSolo(eventId). Team registration: a team belongs to ONE college (the captain's college); all members must be of that college. Captain creates a team (name unique per event) which creates the captain's registration; the captain gets an invite code (8 chars, unambiguous alphabet) and a link /join/[code]. Members open the link or enter the code, see the team and event, and press Accept (that is the "accept"); the captain can also invite by email, which creates an "invited" member that the invitee sees under Me > Invitations and can accept or decline. Enforce teamMax, one team per event per person, same college, gender/category rules, minWomen for mixed events if set. The captain can remove a member or disband before submission. Members can leave before submission.
- Submitting a team: the captain presses "Submit team" once teamMin is met. That sets lockedAt, creates/updates registrations for all joined members, stores the per-member share for later (Team.sharePaise = feeUnit per_person ? feePaise : ceil(feePaise / memberCount)) and applies the status machine: if event.collegeApproval is true -> team.collegeApproval.status = "pending" and registrations pending_college_approval; else not_required.
- College approval (backend only in this step): service functions and a route handler POST /api/registrations/[id]/college-approval and POST /api/teams/[id]/college-approval with body { decision: "approve" | "reject", note? }. Authorisation via src/lib/authz.ts: add actions "registration:approve-college" and "team:approve-college", allowed for admin, or a user with a college_poc grant whose collegeId equals the resource's collegeId AND the event has collegeApproval true. A POC from another college must get 403. Reject needs a note, moves the team back to an editable state and records who/when; approve moves registrations to pending_payment or confirmed per the status machine. Write AuditLog entries. The POC UI comes in step 7; for testing use the API with scripts/grant-role.ts from step 2.
- Confirmation artefacts: when a registration becomes confirmed, generate qrToken (crypto.randomBytes(16) base64url, opaque, no personal data) and a short code like "A7K-92Q". Do not build ticket screens (step 9).
- UI: "Register" on the event page opens a full-screen sheet flow over the current tab: (1) sign in if needed (browsing never required it), (2) missing profile fields, (3) team step for team events (create / join with code), (4) review with clash warnings (compare slots with the user's existing registrations; warn, never block) and the fee shown as "estimate, final price at checkout", (5) result: confirmed, "waiting for your college POC", or "ready to pay (payments arrive in the next step)". A persistent "My selection" bar for signed-out and signed-in browsing keeps picks in localStorage; on sign-in the picks merge into the account.
- Register during signup: after the OTP and the minimal profile (name, college) in the sign-in flow, show an OPTIONAL "Pick your events" step with a prominent "Skip for now". Picks use the same server functions. Ask the union of missing profile fields once for all picked events, not per event. Team events in this step offer "Create team" or "Join with code" inline.
- Me > Registrations: a simple list of the user's registrations with status chips (Confirmed, Waiting for college approval, Pending payment, Cancelled) and team details; Me > Invitations. The richer "My events" views are step 6.
- Tests (Vitest): eligibility matrix (category x gender, window, capacity race simulated with parallel calls), team rules (size, same college, duplicates), approval authorisation (POC of the wrong college, event without collegeApproval, admin), and the status machine.
- Append a Step 4 entry to docs/progress.md.

Constraints: no Razorpay, orders, seat holds, receipts, schedule views, stars, chat or dashboards. Do not trust client-sent college ids or prices. Keep every state change inside src/server/registration.ts. Do not start step 5.

Acceptance criteria: all flows work with the seeded events; parallel registrations never exceed capacity on a free event; POC-from-another-college approval returns 403; lint, typecheck, test and build pass.
```

**Test before moving on**
- [ ] Signed out: browse and add picks to "My selection"; sign in; picks are still there.
- [ ] New signup with the optional "Pick your events" step: skipping works; picking a solo event with a missing field asks only that field.
- [ ] A free solo event confirms immediately; a paid solo event shows "Ready to pay" and no "Registered" label.
- [ ] A woman-only event rejects a male profile with a plain explanation; a mixed event with `minWomen` enforces it at submit.
- [ ] Team: create, share link in a private window, second user accepts, third person from another college is refused, 13th member is refused when `teamMax` is 12.
- [ ] Submit under `teamMin` is blocked; at `teamMin` it works and locks the roster.
- [ ] For an event with `collegeApproval`, the team waits; `curl` the approval route as the right POC (approve), the wrong college's POC (403) and for an event without the toggle (403).
- [ ] Run 20 parallel registrations against a capacity-5 free event (test script): exactly 5 confirmed.
- [ ] Overlapping slots show a clash warning but do not block.

**Done when** registration and teams work end to end up to "ready to pay", and approval is enforced on the server.

---

## Step 5: Razorpay checkout, webhooks, receipts and refunds

**Goal.** Paid registrations go through Razorpay with server-computed prices, seat holds, idempotent orders, a verified webhook as the source of truth, receipts, and admin refunds.

```text
You are building step 5 of 11 of the Aarohan26 app. Steps 1-4 are done. Work only on step 5.

Read first:
1. AGENTS.md, .github/copilot-instructions.md, docs/progress.md
2. docs/build-plan.md (sections: Decisions, Data model [Order, Payment, Refund, SeatHold, WebhookEvent, Registration, Team], Environment variables, "Step 5")
3. skills/event-registration-and-payments/SKILL.md (sections 1, 6 in full, 8 "Never double charge", 13, 15 "Checkout and payments")
4. Official Razorpay docs (read them; do not guess API names or fields): https://razorpay.com/docs/payments/server-integration/nodejs/payment-gateway/build-integration (orders, Checkout, signature verification), https://razorpay.com/docs/webhooks/validate-test (signature, event id, ordering), https://razorpay.com/docs/webhooks/payments (events), https://razorpay.com/docs/api/refunds.

Do this:
- Models: Order, Payment, Refund, SeatHold, WebhookEvent and a Counter (for sequential receipt numbers like A26-000123). Money in integer paise. Order states forward-only: created -> awaiting_payment -> paid -> partially_refunded | refunded, with failed (attempt failed, order still open), expired, cancelled.
- Gateway adapter src/server/payments/gateway.ts with an interface (createOrder, verifyClientResult, verifyWebhook, fetchPaymentStatus, refund) and a Razorpay implementation using the official razorpay Node SDK or plain fetch to its REST API with Basic auth, per the docs. Key id is public, key secret and webhook secret are server-only env vars.
- Server-side pricing (src/server/payments/pricing.ts): the client sends only registration ids (or a team id), a client-generated idempotencyKey, and nothing about money. The server loads the registrations and event, checks ownership and status, and computes the total in paise: solo = feePaise; team with teamPayment "captain" = feePaise per_team, or feePaise x joined members per_person, paid by the captain, covering all members; teamPayment "split" = each member pays Team.sharePaise for their own registration. Free or zero total skips the gateway and confirms directly (via src/server/registration.ts). Registrations in pending_college_approval cannot be checked out.
- Checkout API (route handlers under src/app/api/checkout and src/app/api/orders): create the local Order with the unique idempotencyKey (same key returns the same order), then ATOMICALLY create the SeatHold by conditionally updating Event.heldCount (only if confirmedCount + heldCount + n <= capacity; capacity counts persons for solo events and teams for team events). Hold lasts SEAT_HOLD_MINUTES (default 12), shown to the user as a countdown. Only then create the Razorpay order (amount in paise, currency INR, receipt = our order id, notes with order id), store gatewayOrderId, and REUSE it on retry. Never create a new gateway order per click. Return the key id and gateway order id to the client.
- Client: load Razorpay Standard Checkout the way the docs describe, open it with the returned values, disable the Pay button after the first tap. The success handler only calls our verify endpoint (HMAC-SHA256 of order_id|payment_id with the key secret, per the docs) as a UI hint, then polls GET /api/orders/[id] for a few seconds; if still pending after about 10 seconds call fetchPaymentStatus once and show "We are confirming your payment. Do not pay again." On reload, first ask the server for the status of the last order before showing a Pay button. If offline, say "Connect to pay. Your selection is saved."
- Webhook route src/app/api/webhooks/razorpay/route.ts: read the RAW body (await request.text()) BEFORE any JSON parsing, verify X-Razorpay-Signature (HMAC-SHA256 with RAZORPAY_WEBHOOK_SECRET) in constant time, dedupe by the x-razorpay-event-id header using the WebhookEvent unique index, do not assume event order, process inside a MongoDB transaction with forward-only transitions, and respond 2xx quickly. Handle payment.captured and order.paid (mark Order paid, convert SeatHold to confirmed: heldCount--, confirmedCount++, confirm all covered registrations, generate qrToken and short code if missing, create the receipt, send the receipt email via SES), payment.failed (record the attempt, keep the order open), refund.processed and refund.failed. Idempotent: running the same event twice changes nothing. Log event ids and states, never card or UPI details.
- Late success: if a payment is captured for an expired hold, try to re-take the seat atomically; if the event is full, create an automatic refund and tell the user via the receipt email. Never keep money without a registration.
- Jobs as route handlers protected by the CRON_SECRET header (EventBridge wires them in step 11; for now call them with curl): /api/cron/expire-holds (release expired SeatHolds, mark orders expired, decrement heldCount) and /api/cron/reconcile (orders awaiting_payment older than 10 minutes: fetch status from the gateway and apply it through the same transition function; report gateway captures without a paid order and paid orders without registrations in the logs).
- Receipt: /orders/[id]/receipt (printable page: receipt number, event(s), amount, payment method label, date in IST, organiser name from FestSettings; no GST fields beyond a configurable GSTIN text, do not hard-code any tax rate) and the same content by email. Add a "Receipts" list under Me.
- Refunds: src/server/payments/refund.ts refundOrder(orderId, amountPaise?, reason, actor) with an idempotency key, only on captured payments, full or partial; on completion (driven by refund.processed) mark registrations cancelled/refunded, revoke qrToken, release counts, and write AuditLog. Authz action "refund:create" for admin only (event managers and POCs get 403). Provide an admin-only route handler for it; the dashboard button is step 7.
- Team payment "split": implement as the second part of this step. Each member pays their own share from their own Pay button; the team and everyone's registration become confirmed only when all members have paid; seats for the team are held for the window; unpaid members after the registration close are flagged and the captain is told; refunds when the team dissolves are handled by refundOrder per member. Keep the logic in small, tested functions.
- UI states: Pending payment (time left), Payment failed (retry), Expired (start again), Confirmed, Refunded, each with one clear label and a next step.
- Tests: pricing for every fee/payment combination, webhook signature (valid, invalid, tampered body), duplicate webhook, out-of-order events, late success after expiry, parallel checkouts racing for the last seat, idempotent order creation, refund idempotency.
- Document in docs/progress.md how to test in Razorpay Test mode (test keys, a public tunnel URL for the webhook, the webhook events to subscribe to).

Constraints: no card data touches our code or logs; secrets only in env; no coupons, passes, add-ons, GST invoices or waitlist. Do not build dashboards, schedule views or QR screens. Do not start step 6.

Acceptance criteria: in Test mode a paid solo event, a captain-pays team event and a split team event all reach Confirmed only after the webhook; a free event skips the gateway; all the tests above pass; lint, typecheck and build pass.
```

**Test before moving on**
- [ ] Razorpay Test mode keys set; webhook URL (public tunnel) subscribed to the events listed in `docs/progress.md`.
- [ ] Pay for a solo event: Confirmed appears only after the webhook (stop the tunnel and confirm it stays "confirming").
- [ ] Tap Pay twice fast, reload mid-payment, reopen on another tab: still one order and one gateway order.
- [ ] Fail a payment, then retry on the same order: it can still succeed.
- [ ] Let a hold expire (set `SEAT_HOLD_MINUTES=1`), run `/api/cron/expire-holds` with the secret: the seat is released. Without the secret: 401.
- [ ] Two accounts race for the last seat: one holds, the other sees "Full".
- [ ] Replay the same webhook (curl with a valid signature): nothing changes. Tamper with the body: 400/401.
- [ ] Captain-pays team: all joined members become Confirmed after one payment. Split team: only fully confirmed after the last member pays.
- [ ] Admin refund (via the route) revokes the registration and QR; a non-admin gets 403.
- [ ] Free event: no gateway call, confirmed instantly. A registration waiting for college approval cannot be checked out.
- [ ] Receipt page and email show the right numbers; nothing in logs contains card or UPI details.

**Done when** payments work end to end in Test mode and the webhook is demonstrably the source of truth.

---

## Step 6: My events, schedule views, starring and live now

**Goal.** People see what they registered for and everything on offer in several views, follow events and sports without registering, and answer "what's on now, what's next, where" in three seconds, offline.

```text
You are building step 6 of 11 of the Aarohan26 app. Steps 1-5 are done. Work only on step 6.

Read first:
1. AGENTS.md, .github/copilot-instructions.md, docs/progress.md
2. docs/build-plan.md (sections: Decisions, Data model [Star, Event, Registration], "Step 6")
3. skills/event-app-ux-philosophy/SKILL.md (sections 1, 2 phases B-C, 3, 4 "Discover sessions" and "Build a personal schedule", 6 offline playbook, 7 sports column, 10)
4. skills/event-app-design-style/SKILL.md (sections 6: "Toolbar pills", "Day tabs", "Segmented control", "Session / event tile", "Group headers", "Floating Live now", "Offline pill", "Skeletons"; section 8)
5. skills/event-registration-and-payments/SKILL.md (section 2 "Where it lives", 5 step 3 clash detection, 8)

Do this:
- Star/follow without registering: model Star (event and sport targets only in this step). One tap on the star toggles "Following", instantly, locally (IndexedDB via Dexie), works signed out and offline; when signed in it syncs to the server (POST /api/stars, idempotent) and on first sign-in local stars merge into the account (last write wins per item). A star is a bookmark; a registration is a commitment: show them differently (star vs accent "Registered" chip; "Pending payment" in the neutral style; "Failed" in the error style). Header pill shows the count with a "+1" pulse, respecting reduced motion.
- Catalog bundle for offline: GET /api/catalog/version returns a tiny version string (hash of events/sports/venues updatedAt), GET /api/catalog returns the bundle (events, sports, venues, fest settings). The client checks the version on open and downloads only on change, stores it in IndexedDB, and renders every schedule view from local data. Do not precache event pages in the service worker; warm data at runtime. Show the Offline pill with "schedule from HH:mm".
- Events tab views, switchable with a segmented control and a toolbar of three pills (Search, My plan, Filter), all driven by the same filtered dataset and URL parameters (?view=list|timeline|sport|venue|live&day=&sport=&venue=&mine=1&following=1):
  1. List: grouped by start time ("10:00 - 5 events"), tiles as in step 3, past items collapsed into "Completed events" with a Show/Hide link.
  2. Day timeline: venues as columns (or rows) by time, event blocks coloured by sport, a "now" line, zoom 1x/2x.
  3. By sport: sections per sport with counts.
  4. By venue: sections per venue, with a "Show on map" link that is a plain link to /map?venue=slug (the map is step 10).
  5. Live now: events whose slot contains now, plus "up next" within 2 hours, using the event clock (so ?mockNow works). A floating "Live now" button on list and timeline scrolls to the current time.
  Filters: All, Mine (registered), Following (starred), plus the step 3 filters. The Events tab opens on today during the fest, on the first day before it. Switching views and tabs must not reload or lose scroll or filters.
- My events: Me > My events (and the "Mine" filter) lists registrations grouped Confirmed / Waiting / Pending payment, each with slot, venue, team and a status chip, plus an .ics download for the event and for "my whole schedule". Clash detection: overlapping confirmed or pending events are flagged (shown, not blocked) on My events and in the timeline.
- Home by phase (extend step 1's placeholders using real data): pre = registration status for my events and a "Register" card with deadlines, upcoming events; live = Live now, my next event with venue, quick link to My events; post = placeholder cards (results arrive in step 10).
- Event page: add Follow, Add to calendar, Share (Web Share API with a copy-link fallback), and the user's registration state for that event.
- Performance: virtualise or progressively render long lists; skeletons shaped like tiles; no spinners for lists.
- Tests: grouping and live/next computation with a mocked clock, star merge on sign-in, catalog version check logic.
- Append a Step 6 entry to docs/progress.md.

Constraints: no new write paths for registrations. No fixtures, scores or map page (step 10), no chat or push (step 8), no dashboards (step 7). Do not start step 7.

Acceptance criteria: all five views render from the cached bundle with the network off; ?mockNow shows correct Live now and Up next; stars survive sign-in; lint, typecheck, test and build pass.
```

**Test before moving on**
- [ ] Signed out: follow two events; sign in: both are still followed and visible on another device.
- [ ] Turn the network off after one load: reload `/events` and each view; everything renders from local data; the Offline pill shows data freshness.
- [ ] `?mockNow=` at a time inside a slot: Live now lists it; "Up next" lists events in the next 2 hours; the "Live now" button scrolls to it.
- [ ] My events groups registrations correctly, and the .ics opens in a calendar app with the IST time.
- [ ] Two overlapping registrations show a clash flag but are not blocked.
- [ ] URL parameters restore the same view and filters after a refresh and when shared.
- [ ] Scroll positions survive switching tabs and views; 360px layout is thumb-friendly; reduced motion removes the "+1" animation.
- [ ] Pending payment and Registered look different from a star.

**Done when** the schedule is usable offline in all five views and My events matches the database.

---

## Step 7: Roles, dashboards (admin, event manager, college POC) and exports

**Goal.** Admins can assign roles and run the fest; event managers run their own events; **college POCs** see and export their own college's contingent and approve rosters when an event requires it. Volunteers get their role assigned here but their scanner arrives in step 9.

```text
You are building step 7 of 11 of the Aarohan26 app. Steps 1-6 are done. Work only on step 7.

Read first:
1. AGENTS.md, .github/copilot-instructions.md, docs/progress.md
2. docs/build-plan.md (sections: Decisions, Roles [read the whole table], Data model [User.roles, Registration, Team, Event, AuditLog], "Step 7")
3. skills/event-registration-and-payments/SKILL.md (sections 3 "Organiser roles", 10 "Organiser side", 11, 13, 15 "Organiser" and "Privacy")
4. skills/event-app-ux-philosophy/SKILL.md (section 5 organiser tools, section 3 IA)
5. skills/event-app-design-style/SKILL.md (sections 4 desktop master-detail, 6 tiles/chips/sheets, 9)

Do this:
- Extend src/lib/authz.ts so it is the ONLY place that interprets roles. Add typed actions and tests for each role x action x scope. At least: "role:assign" (admin), "college:manage" (admin), "event:create" and "event:edit-config" (admin), "event:edit-content" (admin, or event_manager for assigned events: rules text, description and "close registration early", never fee, capacity, collegeApproval or slots), "registration:list" (admin; event_manager for assigned events; college_poc for own college only), "registration:comp" (admin), "refund:create" (admin), "export:event" (admin; event_manager for assigned events, no payment columns), "export:college" (admin; college_poc for own college only), "team:approve-college" and "registration:approve-college" (from step 4), "finance:read" (admin), "audit:read" (admin). A college_poc scope is ALWAYS the collegeId from the user's grant in the database; no route may accept a collegeId from the client for a POC (admins may pass a collegeId to preview any college).
- Role assignment UI (admin only) at /staff/admin/roles: search a user by email or name, add or revoke a grant: event_manager (choose one or more events), volunteer (all events or chosen events), college_poc (choose a college; multiple POCs per college are allowed, show who the current POCs are), admin. Show each user's grants. Protect the last admin from being removed. Every change writes AuditLog (actor, before, after). Changes take effect on the next request (authz reads the database).
- Staff shell: /staff layout with a role-aware nav (only the sections the user can access). Add a "Staff" entry under Me that appears only for users with a staff role. Server-side guards on every staff page and API, not just hidden links. Desktop-first tables that still work at 360px (cards on phones). All lists are server-paginated with search and filters.
- Admin: users list; colleges CRUD (name, short name, host flag, logo path); sports and venues CRUD (with mapPoint x/y percentages); events CRUD with the full config including the per-event "College approval required" toggle (with helper text: "The college POC must approve each team or entry before payment"), slots, fee, teamPayment, capacity and registration window; FestSettings (dates, medal points, host college); registrations list with filters (event, college, status, payment) and a detail drawer; comp registration (add a person by email to an event without payment, source "comp", reason required); cancel with refund (calls refundOrder from step 5, confirm dialog showing the exact amount); finances page (gross, refunds, net, pending and failed payments, revenue by event and by college; show data freshness); audit log viewer with filters; CSV exports.
- Event manager: /staff/events lists only the events they are assigned. For each: registrations (name, college, phone, email, team, status, a check-in column that shows "-" until step 9), team rosters, edit rules/description, close registration early. They cannot see payments totals, other events, or roles. Exports contain no payment columns and no ID or emergency-contact data.
- College POC: /staff/college (shown only to POCs, college name in the header). Read-only except approvals:
  * Summary cards: participants from my college, confirmed registrations, teams, pending payments, waiting for my approval, checked in (shows "-" until step 9).
  * Participants: every user of my college who has a registration, with search and filters (event, status, paid / pending / free / refunded). Columns: name, email, phone, gender, programme and batch, roll number, T-shirt size, events registered, team, status, payment status (paid, pending, free, refunded; NO amounts, NO gateway ids), check-in status. NEVER show ID uploads, emergency contacts or other colleges' people.
  * Teams: my college's teams with roster, captain, event, payment and approval status.
  * Approvals: for events that have collegeApproval = true, a queue of pending teams/entries with Approve and Reject (reject needs a note, shown to the captain). Uses the step 4 services; the POC cannot edit rosters, only decide. Events without the toggle show no approve buttons and the server refuses the action.
  * Schedule: the events where my college has confirmed participants, by time and venue (fixtures arrive in step 10).
  * Medal tally: a placeholder link for step 10.
  * Export "my college" CSV (participants and registrations, the columns above).
  * Show a one-line note: "You can see your college only. Contact the organisers to change anything."
  A POC cannot edit events, fixtures, scores, fees, or see finances.
- CSV helper src/lib/csv.ts: escape properly, protect against spreadsheet formula injection (prefix cells starting with = + - @ or a tab/CR with an apostrophe), include a UTF-8 BOM for Excel. Exports are role-gated, file-named "aarohan26-{scope}-{YYYYMMDD-HHmm}-{exporterId}.csv", and each export writes an AuditLog row (who, scope, filters, row count). Large exports are generated in one request for now (a few thousand rows is fine).
- Privacy: staff pages show only what the role needs; add a short "why you can see this" line on registrant lists.
- Tests: authz matrix (including POC college isolation on every read route and on the export, admin preview, revoked grants), CSV escaping and injection cases, last-admin protection, "POC cannot approve for an event without the toggle", "event manager cannot edit fee".
- Append a Step 7 entry to docs/progress.md with the route map and the authz action list.

Constraints: no chat, announcements, push, nudges (step 8), no scanner or QR screens (step 9), no fixtures/scores/medals/certificates (step 10). Do not add a new role. Do not accept scope ids from the client for POCs. Do not start step 8.

Acceptance criteria: the full authz test matrix passes; a POC for IIM Ranchi sees only Ranchi people in every list, count and export; the approval flow works end to end for a collegeApproval event; lint, typecheck, test and build pass.
```

**Test before moving on**
- [ ] As admin, grant `college_poc` (IIM Ranchi) to user A, `event_manager` (two events) to user B, `volunteer` to user C. The audit log shows each change.
- [ ] User A sees only Ranchi people in participants, teams, schedule, summary counts and CSV. Edit the URL or request body to ask for IIM Calcutta: refused (403) every time.
- [ ] User A's CSV contains no amounts, gateway ids, ID uploads or emergency contacts; a cell starting with `=` in a name is neutralised.
- [ ] A team on an event with the approval toggle shows in A's queue; reject with a note, the captain sees the note, the team can fix and resubmit; approve moves it on to payment. The same buttons do not exist (and the API refuses) for an event without the toggle.
- [ ] User B sees only their two events, no finances, no roles page; a fee edit is refused.
- [ ] Revoke A's grant: the next request loses access without signing out.
- [ ] Removing the last admin is refused. A second POC for the same college works.
- [ ] Admin: create an event with all config fields; comp-register someone; refund a paid registration from the UI.
- [ ] Staff pages are usable at 360px.

**Done when** each role sees exactly its scope, verified by tests and by manual checks as three different users.

---

## Step 8: Chat, announcements (Ably) and web push

**Goal.** Role-aware chat channels (event, team, announcements, a POC and organisers channel, optional team DMs), moderation, announcements with audiences including colleges, an inbox, web push, and POC nudges.

```text
You are building step 8 of 11 of the Aarohan26 app. Steps 1-7 are done. Work only on step 8.

Read first:
1. AGENTS.md, .github/copilot-instructions.md, docs/progress.md
2. docs/build-plan.md (sections: Decisions, Roles, Architecture, Data model [Announcement, Notification, PushSubscription, ChatChannel, ChatMessage, ChatRead, ChatMute, ChatReport], Environment variables, "Step 8")
3. skills/event-app-ux-philosophy/SKILL.md (sections 1 principle 5, 4 "Announcements and notifications" and "Networking", 5, 8 "Chat/social features that nobody will moderate", 9)
4. skills/event-app-design-style/SKILL.md (section 6 "Inbox / announcement card", "Toasts", "Bottom sheet")
5. skills/event-registration-and-payments/SKILL.md (section 10 "Announcements")
6. Official docs (read, do not guess): Ably token authentication https://ably.com/docs/auth/token and the Ably JS SDK docs https://ably.com/docs ; Web Push: https://developer.mozilla.org/en-US/docs/Web/API/Push_API and the web-push library README (https://github.com/web-push-libs/web-push).

Do this:
- Realtime design: all chat messages go through our server. Client calls POST /api/chat/[channelId]/messages; the server checks authz, rate-limits (for example 5 messages per 10 seconds per user), validates length (<= 1000 chars, plain text, rendered escaped), SAVES to MongoDB, then publishes to Ably over REST using ABLY_API_KEY. Clients only SUBSCRIBE. History comes from MongoDB (GET with a "before" cursor), not Ably. Browsers authenticate to Ably with short-lived tokens from GET /api/ably/token, built server-side with a capability map computed from the user's database roles and memberships (subscribe-only on the channels they may read, plus their own user:{id} channel for inbox updates). Never ship the Ably API key to the client. Cache the last 50 messages per channel in IndexedDB; sending needs a connection ("Needs a connection").
- Channels (ChatChannel): create automatically and idempotently: one per event (members: registrants of the event with status confirmed or pending, the event's managers, admins), one per team (team members, the event's managers, admins), "announcements" (everyone can read, only staff can post: admin, and event_managers for their events' channels), "poc" = "POCs and organisers" (members: all college_poc users, all event_managers, admins; participants cannot see it exists; POCs can post and read), and optional team DMs (only between joined members of the same team, behind a FestSettings flag chatDmsEnabled, default false). Read-only-for-participants channels are enforced on the SERVER, not only in the UI. Add ChatRead (userId, channelId, lastReadAt) for unread counts.
- authz actions to add to src/lib/authz.ts with tests: chat:read, chat:post, chat:delete, chat:mute, chat:report, announcement:create, announcement:read, nudge:send. Rules: a POC can read/post in "poc" and in channels they are a normal member of; a POC cannot moderate event or team channels they are not a manager of; managers moderate only their events' channels; admins moderate everything. Moderation: delete a message (soft delete, keep the body for admins), mute a user in a channel or everywhere for a duration, report a message (any member), and a moderation queue under /staff for managers (their events) and admins. Write AuditLog for deletes and mutes.
- Chat UI: a chat icon in the header (with unread count) opens the channel list (grouped: My teams, My events, Announcements, POCs and organisers if allowed) and a thread view built with the design skill's components. Escape all text; no HTML, no link previews. A visible "report" and "mute" on messages. Honest empty and error states.
- Announcements: model and authoring UI for admin (any audience) and event managers (only registrants of their events). Audience kinds: all, event(s), college(s), role(s), poc. A college-targeted announcement is delivered to every user of those colleges AND to the college POCs of those colleges. Fields: title, body, optional deep link, publish time (now or scheduled), push flag, pinned flag. Scheduled sends use a cron route /api/cron/publish-announcements (CRON_SECRET header, same pattern as step 5) that resolves the audience at publish time, writes Notification rows (inbox) and publishes to each user's user:{id} Ably channel; push only when the flag is on. "Test send" to the author's own devices. Announcements also appear in the "announcements" channel when the audience is all. Urgent ones can be pinned to the top of Home.
- Inbox: bell in the header with an unread count, grouped Today / Yesterday / older, kind label, unread dot, "Open ->" link per the design skill; a preview of the latest on Home.
- Web push: store PushSubscription per device; send with the web-push library using VAPID keys from env; remove subscriptions that return 404 or 410. Service worker handles push and notificationclick (open the deep link). Permission rules from the UX skill: never ask on first launch; ask only in the installed app (display-mode standalone), after the user has followed 3 events or has a confirmed registration, via a bottom sheet that explains the value; two independent switches in Me (Announcements, Reminders); "Not now" keeps a one-line nudge. Say on the sheet that iOS needs the installed app. Add /api/cron/reminders (CRON_SECRET) that sends a push + inbox reminder 10 minutes before each registered or followed event, with a "Show on map" deep link to /map?venue=slug.
- POC nudges: POST /api/poc/nudge { targetType: "team" | "registration", targetId, template } where template is one of: "complete_payment", "complete_profile", "confirm_roster", plus an optional note up to 140 chars. Authz: only a college_poc whose collegeId equals the target's collegeId (or admin). It creates an inbox Notification and a push for the relevant people (captain for team targets), at most one nudge per target per 6 hours, and writes AuditLog. Add a "Nudge" button to the POC dashboard lists from step 7 where it applies (pending payment, missing profile, roster not submitted). POCs cannot send free-form announcements.
- Tests: authz matrix for chat and announcements (including "participant cannot post in announcements", "POC cannot read another college's data via a college-targeted announcement list", "POC cannot moderate an event channel"), Ably capability map generation, rate limiting, audience resolution for college-targeted announcements, nudge throttling.
- Append a Step 8 entry to docs/progress.md.

Constraints: no QR, scanner or check-in (step 9), no fixtures, scores, medals or certificates (step 10). No file or image uploads in chat. Do not add SMS or email blasts. Do not start step 9.

Acceptance criteria: two browsers see each other's messages in real time; a participant cannot post in announcements even by calling the API; a college-targeted announcement reaches that college's users and its POCs only; push works on an installed Android PWA; lint, typecheck, test and build pass.
```

**Test before moving on**
- [ ] Two accounts on one event chat in real time; the message is in MongoDB; refresh shows history.
- [ ] A participant POSTs to the announcements channel with `curl`: 403. A participant cannot subscribe to the "poc" channel (token capability) or fetch its history.
- [ ] A POC reads and posts in "poc"; a manager and an admin see it too; a plain participant does not see it listed.
- [ ] Manager A deletes a message in their event's channel; they cannot in another event's channel; the POC cannot delete in event channels.
- [ ] Mute a user for 10 minutes: they cannot post, and the UI says why.
- [ ] Admin sends an announcement to "college = IIM Shillong": Shillong users and Shillong POCs get it; Ranchi users and POCs do not. Scheduled for +2 minutes: it appears after the cron route is called.
- [ ] Installed Android PWA: no permission prompt on first launch; the sheet appears after following 3 events; a push arrives with the app closed and opens the deep link. A revoked subscription is removed.
- [ ] A POC nudges a team with unpaid members: the captain gets an inbox item and push; a second nudge within 6 hours is refused; a nudge for another college's team is refused.
- [ ] Reminder cron sends one reminder 10 minutes before a followed event, not twice.

**Done when** messages, announcements and push work with the right audiences, and every permission is enforced server-side.

---

## Step 9: QR tickets, check-in scanner and volunteers

**Goal.** Each confirmed registration has an offline QR ticket. Volunteers (and managers and admins) scan at the gate or the ground, even with no network, and check-in status shows up in staff views.

```text
You are building step 9 of 11 of the Aarohan26 app. Steps 1-8 are done. Work only on step 9.

Read first:
1. AGENTS.md, .github/copilot-instructions.md, docs/progress.md
2. docs/build-plan.md (sections: Decisions [Volunteer], Roles, Data model [Registration, Checkin], "Step 9")
3. skills/event-registration-and-payments/SKILL.md (sections 8 "Tickets offline", 9 "Check-in at the gate", 10 roles, 13, 15 "Tickets and gate")
4. skills/event-app-ux-philosophy/SKILL.md (sections 1, 2 Phase C, 4 "Tickets and check-in", 6)
5. skills/event-app-design-style/SKILL.md (section 6 "Ticket / pass card", "Offline pill", "Buttons"; section 9)

Do this:
- Tickets: Me > Tickets lists the user's confirmed registrations as ticket cards (design skill's pass card: tinted by sport pastel, perforated tear line with the CSS-mask technique, large QR on white, status pill "Checked in", event, slot, venue, team name, short code). The QR payload is only our opaque qrToken (e.g. "A26:" + token), no personal data. Render the QR locally with a QR library (no network calls). Store each ticket (token, short code, event details, status, lastSyncedAt) in IndexedDB after confirmation and on every sync, so tickets open offline even with an expired session. Show "Last synced HH:mm". Show a brightness hint. On sync, refunded or cancelled registrations become "Void". During the live phase, add a Home shortcut "My tickets". For team events every member has their own QR.
- Volunteer role: assignable already (step 7). A volunteer sees only /staff/scan: no registrant lists, no payments, no exports. Event managers can scan for their assigned events; admins for any event. Authz actions (with tests): "checkin:scan" (volunteer with a grant covering the event; event_manager for assigned events; admin), "checkin:list" (event_manager assigned, admin; college_poc READ-ONLY for own college), "checkin:override" (admin and the event's manager).
- Scanner /staff/scan (mobile-first, works offline): choose the event(s) you are scanning for (limited to your grant) and a gate/ground label. Camera scanning: use the BarcodeDetector API where supported and a maintained JS QR-scanner library as a fallback; explain camera permission; show a big full-screen GREEN (valid, first scan), AMBER (already checked in at HH:mm, gate X; or wrong event) or RED (void, unknown) result with name, college, event, team and notes, and a short haptic/sound cue. Manual fallback: search by name or short code (works from the downloaded manifest), logged as method "manual" with the volunteer id.
- Offline manifest: GET /api/scan/manifest?eventIds=... (authz-checked against the caller's grant) returns, for the covered events, per registration: registration id, SHA-256 hash of the qrToken (never the raw token), short code, display name, college short name, team name, event id and title, status, notes, plus version and generatedAt. Store it in IndexedDB; it expires after 24 hours and is wiped on sign-out or when the server says the grant was revoked. Scans validate locally against the hash. (Signing the manifest is optional hardening; the response is fetched over authenticated HTTPS.)
- Scan queue and sync: each scan gets a client UUID, is written to a local queue, and POST /api/scan/sync uploads batches with retries and backoff; the endpoint is idempotent on the UUID. Duplicate rule: the earliest scannedAt wins; later scans are stored but flagged duplicate; two offline devices scanning the same QR are both accepted locally and reconciled by the server. A sync status pill shows "N scans waiting" / "Synced 10:42"; an Offline pill shows when disconnected.
- Per-event check-in = participation: a Checkin is per (registration, event). For team events show team progress ("5 of 7 checked in") on the result card and in the manager view.
- Staff views: fill the "check-in" columns left as "-" in step 7: manager registration lists (with live progress per event), admin lists, and the college POC dashboard (check-in status per participant and a checked-in count; read-only, own college only). Update CSV exports to include check-in status (and checked-in time for managers/admins).
- Tests: manifest scoping per role and per event, hash validation, duplicate handling, idempotent sync, void on refund, volunteer cannot call any other staff API, POC check-in view limited to own college.
- Append a Step 9 entry to docs/progress.md.

Constraints: no wristbands, badge printing or certificate logic (certificates are step 10). No new roles. Volunteers never see payments or the participants list. Do not start step 10.

Acceptance criteria: with the network off, a ticket opens and a volunteer can scan 20 tickets; after reconnecting, the scans sync once and staff views update; a refunded ticket is RED; lint, typecheck, test and build pass.
```

**Test before moving on**
- [ ] Open Me > Tickets, turn the network off, reload: QR and details still show, with "Last synced".
- [ ] Scanner on a real phone: camera works; a valid ticket shows green; scanning the same one again shows amber with the time; an unknown QR shows red.
- [ ] Airplane mode: download the manifest first, then scan 20 tickets offline, reconnect: the "waiting" count goes to 0 and the dashboards update. Retry the sync request manually: no duplicates.
- [ ] Two phones scan the same ticket offline: after sync one scan is the real check-in and the other is flagged duplicate.
- [ ] Refund a registration: after a sync, the user's ticket says Void and the scanner shows red.
- [ ] A volunteer granted only Football cannot download the Chess manifest (403) and cannot open any other staff page.
- [ ] Manual lookup by name and by short code works offline.
- [ ] The IIM Ranchi POC sees check-in status for Ranchi participants only, read-only.
- [ ] Sign out wipes the manifest; a revoked volunteer's next sync is refused and the manifest is cleared.

**Done when** the gate flow works offline end to end and check-in status is visible to the right roles only.

---

## Step 10: Fixtures, live scores, brackets, medal tally, venue map and certificates

**Goal.** The college-vs-college contest comes alive: managers publish fixtures and scores, everyone sees live results and brackets, the medal tally ranks the colleges, the map shows where to go, and participants download certificates after the event.

```text
You are building step 10 of 11 of the Aarohan26 app. Steps 1-9 are done. Work only on step 10.

Read first:
1. AGENTS.md, .github/copilot-instructions.md, docs/progress.md
2. docs/build-plan.md (sections: Decisions, Roles, Architecture, Data model [Fixture, Result, Certificate, Venue, FestSettings, Checkin], "Step 10")
3. skills/event-app-ux-philosophy/SKILL.md (sections 2 Phases C-D, 3 IA, 4 "Venue map and wayfinding", 7 sports column and "live scores" note, 8)
4. skills/event-app-design-style/SKILL.md (sections 6 "Maps", "Floating Live now", "Group headers", "Chips", "Empty / error states"; section 7 imagery; section 8)
5. skills/event-registration-and-payments/SKILL.md (section 9 last bullet on per-event check-in, section 11 privacy)
6. Ably docs https://ably.com/docs (subscribe-only tokens for guests), S3 presigned URLs https://docs.aws.amazon.com/AmazonS3/latest/userguide/PresignedUrlUploadObject.html

Do this:
- Fixtures: models Fixture and Result (as in docs/build-plan.md). Staff tool at /staff/events/[id]/fixtures for admin and the event's manager: generate a single-elimination bracket (with byes) or a round-robin from the event's CONFIRMED teams (or persons for solo events) with an editable seeding order; edit time, venue and sides; mark a fixture live, enter scores, complete it with a winner; the winner advances into nextFixtureId automatically; postpone/reschedule. Reschedules and postponements notify the affected registrants through the step 8 announcement/notification services. Authz actions with tests: "fixture:edit" and "score:edit" (admin; event_manager for assigned events; nobody else, explicitly NOT college_poc, volunteer or participant), "fixture:read" public. Every score change writes AuditLog.
- Results and medals: managers/admins record final placings per event (rank 1, 2, 3; shared bronze allowed) as a Result; bracket completion can pre-fill it. Medal tally computed per college from Results: gold, silver, bronze counts, ranked by gold then silver then bronze, with a points total from FestSettings.medalPoints as a second view; a team event gives one medal per team. The tally page lists each college, expands to show the events behind each medal, and highlights "my college" (and, for a POC, their own college). College POCs get a "Medal tally" link on their dashboard (replace the step 7 placeholder) and a "Fixtures involving my college" list (read-only, own college highlighted).
- Scores tab (the 4th tab) with a segmented control: Live now, Fixtures (grouped by time, filter by day, sport, venue and "My college"/"My teams"), Brackets (per event, a simple readable bracket tree that scrolls horizontally on phones), Medals. Fixture cards show both sides with college short names, score, status (Live in the live colour, Completed, Upcoming) and "Show on map".
- Live updates: publish score changes through the server to Ably channels (scores:live and scores:event:{id}) after saving to MongoDB. Anyone, including signed-out visitors, may SUBSCRIBE to score channels via a guest token with subscribe-only capability from /api/ably/token. Also poll /api/scores?since= every 15-30 seconds as a fallback and show "Updated 12s ago". Cache fixtures and the tally in IndexedDB so the last known state shows offline with its freshness. Never show "Live" on a fixture that is not live in the database.
- Home: during the live phase show Live scores and the medal tally top 3; in the post phase lead with results, the tally, and "Your certificates". Pre-event: "Fixtures for my teams" once published.
- Venue map (Map tab): a flat, zoomable campus map image (src public/maps/campus.svg placeholder that organisers can replace) with tappable hotspots from Venue.mapPoint (percent coordinates). Controls as glass pills per the design skill: Find (by venue kind: grounds, courts, indoor, medical, food, gates) and Search; legend; selecting a hotspot highlights it and opens a card showing the live and next fixture or event there. Deep link /map?venue=slug (used by events, fixtures and reminders). Use pointer events or a small maintained pinch-zoom library, and say which in the PR. Works offline (image cached at runtime). Keep pinch zoom allowed. Show gates and landmarks by name instead of a fake "you are here".
- Certificates: after an event is marked completed, admin or the event manager can "Issue certificates" for it: participation certificates for registrations that were checked in (step 9), and winner certificates for placings. Generate PDFs on the server with a maintained PDF library (say which), in batches that fit the Amplify request time limit (resume safely, idempotent per user and event), upload to the S3_BUCKET_CERTIFICATES bucket (private, SSE), save a Certificate row with a verifyCode, and notify the user (step 8). Me > Certificates lists them and downloads through a short-lived presigned GET URL. A public /verify/[code] page shows only name, event, rank and date. Template is simple and brand-token based; the organiser can replace it later. Authz: "certificate:issue" for admin and the event's manager; participants read only their own.
- Tests: bracket generation and advancement (powers of two and byes), tally ranking and ties, authz (POC and volunteer cannot edit scores), guest token capability, certificate idempotency, presigned URL ownership.
- Append a Step 10 entry to docs/progress.md.

Constraints: no new roles, no betting or fantasy features, no player statistics beyond scores, no ticket or payment changes. Do not start step 11.

Acceptance criteria: a manager creates a bracket, scores a match and a signed-out phone sees it update live; the medal tally reflects entered results; the map deep links work; certificates download only for their owner; lint, typecheck, test and build pass.
```

**Test before moving on**
- [ ] Generate a bracket for 6 teams (byes are placed correctly) and a round-robin for 4; scoring a match moves the winner into the next round.
- [ ] A signed-out phone sees score changes within seconds; kill the realtime connection and confirm polling still updates with "Updated Xs ago".
- [ ] A volunteer, a POC and a participant all get 403 on score-edit calls; a manager of another event gets 403.
- [ ] Enter results for 3 events: the tally ranks by gold, then silver, then bronze; the points view matches `medalPoints`; the POC's college is highlighted.
- [ ] "Fixtures involving my college" shows only fixtures with that college on a side.
- [ ] Offline, the Scores tab shows the last data with its age; the map image and hotspots still work.
- [ ] `/map?venue=<slug>` highlights the venue from an event page and a push reminder.
- [ ] Issue certificates twice: no duplicates. Another user cannot download your certificate; the verify page shows no phone or email.

**Done when** results flow from scorer to every audience in real time and the post-event pivot on Home is live.

---

## Step 11: AWS Amplify deployment and production hardening

**Goal.** A staging and a production deployment on AWS, scheduled jobs wired, security and privacy hardened, and a rehearsed go-live.

```text
You are building step 11 of 11 of the Aarohan26 app. Work only on step 11: deployment and hardening. Check docs/progress.md for incomplete acceptance criteria from earlier steps; do not assume they are done. Do not add features.

Read first:
1. AGENTS.md, .github/copilot-instructions.md, docs/progress.md
2. docs/build-plan.md (sections: Architecture, Environment variables, Roles, "Step 11")
3. skills/event-registration-and-payments/SKILL.md (sections 6.3, 6.6, 11, 13, 15 "Load and chaos" and "Privacy")
4. skills/event-app-ux-philosophy/SKILL.md (section 6 offline playbook, "Test offline for real")
5. Official docs (read, do not guess): AWS Amplify Hosting SSR support https://docs.aws.amazon.com/amplify/latest/userguide/ssr-amplify-support.html, Amplify environment variables https://docs.aws.amazon.com/amplify/latest/userguide/environment-variables.html, SES production access https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html, S3 presigned URLs, EventBridge Scheduler https://docs.aws.amazon.com/scheduler/latest/UserGuide/what-is-scheduler.html, MongoDB Atlas docs https://www.mongodb.com/docs/atlas/, Razorpay go-live checklist (in the Razorpay docs).

Do this:
- Amplify: add amplify.yml (corepack/pnpm install and build with the Node version in package.json "engines"). Follow the Amplify docs for passing environment variables to the SSR runtime (a known gotcha is that server code may not see Amplify console variables unless they are written into the build environment as the docs describe); note that Amplify reserves env var names starting with "AWS" (that is why the app uses APP_AWS_*; verify in the docs). Production uses the Amplify compute/service role for SES and S3, not access keys: write the minimum IAM policy (ses:SendEmail on the verified identity; s3:GetObject/PutObject on required object prefixes, and s3:DeleteObject only on the uploads prefix needed for ID deletion) into docs/deploy.md. Region ap-south-1 where the service supports it. Two environments: staging (branch "staging", Razorpay Test keys, ALLOW_MOCK_NOW=true) and production (branch "main", Razorpay live keys, ALLOW_MOCK_NOW=false).
- AWS setup guide in docs/deploy.md (commands or console steps, no secrets): SES domain identity with DKIM/SPF and a request for production access (sandbox only sends to verified addresses); two private S3 buckets with Block Public Access, default encryption, CORS only for our origin on the uploads bucket, and a lifecycle rule that deletes ID uploads a set number of days after the fest; Atlas cluster in AWS ap-south-1 with a least-privilege database user, backups enabled (free shared tiers have no backups: use a paid tier for the fest or schedule an export to S3), and the network access decision (Amplify SSR has no fixed egress IP, so document the trade-off: strong credentials + TLS + an allow-list that fits, or a private-connectivity option if your tier supports it; verify current options).
- Scheduled jobs: wire EventBridge Scheduler (or a tiny scheduled Lambda that does an HTTPS POST) to call /api/cron/expire-holds (every minute), /api/cron/reconcile (every 10 minutes), /api/cron/reminders (every minute) and /api/cron/publish-announcements (every minute) with the CRON_SECRET header. Document the exact setup in docs/deploy.md and make every cron route idempotent and safe to overlap.
- Razorpay go-live in docs/deploy.md: swap to live keys, set the production webhook URL and secret, subscribe to the events used in step 5, run the Razorpay go-live checklist, do a real small payment and a real refund, and confirm webhook delivery and reconciliation.
- Security headers in next.config (or middleware): HSTS, X-Content-Type-Options, Referrer-Policy, Permissions-Policy (camera allowed for the scanner), frame-ancestors none, and a Content-Security-Policy that allows only what we use (Razorpay Checkout origins from the Razorpay docs, the Ably endpoints from the Ably docs, our S3 origins for images, own origin). Start in report-only mode on staging, fix violations, then enforce.
- Rate limits (Mongo-backed from step 2, extend): OTP request/verify, checkout, chat post, nudge, upload URL creation, scan sync. Return 429 with Retry-After.
- Authorisation audit: add one test file (tests/authz-matrix.test.ts) that enumerates every API route and server action that returns user data and asserts the allowed and denied roles, with a special section proving college_poc isolation (a POC of college A gets 403/empty for every route when targeting college B, including exports, announcements, chat history, check-in and nudges). Fail the build if a new route is missing from the matrix.
- Privacy and retention: scripts/retention.ts (dry-run by default) that deletes ID uploads, emergency contacts and phone numbers N days after the fest, anonymises chat bodies if configured, and logs counts only. Fill the real /privacy, /terms and /refund-policy pages with the organiser's text (placeholders are fine, but they must exist and be linked from checkout and sign-up). No third-party trackers on checkout pages. Confirm logs never contain OTPs, card or UPI details, tokens or full ID-document keys.
- Observability: structured JSON logs without PII, CloudWatch alarms (5xx rate, webhook non-2xx, reconcile mismatches, cron failures), Atlas alerts (connections, storage, slow queries), an uptime check on /api/health (add it: returns 200 and a DB ping).
- Quality gates: Playwright smoke test for sign-in, browse, register a free event, an offline sweep that hard-loads every route with the network off (per the UX skill), Lighthouse PWA/accessibility run, a load test of the registration-opening moment (for example k6 or Artillery with a few hundred virtual users against staging, not production) proving no oversell and sane latency, and a test on a 360px phone and on slow 3G.
- docs/runbook.md: webhook failing, payment captured but no registration, refund stuck, revoking a role in an emergency, resending OTPs when SES is rate-limited, restoring from a backup, who to call.
- Append a Step 11 entry to docs/progress.md including the go-live checklist with owners and dates.

Constraints: no new features, no schema changes except indexes/TTL. No secrets in the repo, in amplify.yml or in logs. Never run the load test against production or with live Razorpay keys. This prompt prepares infrastructure files and documentation; real AWS and Razorpay account actions are done by the human owner.

Acceptance criteria: staging deploys from the staging branch and passes the smoke test and offline sweep; cron jobs fire; the authz matrix test passes and fails when a route is missing; load test shows no oversold seats; docs/deploy.md and docs/runbook.md exist.
```

**Test before moving on**
- [ ] Staging deploys; sign-in email arrives (SES), upload and certificate URLs work through S3 with no public bucket access.
- [ ] A staging payment in Razorpay Test mode confirms through the production-style webhook URL.
- [ ] Each cron fires on schedule (check CloudWatch logs); calling one without the secret returns 401.
- [ ] Security headers present (check with browser devtools or a header scanner); CSP report-only shows no violations before enforcing.
- [ ] `pnpm test` includes the authz matrix and fails if a new route is not listed.
- [ ] Load test: no oversold seats, errors under your target, Atlas CPU/connections healthy.
- [ ] Restore test: you can restore a backup into a scratch cluster.
- [ ] Go-live rehearsal: a real ₹1-10 payment and refund on production with the live keys, then switch back to normal.
- [ ] Retention script dry-run lists what it would delete and nothing else.

**Done when** staging is signed off, the go-live checklist has owners and dates, and production is deployed from `main` with `ALLOW_MOCK_NOW=false`.

---

## After step 11

Possible follow-ups (not in this plan): split payouts to college clubs, coupons and passes, waitlist, GST invoices, phone/WhatsApp OTP, player stats, sponsor offers, and a public kiosk page per venue. Each should be a new numbered step with its own prompt and test list, written in the same format.

## Keeping this plan current

If a step changes the data model or a role, update this file in the same PR and tell Copilot to re-read it at the start of the next step. The skills in `skills/` remain the source of product and design rules; if a skill changes, run `scripts/sync-skills.sh`.
