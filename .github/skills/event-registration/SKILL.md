---
name: event-registration
description: Participant registration for Aarohan 3.0 - form fields, sport selection rules, validation, fee/GST, duplicate handling, admin export and privacy. Use whenever building or changing the registration form, sign-up flow, payment, participant or team lists, CSV export, confirmation emails, or anything that stores personal data of participants.
---

# Registration

Mirrors the official registration form. Sports and ids come from `event-context/references/sports.json`.

## Fields (all required)
| Field | Rule |
|---|---|
| Name | 2-80 chars, trimmed |
| Roll no | string, 1-30, college-specific format so do not over-validate |
| Phone number | Indian mobile, normalise to 10 digits (strip +91/spaces), `^[6-9]\d{9}$` |
| Mail ID | valid email, lowercased |
| College | enum from `event.json` colleges: IIM Ranchi (host teams also register), IIM BG, IIM Raipur, IIM Guwahati, IIM Sambalpur |
| Gender | enum (match the form's options; confirm list) |
| Participating in | multi-select checkboxes, at least 1, from category ids; creates one registration per selected event |

## Business rules
1. **Gender eligibility enforced server-side:** `(M)` categories require M, `(W)` require W. `open` and `mixed-events` categories (Chess, Lawn Tennis, Table Tennis, Athletics) follow organizer rules; keep them configurable.
2. Fee: Rs 799 per person + GST by default. **Each sport category is a separate event with its own registration record**, and the fee is a per-event config (`feeInr`, `feeUnit: per-person | per-team`) so it can change without code changes. Compute amounts on the server; never trust a client-sent amount. GST rate is config, not a constant. Keep the pricing function isolated and tested. Payment itself: see `event-payments`.
3. Duplicates: unique on (email) and warn on phone reuse; submitting again updates the pending registration rather than creating another.
4. Registration closes by config date/flag; the API rejects after close.
5. Statuses: `draft -> submitted -> paid -> confirmed` (+ `cancelled`).
6. Event formats differ (see `format` in sports.json): `team-roster` (squad list, captain, min/max players), `team-boards` (chess: ordered boards), `team-rubbers` (lawn/table tennis: singles/doubles slots), `individual-draw` (badminton), `track-field` (athletics: choose track/field items). The form shows format-specific fields only after the event is chosen; limits are per-event config. Team grouping and captain assignment can also be done by event admins.
7. Not-yet-fixed rules (team size, deadlines, caps) default to empty/unlimited with a visible "TBA" note; do not invent them.

## UX
- Multi-step on mobile: Details -> Sports -> Review & pay. Sticky progress, autosave draft locally, inline validation, clear error text.
- Sports step shows only categories matching the chosen gender; selected sports shown as chips with the running fee.
- Success screen: summary, registration id, contacts, add-to-calendar for 25-27 Dec.

## Privacy and security
Phone, email and roll no are personal data: never shown publicly, never in logs, exported only by organizer/admin, minimum retention. Rate-limit and add bot protection to the submit endpoint. Check with the college whether data protection rules (India's DPDP Act 2023) require a consent line and notice, and add it.

## Tests
Validation per field, gender eligibility matrix, fee calculation, duplicate handling, closed-registration rejection, permission checks on export.
