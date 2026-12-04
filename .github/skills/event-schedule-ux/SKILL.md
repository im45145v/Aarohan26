---
name: event-schedule-ux
description: UX and functionality patterns for the event schedule, match list, fixtures, favorites, personal agenda, filters, search, calendar export and detail pages, inspired by the Devcon app. Use whenever building or changing schedule, fixtures, "my schedule", team/player/venue pages, filtering, search, or navigation, even if the user only says "add a page" or "improve the UX".
---

# Schedule and Browse UX

## Core patterns (Devcon-style)
- **Bottom tab bar** on mobile (Home, Schedule, Scores, My Event, More); sidebar or top nav on desktop. Keep the tab bar in one shared layout.
- **Schedule list**: grouped by day, then time slot; sticky day header; day switcher as horizontal chips.
- **Filters**: sport, college, ground/court, status (upcoming / live / finished), category (Men / Women / Team event). Filters are multi-select, shown as chips, and stored in the URL search params so views are shareable and back-button safe.
- **Search**: instant, matches teams, players, sports, venues. Debounce 200ms; show recent searches.
- **Favorites / My Schedule**: star a match, team or sport. Personal agenda view lists favorites by time and flags clashes. Works logged-out via local storage, syncs on login.
- **Detail pages**: match, team, player, venue. Always show time, venue, status, and a clear back action.
- **Calendar export**: per-match and full-agenda `.ics` download plus "add to Google Calendar" link.
- **Share**: native share sheet with a deep link.

## States (never skip)
Loading skeletons matching final layout, empty state with a helpful action, error with retry, offline banner.

## Rules
- The schedule has exactly three days (25, 26, 27 Dec 2026) at Khelgaon Sports Complex; day chips are Day 1/2/3 with the date. Times display in Asia/Kolkata and are stored as UTC ISO strings.
- Pagination or virtualization beyond ~100 rows.
- All lists are keyboard navigable; filter chips have accessible names.
- Do not copy Devcon branding or assets; reuse the interaction patterns only.

## Brand tie-in
Use `event-design-system` for all visuals: charcoal ground, Anton uppercase day headers, gold only on results, LIVE badge may use the full motion ribbon.
