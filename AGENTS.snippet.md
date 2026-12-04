## Aarohan 3.0 skills
Skills live in `skills/<name>/SKILL.md` (single source of truth). Read the relevant one before working. Never invent event facts.
- Event facts, sports list, dates, fee, contacts: `skills/event-context`
- UI, brand, colors, fonts: `skills/event-design-system` (dark-first; Anton uppercase headlines, Montserrat text)
- Schedule, filters, favorites, detail pages: `skills/event-schedule-ux`
- Registration form, fee, validation, exports: `skills/event-registration`
- Payments (provider-agnostic, Razorpay/UPI later): `skills/event-payments`
- Scores, fixtures, standings, DB models: `skills/event-scores-live`
- Auth, scoped roles, multi-admin controls, endpoints: `skills/event-roles-auth`
- PWA, performance, a11y, Amplify: `skills/event-pwa-mobile`
- Tests and done-criteria: `skills/event-testing-qa`
- AI assistant (only if requested): `skills/event-ai-assistant`
Rules: each sport category is a separate event; undecided data stays empty/TBA; dummy data only in the flagged demo seed. Subagents (ux-builder, backend-scores, admin-builder, reviewer) are in `agents/`. After editing skills run `bash scripts/sync-skills.sh`.
