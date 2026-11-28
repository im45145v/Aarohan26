---
name: event-app-ux-philosophy
description: Use when planning the product, information architecture, user flows or feature set of an event web app (conference, tech fest, college fest, sports fest, hackathon), especially the pre-event and during-event experience: schedule, personal plan, announcements, map, tickets, offline, coordination.
---

# Event app: UX, philosophy and product thinking

A portable playbook for building the app attendees keep open all day at an event. Plain markdown, tech-stack neutral. It pairs with a separate visual-style guide, but works alone.

## 1. The philosophy: what "handy" means

A great event app is not a brochure and not a social network. It is **the attendee's pocket control panel for one specific few days**. It optimises for these, in this order:

1. **Answer "what now, what next, where?" in under 3 seconds**, standing up, one hand, bad signal.
2. **Work offline and on bad networks as the default, not an edge case.** Venues have saturated Wi-Fi and weak mobile data. The schedule, the map, the ticket and the inbox must open with no connection.
3. **Be personal without an account.** The core personal feature (starring what you want to see) works instantly, locally, signed out. Accounts only add sync, tickets and posting.
4. **Be the single, trusted channel from organisers to attendees.** One inbox for announcements and reminders. Change the schedule once, everywhere updates. Never make people check email, chat and a PDF.
5. **Stay quiet until invited.** No permission prompts on first launch, no pop-ups, no nagging. Ask for notifications once the user has shown they care (they starred sessions).
6. **Be fast to feel fast.** Tabs switch instantly, details open in place, tapped controls react on touch-down, lists render progressively.
7. **Respect attendees' data and time.** Light login (email code), clear ownership copy, no forced profile. Do not collect what you will not use.
8. **Be honest about uncertainty.** Say "Content subject to change" while the programme settles, show data freshness when offline, never fake live data.
9. **Stay useful after the event.** The app does not die at closing: pivot Home to recordings, photos, results and thanks.

The product test: *a first-time attendee, arriving late to a crowded entrance with 12% battery, should find their ticket, the next session they starred and the way to it, without logging in and without internet.*

## 2. The event lifecycle and what Home should show

Home is a **state machine keyed off the event clock**, not a static page. Same tabs in every phase; the *top of Home* and the default focus change.

Provenance: Phase B and D describe what the reference app actually showed (Phase B from its Home source just before the event, Phase D from its live post-event Home). Phase A and the day-of Home ordering (Phase C) are **recommendations** for other events; the reference app kept the same Home stack during the event, kept the ticket on the Me tab, and relied on its schedule tab, inbox and push for live coordination.

### Phase A: Before the schedule is published (teaser)
- Home: event name, dates, venue, countdown, "Get notified" / install call to action, key links (tickets, travel, FAQ).
- Schedule tab: "Schedule coming [date]" with a notify toggle. Do not ship empty tabs; hide what has no content.

### Phase B: Pre-event (schedule live, event not started): the main focus
Goal: convert curiosity into **a saved plan, an installed app, notifications on, and a ticket ready offline**.
Home, top to bottom:
1. Greeting row (can rotate local-language hellos) with Sign in or the unread bell.
2. **Install nudge** (browser only, dismissible, remembered; desktop shows a QR to open on phone). Once installed and signed in, the same slot asks for notifications.
3. **Featured / highlights** carousel (organiser-curated: opening ceremony, keynote, "plan your visit", travel guide).
4. **Announcements preview** with "View all".
5. **Secondary programme teasers** (community hubs, side events, workshops).
6. **Plan helper**: e.g. "Get a draft schedule from your assistant", a prompt the attendee opens in their own AI tool, answered with a link that previews and applies picks in one tap.
7. **Event information**: essentials card (address, gates, hours, Wi-Fi, support link, "Found a bug? Send feedback") and collapsible guides (venue and facilities, community, safety and conduct, legal).
Plus: a slim "Beta / subject to change" strip on schedule and speakers until the programme is final. Let attendees star sessions already, because the plan is the reason to come back.

### Phase C: Doors-open eve and day-of: coordination
Goal: **zero friction between intent and arrival.**
- Home leads with: **ticket access** (shortcut, works offline), **what's live now** and **my next starred session**, then the latest announcements, then the map shortcut.
- The schedule opens on today, scrolled to now; past items collapse; a floating "Live now" button re-centres. Timeline view shows rooms by time.
- Reminders 10 minutes before each starred item (inbox card and, if allowed, push) with a "Show on map" button.
- Session page near start time: livestream and live transcript appear about 10 minutes before and stay 10 minutes after, then retreat.
- Urgent organiser messages (schedule change, weather, gate change) arrive as push and pin to the top of Home.
- Wi-Fi details, help desk, first aid and the code of conduct are one tap away.
- Venue displays: a kiosk page per room showing live and next sessions and an announcements ticker.

### Phase D: Post-event
- Home leads with **"Rewatch" / recordings / results / photos / certificates / thank-you and feedback**, then the same stack. Starred sessions power a personalised "your recordings" link.
- Keep the schedule readable and linkable for a long time; link old session codes to archive pages (redirects) so shared links never die.
- Turn off live-only UI (Live now, reminders, check-in), keep tickets and perks history.

Drive all phases from a **mockable clock** (a URL parameter such as `?mockNow=2026-11-04T05:30:00Z`) so designers and QA can see every state without waiting.

## 3. Information architecture

Five bottom tabs on phone (the reference pattern), the same set in a top bar on desktop:

| Tab | Purpose | Notes |
| --- | --- | --- |
| Home | state-aware dashboard (section 2) | the only screen that changes by phase |
| Schedule | the programme: list and timeline, filters, My Plan | days as tabs, "All" tab |
| People (Speakers) | speakers, teams, mentors, performers | search, A-Z rail, featured first |
| Map | venue wayfinding | find, search, floors, live session per room |
| Me | account, ticket, plan sync, notification settings, install | sign-in lives here |

The **inbox/notifications** is not a tab on phone: it is the bell in the header (with unread count) plus a preview on Home; on desktop it is a sixth link. Everything else (a session, a speaker, an announcement, a map area, a room screen) is a **detail view that opens in place** over its tab, with the back arrow returning to the same scroll position.

Rules:
- Max 5 tabs. Tabs are **persistent**: switching never reloads or loses scroll or filters.
- Every item has a **real, shareable URL** (session, speaker, area, plan link) with a good social preview card.
- Deep links (from announcements, QR codes, push) can set day, room, filter and map highlight through URL parameters.
- Terminology: pick short human names ("Interested" or "My Plan", not "Favourites / Bookmarks / Saved / Attending" at once) and use them everywhere.

## 4. Core flows

**Discover sessions.** Schedule opens on the right day (today during the event, first day before). List grouped by start time ("10:00 - 5 sessions"). Cards show time, speakers, place, category colour. Toggle Tracks (official) and Community (side programme). Toggle List and Timeline (rooms by time, zoom 1x/2x, "now" line). Filters: category, format, location, topic, expertise; search by title, speaker, tag; applied filters appear as a removable status bar. Empty results state offers "Reset filters".

**Build a personal schedule.** One tap on the star on any card or detail page toggles "Interested". Instant, local, works offline; the header pill shows the count and a "+1" pulse. "My Plan" toggle filters the schedule to starred items. Detail page offers Calendar (downloads an .ics), Share, and Interested. Conflicts (overlapping starred items) are shown, not blocked. Plans can be imported from a link (`?add=A,B&remove=C`) with a preview and one-tap apply; never apply automatically.

**Announcements and notifications.** One inbox, grouped Today / Yesterday / older, unread dots, kinds (announcement, session reminder). Opt-in via two independent switches: *Announcements* (default on once permission is granted) and *Session reminders* (opt-in). Never prompt on launch. Offer the notification ask (a) after 3 or more stars with a short pause, installed app only, as a bottom sheet explaining reminders, and (b) as a dismissible card on Home. "Not now" is not "never": keep a one-line nudge in My Plan.

**Venue map and wayfinding.** Tap a place or a session's location to open the map on the right floor with that area highlighted. Find by category (Stages, Rooms, Community, Sponsors, Food, Washrooms, Co-work, Check-in, Fun, Other); Search by name; floor selector; legend; the area card shows what is live there now. Include entrances, gates and "you are here" only if you can do it reliably; otherwise show gates and landmarks by name.

**Tickets and check-in.** Ticket lives under Me (and as a Home shortcut on day-of). Sign in with the **ticket email** via a one-time code; or attach a ticket by uploading a screenshot, wallet pass or PDF (decode on the device). The ticket card shows a large QR and works offline; show "Checked in" after the scan; perks and merch collected status below. Guests without a ticket can still use Plan and notifications with any email.

**Side events and community content.** Treat them as a *second programme in the same schedule* (own toggle, visually distinct tiles), not a separate app. Let community organisers feed a sheet or form; the app reads it. Keep them out of official-only features like recordings or Q&A when they do not apply.

**Networking (keep it light).** The reference app has no chat or social feed (none found in its code): networking happens in person and in community hubs, and Home links the official Telegram group. If you add networking, make it opt-in, use short-lived profiles and QR contact swap, and never block core features behind it.

**Live Q&A and interaction.** Per-session "Ask a question" (the reference app limits asking to ticket holders and hands off to a dedicated Q&A tool that shows live questions inside the app); require login only for asking and voting, never for reading.

**Offline and installable (PWA).** See section 6. Show an orange "Offline" pill with data freshness; mutations (stars) queue and sync later.

**Low-friction login.** Email + one-time code, no password; sign-in is optional and sits under Me; explain the benefit in one sentence ("Use your ticket email to add your tickets, sync your plan and get notifications") and ownership ("You retain full ownership over your data"). After sign-out, keep local stars on the device. On first sign-in, merge local stars into the account (last write wins per item).

## 5. Coordination features for organisers

The organiser's console is as important as the attendee UI. Minimum viable:
- **Announcements editor**: title, body, optional link/deep link, **send time**, visible flag, **push flag**, test-send to team devices. A shared spreadsheet or Notion/Airtable database plus a scheduled job is enough for a first version; add a "Publish now" button that clears caches.
- **Schedule source of truth** outside the app (Pretalx, Sessionize, a sheet). A webhook or scheduled sync updates the app bundle. The app polls a tiny **version number** and only downloads the bundle when it changed.
- **Live updates**: when a session moves, the card shows the new time/room immediately (the reference app syncs its schedule from the programme tool). Recommended: starred attendees also get a push ("Moved: X now 14:30 in Hall B"); the reference app used manual announcements for this. Keep a visible "Updated" marker for a while.
- **Featured curation**: organisers flag featured sessions and speakers; the flag drives the orange "Featured" tag and the Home carousel.
- **Staged release**: feature flags per device so the team can test unreleased features (e.g. map) in production, with a "coming soon" card for everyone else.
- **Room screens**: public kiosk pages per room (now, next, announcements ticker).
- **Ops view**: delivery counts for each push, last sync time, upcoming scheduled announcements, a feedback inbox with device info and the mocked time.
- **Analytics** that answer product questions (most viewed sessions, installs, sign-ins, stars per day); privacy-friendly, no PII.
- **Moderation and safety**: code of conduct, report channel, emergency contacts, first aid location, all offline.

## 6. Offline-first and PWA playbook (technical guardrails)

- Treat the catalogue (sessions, speakers, rooms, event info) as **one versioned bundle** stored in IndexedDB; check a tiny version endpoint on open; download only on change. (Reference numbers: 650 sessions and 729 speakers = about 1 MB raw, 0.3 MB compressed; unchanged reopen = one 50-byte request.)
- Precache only the **app shell** (a handful of routes and chrome assets). Do not precache every session page: sequential precaching of hundreds of pages makes install slow and delays activation. Warm images and data at runtime instead, a few at a time.
- Open any detail URL offline: the service worker answers detail paths with the tab shell and the app renders from local data.
- Cache images from your own storage with CORS headers; never hotlink; always show a placeholder instead of a broken image and retry on reconnect.
- Offer **Add to Home Screen** early and explain the benefit (schedule, ticket and notifications offline). iOS push needs the installed app: say so.
- Personalised manifest or install bridge: make sure installing from inside a signed-in browser keeps the user signed in.
- Update flow: new service worker waits for a quiet moment (or shows a small "Update" toast); never reload under someone's thumb during a session.
- Test **offline for real**: hard-load every route with the network off, in a script, before each release.
- Network calls for user actions (auth, sync) must fail softly with a clear message such as "needs a connection".

## 7. Adapting per event type

| | Conference | Tech fest | College fest | Sports fest | Hackathon |
| --- | --- | --- | --- | --- | --- |
| Primary object | Session in a room | Event/competition/workshop in a venue | Event, stage show, stall, competition | Match/fixture, heat, result | Phase, workshop, deadline, team |
| Hero on Home pre-event | Featured keynotes + plan helper | Flagship events + registration status | Headline acts, lineup poster, passes | Fixtures for my teams, schedule by sport | Theme, tracks, prizes, apply/register, team finder |
| Hero day-of | Live now, next starred, ticket | Live now by venue, my registrations, queue/slot times | Stage "now playing", food and stall map, passes | **Live scores**, next match, bracket | Clock/countdown, submission checklist, mentor help, judging schedule |
| "Star" means | Interested in session | Registered or interested | Interested; reminders for shows | Follow team or sport | Save workshop; join team |
| Map | Floors, stages, hubs | Buildings, labs, labs by department | Campus, stages, food courts | Grounds, courts, entry gates, medical | Rooms, desks, mentor table, food |
| Special modules | Q&A, recordings, hubs | Registration and QR check-in, certificates | Wristband/pass, **volunteer** and stall pages, sponsor offers | Standings, brackets, live results, fan polls | Team formation, submissions link, mentor requests, judging rubric, leaderboard |
| Announcements | Schedule changes | Event delays, results | Lineup changes, safety, lost and found | Weather, venue change, result updates | Deadlines, mentor hours, food drops |
| Categories (colours) | Tracks | Departments or domains | Clubs/categories (cultural, technical, sports) | Sports or teams | Tracks, sponsor challenges |
| Offline emphasis | Tickets, schedule, map | Registration QR, schedule | Pass, map | Fixtures, map, ticket | Schedule, rules, submission instructions |

Common additions: **registration/QR check-in** for fests, **live scores** for sports (needs a lightweight real-time channel; poll every 15-30s with a visible "updated 12s ago"), **team and mentor tools** for hackathons, **sponsor offers and passes** for college fests.

## 8. Anti-patterns

- Forcing login or a profile before showing the schedule.
- Prompting for notifications on first launch, or twice in a session.
- A hamburger menu hiding the five main destinations on phones.
- A Home that looks the same on day 0 and on day 2.
- Splitting official and side events into separate apps or unlabeled mixes.
- Precaching everything and making install take minutes; or caching nothing and failing offline.
- Cached "live" claims without time ("Live" on a session that ended).
- Showing times in the viewer's time zone instead of the event's.
- Hotlinking images from third-party CDNs; expiring image URLs.
- Raw error messages and blank screens instead of states with an action.
- Auto-applying imported plans or links without a preview.
- Chat/social features that nobody will moderate.
- Hiding the organiser tooling: if announcing a change takes more than a minute, it will not happen during the event.
- Shipping a heavy 3D map without a flat fallback for low-end phones; consider a simple zoomable image with hotspots first.

## 9. Content and tone

Short, warm, practical copy; address the attendee directly. Buttons say what happens ("Install app", "Send one-time code", "Show on map", "Browse the recordings"). Welcome moments can nod to the host culture (a rotating local-language greeting). Announcements: title carries the news, body says what to do and where, one link. Always give a way to report a bug.

## 10. Build checklist

Product
- [ ] Event clock drives Home per phase (teaser, pre-event, day-of, post-event); mock clock works.
- [ ] 5 tabs max; persistent panes; shareable URLs for every item; deep link parameters.
- [ ] Schedule: list + timeline, day tabs, filters, search, past items collapsed, Live now.
- [ ] Interested/My Plan: local-first, offline, optional sync, count in header, calendar export, share.
- [ ] Inbox: unread, grouped by day, reminders 10 minutes before starred items, push opt-in after investment.
- [ ] Map: find by category, deep link from session location, live session per area.
- [ ] Ticket: QR offline, attach by upload, checked-in state.
- [ ] Event information: gates, hours, Wi-Fi, help, safety, FAQ, legal, feedback link.
- [ ] Post-event pivot ready (recordings or results).
Organisers
- [ ] Announcement authoring with send time, push flag, test send, publish-now.
- [ ] Schedule sync with version probe; changes propagate to starred users.
- [ ] Feature flags, ops view, analytics, feedback inbox, room screens (if relevant).
Technical
- [ ] Offline sweep test passes on every route; install is light; images cached with fallbacks.
- [ ] Event time zone used for all times; accessibility pass (reduced motion, contrast, focus, 44px targets).
- [ ] Privacy copy, minimal data, easy sign-out.

## Reference

Inspired by the Devcon event apps (app.devcon.org, Ethereum Foundation), open source at github.com/efdevcon/monorepo (`event-app` for Devcon 8, Mumbai, Nov 2026; `devcon-app` for Devcon SEA, Bangkok 2024). Facts quoted above (offline bundle sizes, 10-minute reminder and live windows, notification opt-in rules, five-tab IA, ticket attach flows, Notion-driven announcements, Pretalx schedule sync, 3D map categories) come from that repo's docs and code and from the public announcements. Rows in the event-type table and sections on live scores, hackathon, college and sports modules are recommendations for other event types, not features of the reference app. Do not reuse the reference app's name, logos or art.
