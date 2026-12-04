---
name: event-testing-qa
description: Testing and quality gates with Vitest, ESLint, Prettier and TypeScript for this repo. Use whenever writing or changing logic, fixing bugs, adding features, reviewing code, or before declaring a task done, even if the user did not ask for tests.
---

# Testing and QA

## Commands (verify in package.json, use pnpm)
`pnpm lint`, `pnpm typecheck` (or `tsc --noEmit`), `pnpm test` (Vitest), `pnpm build`.

## Definition of done
1. Types pass, lint passes, Prettier formatted.
2. New logic has Vitest tests next to the existing ones in `tests/`.
3. New endpoints extend the authorization matrix tests.
4. UI changes checked at 360px and in dark mode; loading, empty and error states exist.
5. No secrets, no `console.log` leftovers, no unrelated refactors.

## Test priorities
Standings math, status transitions, permissions, date/timezone handling, filter/URL-param parsing.
