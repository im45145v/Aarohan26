# GitHub Copilot instructions

This repository is the Aarohan26 app: a sports fest web app for the eastern IIMs (seeded: IIM Ranchi, IIM Calcutta, IIM Bodh Gaya, IIM Sambalpur, IIM Shillong; the list is configurable). People browse events, register for solo or team events with per-event fees, follow fixtures, live scores and the medal tally, chat, and check in with a QR code. Pre-event and during-event use are the focus. The design and UX are inspired by the Devcon event app, via the skills below.

**Follow `docs/build-plan.md` step by step. Do only the step you were asked to do; do not implement future steps.** Read `docs/progress.md` first and append an entry when you finish a step. Leave `// TODO(step N)` for later hooks.

## Locked stack

Next.js App Router + TypeScript (strict) + Tailwind + shadcn/ui, installable PWA, pnpm. Backend is the same Next.js app (route handlers and server actions) on AWS Amplify. MongoDB Atlas (AWS ap-south-1) with Mongoose and zod. Auth.js with email one-time codes through AWS SES. Razorpay for payments (webhook is the source of truth). Ably for chat and live updates. S3 for ID uploads and certificates. IndexedDB (Dexie) for offline data.

## Roles

`participant` (default), `volunteer` (scan only), `event_manager` (assigned events only), `college_poc` (one or more per college, assigned by admin; own college only: read participants, teams, payment and check-in status, fixtures, medal tally, export CSV, college announcements, POC chat channel, nudges, and roster approval only on events with the college-approval toggle; cannot edit events, scores or other colleges' data), and `admin` (everything). Grants are stored on the user (`roles[]` with `eventIds` or `collegeId`). Interpret roles only in `src/lib/authz.ts`, check on the server, read grants from the database, and never take a POC's college from the request.

## Rules

- Money is integer paise; times are stored in UTC and shown in `Asia/Kolkata`; the server computes prices.
- Validate inputs with zod; never log secrets, OTPs, card data or ID contents; secrets only in env (`.env.example`).
- Use official docs for Razorpay, Ably, Auth.js, SES and S3; do not guess API details.

## Skills

When planning product, information architecture, or user flows, follow `skills/event-app-ux-philosophy/SKILL.md`.
When building accounts, registration, pricing, checkout, payments or check-in, follow `skills/event-registration-and-payments/SKILL.md`.

When doing any visual work (colours, typography, layout, components, motion), follow `skills/event-app-design-style/SKILL.md`.

Re-theme the starter violet accent (`#7235ed`) to Aarohan26's brand colour. Keep one saturated accent for actions and pastels for categories.

`skills/` is canonical. If a skill changes, the same file should also be updated in `.claude/skills`, `.agents/skills`, and `.cursor/skills` (or run `scripts/sync-skills.sh`).
