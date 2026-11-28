# Aarohan26

Aarohan26 is the web app for a sports fest between the eastern IIMs (seeded: IIM Ranchi, IIM Calcutta, IIM Bodh Gaya, IIM Sambalpur, IIM Shillong; the college list is configurable). People browse events, register for solo or team events (paying a per-event fee where there is one), follow fixtures, live scores and the medal tally, chat, and check in with a QR code. The look and UX are inspired by the Devcon event app, through the skills below. The focus is the attendee experience before and during the event.

## Build the app by following the plan

**Follow `docs/build-plan.md` step by step. Implement only the step you were asked to do; do not implement future steps.** Leave a `// TODO(step N)` where a later step needs a hook. Read `docs/progress.md` first to see what already exists, and append an entry when a step is done. The plan has 11 steps: scaffold, auth and profiles, events catalog, registration and teams, Razorpay, schedule views, roles and dashboards, chat and push, QR check-in, scores and medals and certificates, then AWS deployment and hardening.

## Locked stack

- Next.js App Router + TypeScript (strict) + Tailwind CSS + shadcn/ui, installable PWA. Package manager: **pnpm**.
- Backend: the same Next.js app (route handlers and server actions), hosted on **AWS Amplify**.
- Database: **MongoDB Atlas** (AWS ap-south-1) with **Mongoose** models and **zod** validation.
- Auth: **Auth.js** with email one-time codes sent through **AWS SES**.
- Payments: **Razorpay** (server-computed prices, webhooks are the source of truth).
- Chat and live updates: **Ably** (server publishes, clients subscribe with short-lived tokens).
- Files: **S3** (ID uploads, certificates), private, presigned URLs.
- Offline: IndexedDB (Dexie) and a service worker that precaches only the app shell.

## Roles

| Role | Scope |
| --- | --- |
| `participant` | Default for every account. Browse, follow, register, pay, own team, own tickets. |
| `volunteer` | Scan QR codes for the events in their grant. No payments, no registrant lists, no exports. |
| `event_manager` | Only their assigned events: registrations, rosters, fixtures, scores, check-in, announcements, chat moderation. No finances or roles. |
| `college_poc` | One or more per college, assigned by an admin. Scope is **their own college only**: see its participants, registrations, teams, payment status, check-in status, schedule and fixtures involving it, and the medal tally; export their college's CSV; receive college-targeted announcements; use the POC and organisers chat channel; nudge their teams; approve or reject rosters only for events where the per-event "college approval" toggle is on. Cannot edit events, fixtures or scores, and cannot see other colleges' data, gateway ids, ID uploads or emergency contacts. |
| `admin` | Everything: roles, finances, refunds, exports, events and colleges, audit log. |

Roles live on the user as grants (`roles: [{ role, eventIds?, collegeId?, ... }]`). `src/lib/authz.ts` is the only place roles are interpreted. Always check permissions on the server and read the grant from the database. A college POC's scope comes from their own grant, never from a request parameter.

## Rules that apply to every change

- Money is integer paise. Times are stored in UTC and shown in `Asia/Kolkata`. The server decides prices, roles and scope.
- Validate every input with zod. Never log secrets, OTPs, card data or ID-document contents. Secrets only in env (see `.env.example`).
- A payment counts only when the Razorpay webhook says so. Use the official Razorpay, Ably, Auth.js, SES and S3 docs linked in `docs/build-plan.md`; do not guess API details.
- Collect only the profile data a registration needs, when it needs it.

## Before you plan or build

- Before planning product, information architecture, or user flows, read `skills/event-app-ux-philosophy/SKILL.md`.
- Before building accounts, registration, sub-event pricing, checkout, payments, QR check-in or the organiser dashboard, read `skills/event-registration-and-payments/SKILL.md`.
- Before any visual work (colours, typography, layout, components, motion), read `skills/event-app-design-style/SKILL.md`.
- Re-theme the starter violet accent (`#7235ed`) to Aarohan26's brand colour. Keep the one-accent structure: one saturated brand colour for actions, pastels for categories. (Until the brand colour is final, use a placeholder defined in one tokens block.)

`skills/` holds the canonical copies of those guides. If you edit a skill, run `scripts/sync-skills.sh` so the copies under `.claude/skills`, `.agents/skills`, and `.cursor/skills` stay in sync.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
