---
name: event-scores-live
description: Data model, retrieval and live display rules for scores, fixtures, standings, brackets and tournament results (cricket demo fixtures and other sports). Use whenever touching score retrieval, match status, standings, points tables, brackets, home scores, demo fixtures, polling or realtime updates, or Prisma/DB/Drizzle models for matches and results.
---

# Scores, Fixtures and Standings

## Model (adapt to the existing schema, do not duplicate it)
Sport, Tournament, Team, Player, Venue, Match (teams, venue, startsAt UTC, status), Result/ScoreEvent, Standing. Check `src/` and `tests/` for the current models first and extend them.

## Match status
`scheduled -> live -> finished` plus `postponed` and `cancelled`. Status transitions are validated server-side; only authorized roles change them (see `event-roles-auth`).

## Sport-specific scoring
Keep scoring in per-sport modules behind one interface (`formatScore`, `computeStanding`). Sports in this event: see `event-context/references/sports.json` (cricket, football, futsal, basketball, volleyball, throwball, badminton, table tennis, lawn tennis, chess, athletics). Cricket needs runs/wickets/overs and NRR; chess/TT/lawn tennis are team events made of multiple boards/rubbers; athletics uses heats and times rather than scores. Do not hardcode any sport into shared components.

## Live updates
- Start with polling (10-30s while a match is live, back off when finished), use SWR/React Query style caching. Move to SSE/WebSocket only if needed.
- UI never shows stale data silently: show "updated Xs ago" and a refresh affordance.
- Demo/fixture data must be isolated from real data and clearly flagged (the repo already has isolated demo fixtures; keep that separation).

## Tests
Add Vitest tests for: standings calculation, tie-breakers, status transitions, bracket advancement.

## Event formats (each sport category is its own event)
Each event has a `format` from `event-context/references/sports.json`, and the UI and scoring module are chosen by it:
- `team-roster`: head-to-head matches with a running score (cricket, football, futsal, basketball, volleyball, throwball).
- `team-boards`: one team match made of ordered boards (chess); team result = aggregate of board results.
- `team-rubbers`: a tie made of rubbers/slots (lawn tennis, table tennis); tie result = rubbers won.
- `individual-draw`: singles/doubles draw or bracket (badminton).
- `track-field`: heats, times/distances, rankings (athletics).
Stage structure is also configurable per event: league, knockout, or league+knockout. Standings and tie-breakers are per-event config. When fixtures or results do not exist yet, render empty/TBA states; dummy data only in the flagged demo seed (see `event-context`).
