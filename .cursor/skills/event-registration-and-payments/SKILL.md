---
name: event-registration-and-payments
description: Use when building accounts, sub-event catalogs, registration, teams, paid tickets or passes, checkout and payments (Razorpay/UPI, Stripe), QR check-in, refunds, or the organiser dashboard for a fest, tech fest, hackathon, sports fest or conference web app, especially in India.
---

# Event app: accounts, registration and payments

A portable playbook for the part of an event app where people sign up for things and pay for them. Plain markdown, tech-stack neutral. It pairs with two sibling guides, `event-app-ux-philosophy` (what screens exist, offline-first, Me tab) and `event-app-design-style` (how it looks), and works alone.

**Provenance, read this first.** The reference app behind the sibling guides (the Devcon event app) did **not** handle payments, prices or registration forms: tickets were sold on a separate site and the app only attached them (email code login, ticket QR under Me, check-in state). Everything below is **designed to fit that app's structure, not copied from it**. Payment-gateway facts are from the vendors' public docs (links in Reference); verify them again before going live, because gateways change.

## 1. Principles

1. **Browsing never needs an account.** Catalog, schedule, prices and rules are public. Ask for login at the moment of "Register", not before.
2. **Collect only what this registration needs, when it needs it.** Student pricing needs college and ID proof; a free quiz needs a name. Never a giant profile form up front.
3. **The server owns money.** The client sends *what* the user wants (item ids, coupon code), never prices or totals. The server computes the total and creates the order.
4. **The gateway's webhook is the source of truth for "paid".** The browser coming back with a success screen is a hint, not proof.
5. **Never double charge, never oversell, never lose a paid registration.** Idempotency, seat holds, reconciliation. Boring and strict beats clever.
6. **A registration is a QR that works offline.** Once confirmed, the ticket opens with no network (see the UX guide, offline and Me tab).
7. **Honest states.** Pending, failed, expired, waitlisted, refunded each have one clear label and a next step. Never show "Registered" until paid (or free and confirmed).
8. **Small data, clear purpose.** Every field has a stated use and a deletion path (section 11).

## 2. Where it lives in the app (IA)

Keep the sibling guide's 5 tabs. Do not add a "Registration" tab; fit into what exists.

| Place | Content |
| --- | --- |
| Home (pre-event) | "Register" call to action, passes teaser, deadline countdown, "My registrations" shortcut after sign-in, waitlist/seat alerts |
| Schedule or Explore tab | The **catalog**: sub-events as cards with price, seats left, solo/team badge, "Register" and the star. Same filters as the schedule (day, category, venue) plus price and eligibility |
| Me tab | Sign in with email code, profile, **My registrations**, **Tickets (QR, offline)**, teams, orders and receipts, cancellation, privacy and delete account |
| Inbox | Payment confirmation, schedule change for registered events, waitlist offers, reminders 10 minutes before starred or registered events |
| Info | Refund policy, terms, contact, GST and organiser details |

Registration is a **sheet or full-screen flow over the current tab**, not a tab. A starred event is a bookmark; a registration is a commitment. Show both distinctly (star vs "Registered" chip in the accent colour; "Pending payment" in the neutral/offline style; "Failed" in the error style).

## 3. Accounts and login

- **Default: email + one-time code**, no passwords, same copy as the UX guide ("Send one-time code"). Code: 6 digits, 10 minutes, single use, rate-limited per email and per IP, max 5 tries, then a cool-down. Resend after 30 s.
- **Optional phone OTP** (SMS or WhatsApp) for fests where phones are the primary identity. Costs money per message and India SMS needs sender and template registration (DLT); prefer email unless needed. Verify a phone only if you will use it (gate contact, urgent changes).
- **Account = one verified contact + a stable user id.** Merge duplicates by verified email. Let a user add a second contact later.
- **Profile fields are progressive.** Store them once, ask only when a sub-event or price tier requires them:
  - Always: name, verified email.
  - On demand: phone, college, course and year, city, gender (only for gender-specific events, say why), t-shirt size, dietary preference, emergency contact (only for stay or sports), ID document.
  - **Student pricing**: college name + one of: college email domain match, ID card photo upload, or organiser approval. Mark the user `student_verified` with a method and date. If ID is needed, say so before checkout, store the file privately, show it only to organisers with the right role, delete it after the event window.
- **Guests**: browse, star, build a draft cart in local storage. On sign-in, merge the local draft and stars into the account (last write wins per item, as in the UX guide).
- **Sessions**: long-lived on phones, easy sign-out, keep local stars on sign-out. Show tickets offline from a local copy even when the session has expired (the QR must not need a live token).
- Organisers sign in with the same email code plus a role (section 10); require a second factor for admins if you can.

## 4. Data model

Entities and key fields. Money is **integer minor units** (paise) plus a currency, never floats. Times are stored in UTC and shown in the **event time zone**.

| Entity | Key fields |
| --- | --- |
| `Event` | id, name, slug, start/end, venue, timezone, currency, status (draft, open, closed, archived), policies (refund text, terms), organiser legal name, GSTIN (if any) |
| `User` | id, email (verified), phone (optional), name, `student_verified` (method, date), created_at, deleted_at |
| `Profile` | user_id, college, course, year, city, gender, size, dietary, emergency contact, id_doc_ref |
| `SubEvent` | id, event_id, title, category, description, rules, venue, `slot` (start, end), price tiers (below), `capacity`, `waitlist_enabled`, `participation` (solo / team with `team_min`, `team_max`), `eligibility` (students only, year, college list, age, gender, open to outsiders), `reg_open_at`, `reg_close_at`, `form_schema`, status, tags |
| `PriceTier` | sub_event_id (or pass_id), label (early bird, regular, late), audience (student, outsider, college-member, alumni), amount, valid_from, valid_to, optional quota ("first 100"), currency |
| `Pass` (bundle) | id, name (all-access, day pass, combo "3 tech events"), price tiers, **inclusion rule**: explicit list, or "any N from this set", or "all events of day X", per-event exclusions, capacity, validity |
| `AddOn` | id, kind (merch, accommodation, food, workshop kit), variants (size, nights), price, stock, per-user limit, requires (a pass or a specific registration) |
| `Coupon` | code, type (percent, flat), value, applies_to (events, passes, add-ons), min cart, per-user limit, total limit, valid window, audience, stackable (default no) |
| `FormField` | key, label, type (text, select, file, checkbox, phone), required, options, validation, visible_if (e.g. team only), `sensitive` flag |
| `Cart` | id, user_id or device_id, items, coupon, expires_at (drafts are free to hold; holds start at checkout) |
| `Order` | id, user_id, **idempotency_key**, lines (snapshot of name, unit price, tax, discounts), subtotal, discount, tax, fees, total, status, gateway, gateway_order_id, expires_at, created_at |
| `Payment` | id, order_id, gateway, gateway_payment_id, method, amount, status, raw event refs, captured_at |
| `Registration` | id, order_id (null if free or comp), user_id, sub_event_id or pass_id, team_id, answers (per `FormField`), status, `qr_token`, checked_in_at, source (self, comp, manual, transfer) |
| `Team` | id, sub_event_id, name, captain_id, `invite_code`, members (user, status invited / joined / paid), locked_at |
| `SeatHold` | id, sub_event_id, count, order_id, expires_at (released by job when expired) |
| `WaitlistEntry` | id, sub_event_id, user_id, position, offered_at, offer_expires_at, status |
| `Refund` | id, payment_id, amount, reason, status, gateway_refund_id, requested_by |
| `Invoice` | id, order_id, number (sequential per financial year), seller details, buyer details, lines, tax split, PDF ref |
| `Checkin` | registration_id, scanned_at, scanner_id, gate, device_id, result, `synced_at` |
| `StaffRole` | user_id, event_id, role, scope (all, or specific sub-events) |
| `AuditLog` | actor, action, entity, before/after, time (every refund, comp, role change, export) |

Rules of thumb: a **pass is its own product** that grants *entitlements* (right to enter sub-events), not a pile of per-event registrations; but still create one `Registration` per entitled sub-event when the user picks it (so capacity, forms and QR work uniformly). Price tiers are **chosen by the server** from audience + date + quota; the user never picks a tier.

## 5. Registration flow (end to end)

1. **Browse catalog.** Cards: title, slot, price (student/outsider shown by who is signed in, else both), seats left ("12 left" when under ~20%), solo/team badge, eligibility chip. Filters: day, category, price, "I can register".
2. **Pick sub-events** (or a pass). A persistent "My selection" bar shows count and running total, labelled "estimate, final price at checkout".
3. **Clash detection.** Compare slots of picks and of existing registrations. Warn, do not forbid ("Robotics (Sat 10:00-12:00) overlaps with Quiz (Sat 11:00-12:00). Keep both?"). Block only if organisers mark the events `exclusive`. Include travel buffer between far venues if you know it.
4. **Eligibility and window checks** on the server (student-only, year, gender, open and close times). Explain failures in plain words with a fix ("Add your college ID to get student pricing").
5. **Team step** (team events only): create a team (name, captain) or join with an **invite code or link**. Enforce `team_min` to `team_max`; members must have accounts (so each gets their own QR); captain can remove or replace before `locked_at`. A member can be in one team per sub-event; clash detection runs per member. Check team size at *checkout* (min) not at creation.
6. **Per-event form.** Render `form_schema`; ask only the missing profile data; save progress locally per field so a dropped connection loses nothing. File uploads go direct to storage with size and type limits.
7. **Cart.** Lines, discounts, add-ons, coupon box, tax line, total. Show what changed since last time (price tier switched, seat gone).
8. **Checkout** (section 6). Free carts skip payment: confirm directly (still hold the seat, still require email verification). Zero-total after coupon also skips the gateway.
9. **Confirmation.** Success screen, inbox message, email receipt, and a **QR per registration** stored locally for offline (Me > Tickets). Add-to-calendar. For a team: each member sees their own QR once paid or covered.
10. **Manage.** Edit answers until the form lock; **transfer** (move a registration to another verified user; issue a new `qr_token`, void the old, log it; allowed until X hours before); **swap** team member; **cancel** per policy (section 8).

Keep every step resumable: leaving and returning restores the cart, team and form from the account or local draft.

## 6. Payments

### 6.1 Gateway-neutral shape
Hide the vendor behind one small interface so Razorpay and Stripe are swappable:

- `createOrder(order) -> { gatewayOrderId, clientParams }`
- `verifyClientResult(payload) -> ok` (a fast hint only)
- `verifyWebhook(rawBody, headers) -> event | reject`
- `fetchPaymentStatus(gatewayOrderId)` (for reconciliation and "did it go through?")
- `refund(paymentId, amount, reason, idempotencyKey)`

Our `Order` state machine (forward-only): `created -> awaiting_payment -> paid -> (partially_refunded | refunded)`, with side exits `failed` (attempt failed, order still open), `expired` (hold timed out), `cancelled`. Never move an order back from `paid`. Store gateway ids and a snapshot of the amounts charged.

### 6.2 Server-side pricing and idempotent orders
- Client sends: item ids, quantities, selected variants, coupon code, team ids. Server recomputes **everything** from the database: tier by audience and date, bundle rules, add-ons, coupon validity, tax, fees, total.
- Create the `Order` with a client-generated **idempotency key** (unique per checkout attempt, reused on retry and double-tap). Same key returns the same order, never a second one. Enforce with a unique DB constraint.
- Create the gateway order **after** the local order and seat holds exist, pass your order id as the gateway's receipt/reference and in notes/metadata, and reuse the same gateway order when the user retries payment. Do not create a new gateway order per click.
- Rounding: compute in paise, round once per line, document where GST and discount are applied, show the same numbers on screen, receipt and invoice.
- Platform or gateway fees: either absorbed or shown as an explicit "convenience fee" line; never hidden. Check what is legal and fair for your fest.

### 6.3 Razorpay (default for India)
Checks against Razorpay's public docs (re-verify at go-live):
- **Methods**: Standard Checkout supports UPI, cards, netbanking, wallets and more, configured from the Dashboard; Razorpay hosts the payment UI (card data never touches your servers).
- **Orders API**: create an order on the server for every payment; `amount` is an integer in the smallest unit (₹299 = `29900`), `currency` (`INR`), optional `receipt` (max 40 chars) and `notes`. Pass the returned `order_id` plus your public key id to Checkout on the client.
- **Checkout result**: success handler returns `razorpay_payment_id`, `razorpay_order_id`, `razorpay_signature`; verify on the server with HMAC-SHA256 of `order_id|payment_id` using the key secret. Treat as a fast UI hint only.
- **Webhooks**: set a webhook secret, verify `X-Razorpay-Signature` as HMAC-SHA256 of the **raw, unparsed request body**; dedupe with the `x-razorpay-event-id` header; do **not** assume event order; reply `2xx` quickly and process in the background. Fulfil on `payment.captured` or `order.paid`; mark an attempt failed on `payment.failed` but keep the order open (a UPI retry can capture later); handle `refund.processed` and `refund.failed`. Subscribe to `payment.authorized` only if you capture manually.
- **Capture**: by default payments auto-capture; an `authorized` payment not captured within the capture window (max 3 days) is auto-refunded. Keep auto-capture on unless you have a reason.
- **Refunds**: only on `captured` payments; full or partial, via the Refunds API or Dashboard.
- **Test**: use Test mode keys and Test mode webhooks on a public staging URL. Run the go-live checklist in the docs.
- Keep key id public, **key secret and webhook secret server-only** in environment variables, never in the repo or the client bundle.
- Split payouts (e.g. each sub-event club gets its own money) need Razorpay's marketplace product and extra onboarding; not covered here. Default: one organiser account, settle to clubs offline.

### 6.4 Stripe (international option)
Use when you sell to non-Indian cards or have a foreign entity. Same interface, different mapping: Checkout Session or PaymentIntent created server-side with an `Idempotency-Key`, amount in minor units, metadata carrying your order id; verify the `Stripe-Signature` header against the raw body with the endpoint secret; fulfil on the paid/succeeded event, not on the redirect; refunds via the Refunds API. UPI is not a Stripe default for Indian merchants; check eligibility. *(Stripe details are from general knowledge and were not re-verified when this skill was written. Check docs.stripe.com.)*

### 6.5 Seat holds, states and expiry
- At checkout start, create `SeatHold`s (count per sub-event, per pass inclusion) with a **timeout of ~10-15 minutes**, longer for UPI-app redirects than for cards. Show a visible countdown.
- Capacity check and hold are one **atomic** DB operation (transaction with row lock or conditional update). Never "read then write".
- Hold released when: payment captured (hold becomes registration), order cancelled, or timeout job runs.
- **Late success after expiry**: if money arrives for an expired hold, try to re-take the seat; if sold out, **auto-refund** (or offer waitlist) and tell the user. Never silently keep money without a registration.
- States shown to users: Pending payment (with time left), Payment failed (retry), Expired (start again), Confirmed, Waitlisted, Refunded.

### 6.6 Webhook as source of truth, and reconciliation
- Webhook handler: verify signature, dedupe by event id, load order by gateway order id, apply a **forward-only** transition inside a transaction, create registrations and QR tokens, enqueue email and inbox message, return `2xx`. Idempotent: running twice changes nothing.
- The success page polls your own `GET /orders/:id` for a few seconds; if still pending after ~10 s, call `fetchPaymentStatus` once, then show "We are confirming your payment, you'll get a message. Do not pay again."
- **Reconciliation job** (every ~10 min during sales, daily after): for orders `awaiting_payment` older than N minutes, fetch status from the gateway and apply it; list gateway captures with no matching paid order and paid orders with no registration; alert organisers. Settlement report vs your orders totals at day end.

### 6.7 Tax, receipts and invoices (India)
- Send a receipt for every payment. Issue a **tax invoice** when GST applies, with sequential invoice numbers per financial year, seller legal name and GSTIN, buyer name, line items, tax split (CGST+SGST or IGST by place of supply), and totals.
- Whether GST applies, at what rate, and who is liable (a college society, a company, a trust) varies by who is organising and what is sold. **Do not hard-code rates or assumptions; ask the organiser's accountant**, and keep rate and HSN/SAC as configurable fields per item. *(Not verified here.)*
- Sponsor invoices and student fest receipts are different documents; keep them separate.

### 6.8 Refunds and cancellation policy
- Publish the policy before payment and link it in checkout: e.g. full refund until X days before, partial until Y, none after; sub-events cancelled by the organiser are always fully refunded; gateway fees may or may not be returned (state which).
- Self-serve "Cancel registration" computes the refund from the policy **on the server**, shows the exact amount, then calls `refund` with an idempotency key. Show status (initiated, processed, failed) from `refund.*` webhooks; tell users banks can take several working days. Refunds go back to the original method.
- Organiser actions: refund whole order or one line, partial refund, cancel a sub-event (bulk refund + announcement). Log all in `AuditLog`. Cancelling a registration inside a pass or bundle should recompute discounts fairly (document the rule).
- Voiding: refunded registration's QR is revoked and fails at the gate.

### 6.9 Team payment
- **Captain pays all** (default, simplest): one order for the team fee; all members get QRs after payment. Quick to build, but social friction.
- **Split**: each member pays their share and the team is `confirmed` only when all slots are paid by the deadline; hold the seat during the window; unpaid members are removed or the team dissolves with refunds. More states, more support. Offer only if your fest needs it.
- Either way: a per-person registration (own QR), a team-level entry (name, leader), and clear copy about who is refunded if the team withdraws.

## 7. Waitlist and capacity

- Capacity is per sub-event (and per pass or add-on stock). Show seats left honestly; never fake scarcity.
- When full and `waitlist_enabled`: "Join waitlist" (free, no payment). When a seat frees up (cancel, hold expiry), offer it to the next entry with a time-limited **offer** (e.g. 2-6 hours, by inbox + email), a fresh hold, and a pay button. If the offer expires, move on.
- Teams on a waitlist wait as a unit.
- Organisers can raise capacity, close registration early, or move people between sub-events; every change is logged and notifies those affected.

## 8. Offline and bad-network behaviour

- **Before payment**: the catalog, cart and drafts work offline. Checkout itself needs a connection; if offline, keep the draft and say "Connect to pay. Your selection is saved."
- **Never double charge**: disable the pay button once tapped; the idempotency key lives in local storage for that attempt; on reload during or after payment, first ask the server "what is the status of my last order?" before offering to pay again. After a payment redirect or UPI app switch returns, show the confirming state, not the pay button.
- **Slow or dropped response** after paying: the webhook still completes the registration; the ticket appears when the app next syncs; send an email as backup.
- **Tickets offline**: after confirmation, store each QR payload and the human-readable details in on-device storage (IndexedDB), render the QR locally, no network calls. Show "Last synced 10:42" and the checked-in state when known.
- **QR token**: opaque, unguessable, signed or looked up server-side; contains no personal data. Large, high-contrast, brightness hint; include a short fallback code ("A7K-92Q") for manual entry.
- **Registrations offline**: Me > Registrations opens from the cache; actions that need the server (cancel, transfer) show "Needs connection".

## 9. Check-in at the gate

- Volunteer scanner mode (a route in the same app, behind the gate-volunteer role) opens the camera, scans the QR, and shows a big **green / amber / red** result with name, event, team and any notes ("T-shirt not collected").
- **Works offline**: before the event (and when online) the scanner downloads a **signed manifest** of valid tokens for the sub-events it covers, with registrant name and status. Scans validate locally, write to a local queue, and **sync later** with retries. Duplicate scan rule: first scan wins; later ones show "already checked in at 10:42, gate 2".
- Conflict handling when two offline devices scan the same QR: both accepted locally, server keeps the earliest `scanned_at` and flags a duplicate; the dashboard shows it.
- Manual fallback: search by name, email, phone or short code; log "manual" with the volunteer id.
- Check-in updates the attendee's ticket ("Checked in") on next sync.
- **Wristband / badge**: day passes and all-access passes often exchange the QR for a wristband (colour per pass type or day). Record `wristband_issued`; optional printed badge (name, college, pass type, QR) from a template; lost-wristband flow needs organiser approval and a log entry.
- Per-sub-event check-in is separate from gate entry (a pass gets you in; a sub-event room scan confirms participation, useful for certificates and prizes).

## 10. Organiser side

- **Roles**: `admin` (everything, money, refunds, exports, roles), `coordinator` (own sub-events: registrations, check-in, announcements, exports without payment details), `gate` (scan only), optional `finance` (read orders, invoices, refunds). Least privilege, scoped per sub-event, every sensitive action in `AuditLog`.
- **Dashboard**: registrations over time, by sub-event vs capacity, revenue (gross, refunds, net, tax), pending/failed payments, waitlist sizes, check-in progress live, top colleges, student vs outsider mix, coupon usage. Show data freshness.
- **Lists and CSV exports**: per sub-event (name, email, phone, college, team, form answers, status, checked-in) with column choice. Exports contain personal data: role-gated, logged, watermark the file name with date and exporter, delete downloads after use.
- **Manual and comp registrations**: add a person (by email) to a sub-event or pass without payment (source `comp`, reason required), or record **cash/offline payment** with a receipt number, still producing a QR and an invoice if needed. Bulk import from CSV with validation and dry run.
- **Refunds and cancellations**: from an order page, full or partial, with reason; bulk refund when a sub-event is cancelled.
- **Announcements**: send to *registrants of a sub-event* (or a pass type, or everyone) as an Inbox message, with optional push/email, test send, publish time. Schedule changes auto-notify registered users. Use the UX guide's announcement pattern.
- **Data fixes**: edit a registration's answers, move between sub-events, transfer, resend confirmation, regenerate QR (voiding the old one).

## 11. Privacy and compliance (India)

*Not legal advice; confirm with a lawyer for your organisation.*
- **DPDP Act 2023 and Rules 2025**: the Rules were notified on 13 Nov 2025 and start in phases; consent-manager provisions apply from 13 Nov 2026, and the main duties for ordinary data fiduciaries (notice, consent, security, breach intimation, erasure, rights, children's data) start on **13 May 2027**. Build to the principles now:
  - **Notice and consent**: at the point of collection, plain language, what data, what for, how to withdraw consent and complain. Unticked checkboxes; separate consent for marketing vs the registration itself.
  - **Purpose limitation and minimal data**: each field has a purpose; do not reuse registrations for sponsor marketing unless the user opted in; share with sponsors only what was consented.
  - **Security**: encrypt in transit and at rest, private storage for ID uploads, role-based access, short retention for logs, breach plan.
  - **Retention and deletion**: delete or anonymise ID cards, phone numbers and answers after the event window and finance retention needs; offer "Delete my account and data" in Me; keep only invoices and records you are legally required to keep.
  - **Minors**: events open to school students (under 18) need verifiable parent or guardian consent under the Act (Rules apply from May 2027); plan the form and the check now.
- **Card data**: you never see, log or store card numbers, CVV, UPI PINs or netbanking credentials. The gateway's hosted checkout handles them, which keeps you at the lightest PCI scope (self-assessment). Do not build your own card form. Do not put payment details in logs, analytics, error trackers or CSV exports; store only gateway ids, last4 and method if given.
- Analytics: no third-party trackers on checkout pages.
- Terms: organiser identity, contact, grievance email, refund policy, event rules and code of conduct linked from checkout.

## 12. What registration looks like per event type

(Recommendations for other event types, not features of the reference app.)

| | College fest (cultural/tech multi-day) | Tech fest | Hackathon | Sports fest | Conference |
| --- | --- | --- | --- | --- | --- |
| Catalog | Many sub-events, mostly small fee or free | Workshops, contests, talks; some paid | One event; tracks and prizes | Sports with categories and brackets | Tickets in tiers; sessions are not registered |
| Unit | Individual and teams | Individual, teams of 2-4 | Team (2-5) with captain | Team with roster, jersey info | Individual, group/corporate tickets |
| Pricing | Pass tiers (day, all-access), per-event fees, student vs outsider, early bird | Per workshop, combo, student discount | Usually free or small fee; deposit refunded on check-in | Per team or per person; category fees | Early bird, regular, student, group, sponsor-paid comps |
| Forms | College, year, ID; per-event extras | College, skills, links | Team, skills, GitHub, consent for IP/rules | Age/gender category, medical/emergency, ID, jersey | Name, company, role, dietary, invoice (GSTIN) |
| Special | Clash detection, accommodation and food add-ons, merch, wristband, sponsor offers | Seat-limited workshops with waitlist | Team formation by invite code, solo-to-team matching, approval/selection step | Eligibility checks, fixtures after registration closes | Invoices with GSTIN, group discounts, badge printing |
| Check-in | Gate wristband + per-event scan | Gate + workshop room scan | Check-in desk + meals/swag scan | Team check-in at ground, ID check | Badge scan per day and per session optionally |
| Watch out | Outsider vs student fraud, queue chaos at gates | Overbooking workshops | No-shows (deposit/approval) | Roster changes and age proof | GST invoices, refund rules, visa letters |

## 13. Anti-patterns

- Trusting the client for price, discount, tier or "paid". Trusting the redirect page instead of the webhook.
- Creating a new gateway order on every click; no idempotency key; no unique constraint.
- Reading seat count then writing (race = oversold). Holds with no expiry job. Keeping money for an expired hold with no registration.
- Marking "Registered" before payment succeeds; hiding failed/pending states.
- Asking for login, a long profile or ID before the user has even picked an event.
- Storing or logging card data; building your own card form; secrets in the client or the repo.
- Hard-coding GST rates, prices or deadlines in code; floats for money; local time zones in storage.
- QR codes that need the network, contain personal data, or never expire after refund/transfer.
- Scanner that needs live internet at the gate; no manual fallback.
- Refund promises not matching the published policy; refunds without audit logs.
- Overcomplicated bundles that no one can price-check. Keep rules few and testable.
- Exports and ID uploads open to everyone; no deletion path.
- Forcing team members to pay or sign up at the captain's whim with no consent and no way out.

## 14. Optional default stack (clearly optional)

Matching the sibling guides: Next.js + Tailwind CSS, a hosted Postgres with transactions and row locks (for capacity and idempotency constraints), a typed ORM, email OTP via an email-sending service, Razorpay Standard Checkout + Orders API with a server route for the webhook (read the raw body before parsing), a background job runner or cron for hold expiry, reconciliation and waitlist offers, object storage with private buckets for ID uploads, IndexedDB (for example via Dexie) for offline tickets and the scan queue, a browser QR scanner library and a QR renderer, a PDF library for invoices. Any stack works if it meets the rules above.

## 15. Build checklist

Accounts
- [ ] Browse, star and draft cart work signed out; email OTP rate-limited; progressive profile; student verification path.
Catalog and rules
- [ ] Sub-events with price tiers, capacity, slot, solo/team, eligibility, window, custom form; passes, add-ons, coupons modelled; clash warnings.
Checkout and payments
- [ ] Server computes every price; idempotent order creation (unique key); seat holds atomic with timeout; countdown shown.
- [ ] Gateway webhook verified on raw body, deduped by event id, order-independent, forward-only; client result treated as a hint.
- [ ] Failed / expired / late-success paths tested (including UPI retry after failure and money after hold expiry).
- [ ] Reconciliation job and day-end settlement check; alerts to organisers.
- [ ] Receipts and tax invoices configured by an accountant; refund policy published and enforced server-side.
- [ ] Test mode end-to-end, then the gateway's go-live checklist; secrets only in server env.
Tickets and gate
- [ ] QR per registration, offline in Me > Tickets, opaque token, revoked on refund/transfer; short code fallback.
- [ ] Scanner works offline with a signed manifest, queues scans, syncs, handles duplicates; manual lookup; wristband flow.
Organiser
- [ ] Roles and audit log; dashboard; CSV exports (role-gated); comp/manual/cash registrations; refunds; announcements to a sub-event's registrants.
Privacy
- [ ] Consent and purpose text at collection; minimal data; deletion path; ID files private and deleted after the event; no card data anywhere; no third-party trackers in checkout.
Load and chaos
- [ ] Load-test the registration opening moment (everyone arrives at once); queue or rate-limit; static catalog cached; tested on slow 3G and on a 360px phone.

## Reference

Written to extend the `event-app-ux-philosophy` and `event-app-design-style` guides (inspired by the Devcon event apps, open source at github.com/efdevcon/monorepo). **The reference app did not implement payments or registration**; this skill's flows, entities and tables are original recommendations. Razorpay facts come from its public docs: Standard Checkout and payment states (razorpay.com/docs/developer-tools/integrations/standard-checkout), Node integration and Orders API (razorpay.com/docs/payments/server-integration/nodejs/payment-gateway/build-integration), webhook validation, idempotency and ordering (razorpay.com/docs/webhooks/validate-test), payments webhook events (razorpay.com/docs/webhooks/payments), capture settings (razorpay.com/docs/payments/payments/capture-settings), refunds API (razorpay.com/docs/api/refunds). Stripe: docs.stripe.com (not re-verified). DPDP Act 2023 and Rules 2025: Gazette notification G.S.R. 843(E), 13 Nov 2025 (egazette.gov.in). Check all vendor and legal facts again before launch; they change.
