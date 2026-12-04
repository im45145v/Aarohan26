---
name: event-context
description: Facts about Aarohan 3.0 - the Inter-IIM sports fest hosted by IIM Ranchi - including dates, venue, sports list, participating colleges, fee and contacts. Use whenever writing copy, seeding data, building the home, sports, venue, contact or registration pages, or when any detail about the event is needed. Never invent event facts; use this file.
---

# Aarohan 3.0 context (source: official brochure and registration form)

- **Event:** Aarohan 3.0, the Inter-IIM Sports Fest, third edition. Host rotates each year (IIM Sambalpur last year, IIM Ranchi in 2026).
- **Dates:** 25, 26, 27 December 2026 (three days). Timezone Asia/Kolkata.
- **Venue:** Khelgaon Sports Complex, Ranchi (hosted by IIM Ranchi Sports Committee).
- **Tagline:** "Three Days. One Arena. Endless Glory."
- **Participating colleges on the registration form:** IIM BG, IIM Raipur, IIM Guwahati, IIM Sambalpur (see open questions about IIM Ranchi as host).
- **Fee:** Rs 799 per person + GST.
- **Contacts, handle:** in `references/event.json`. Treat only what is in that file as official.
- **Sports (10 groups, 15 registration categories):** `references/sports.json`.

## Rules
1. Copy tone is bold and short, following the tagline style.
2. Don't invent schedule times, prize money, rules, accommodation, or sponsors. If missing, render a "To be announced" state and flag it.
3. The brochure has typos (numbering "06" twice, "Regritration", email domain). Use the cleaned forms in `event.json` and keep a `needsConfirmation` flag where noted.

## Data policy (important)
- Anything not yet decided (schedule times, rules, prizes, accommodation, team lists, results) is **empty with a "To be announced" state** in production code paths.
- Dummy data is allowed only in the demo seed (`scripts/` demo fixtures), every record flagged `isDemo: true`, isolated from real data, and never shown when `NEXT_PUBLIC_DEMO=false`. Dummy names must be obviously fake (e.g. "Demo Team A"); never real people, real phone numbers or emails.
- Each sport category is a **separate event**, with its own registration window, fee, format, fixtures, standings and admins.
