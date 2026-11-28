# Aarohan26

This repo holds the starting rules and the build plan for the Aarohan26 event web app (a sports fest between the eastern IIMs): three portable agent skills that describe how the app should work, how it should look and how registration and payments work, plus a step-by-step GitHub Copilot build plan, laid out so Grok Bot, Cursor, GitHub Copilot, OpenAI Codex, and Claude Code can all find them. Build it by following `docs/build-plan.md`, one step at a time; see `docs/progress.md` for what exists and how to run it (`pnpm install`, copy `.env.example` to `.env.local`, `pnpm dev`). The focus is the attendee experience before and during the event.

## Folder map

| Path | Who reads it |
| --- | --- |
| `skills/<name>/SKILL.md` | Canonical copies. Point any tool here. |
| `docs/build-plan.md` | The 11-step build plan with copy-paste Copilot prompts, data model, roles and env vars. |
| `docs/progress.md` | Created in step 1. Short log of what each step built. |
| `.env.example` | Every environment variable the app needs (no real values). |
| `AGENTS.md` | Codex, Cursor, Copilot, and Grok Bot cloud agents. Stack, roles and rules. |
| `CLAUDE.md` | Claude Code (imports `AGENTS.md`). |
| `.claude/skills/<name>/SKILL.md` | Claude Code project skills. |
| `.agents/skills/<name>/SKILL.md` | OpenAI Codex project skills. Cursor also discovers this folder. |
| `.cursor/skills/<name>/SKILL.md` | Cursor / Grok Bot project skills. |
| `.cursor/rules/event-app-skills.mdc` | Cursor rule that points agents at the three skills when building UI or product. |
| `.github/copilot-instructions.md` | GitHub Copilot. Stack, roles, rules and skill pointers. |
| `scripts/sync-skills.sh` | Copies canonical skills into the tool-specific folders. |

The three skills are `event-app-ux-philosophy` (product, information architecture, flows), `event-app-design-style` (colours, type, layout, components, motion) and `event-registration-and-payments` (accounts, sub-event catalog, registration, checkout and payments, QR check-in, organiser dashboard).

## Building the app with Copilot

Open `docs/build-plan.md`. For each step, start a new Copilot agent session on a new branch, paste that step's prompt, review, run its checklist, commit, then move on. Do not skip ahead. Roles: participant, volunteer, event manager, college POC and admin.

### Fixture demo

For an isolated local demo, use a local MongoDB database whose name ends in `_demo`:

```sh
MONGODB_DB=aarohan_demo pnpm seed
MONGODB_DB=aarohan_demo pnpm seed:demo
MONGODB_DB=aarohan_demo pnpm dev
```

Set `MONGODB_URI` to a local MongoDB server and configure the fest dates as usual.
The demo adds a clearly labelled, closed Cricket Men event with six example teams,
two byes, semifinals and a final. Its scores and advancement can be exercised
through the staff fixture workspace. It does not create real registrations or
payments. Existing demo fixtures are not overwritten on rerun; an incomplete
bracket requires manual inspection. Never use the demo database for real data.

## How to use the skills

1. Before planning product, IA, or flows, read `skills/event-app-ux-philosophy/SKILL.md`.
2. Before any visual work, read `skills/event-app-design-style/SKILL.md`.
3. Swap the starter violet accent (`#7235ed`) for Aarohan26's brand colour, and keep the one-accent structure.

You can also attach or invoke the skills directly in the tool you are using:

- **Claude Code** picks up `.claude/skills/` automatically. `CLAUDE.md` tells it to follow `AGENTS.md`.
- **OpenAI Codex** reads `AGENTS.md` and project skills in `.agents/skills/`.
- **Cursor** and **Grok Bot** in Cursor read `AGENTS.md`, discover skills in `.cursor/skills/` (and, for compatibility, `.agents/skills` and `.claude/skills`), and can apply `.cursor/rules/event-app-skills.mdc`.
- **GitHub Copilot** follows `.github/copilot-instructions.md` and, in supported agent modes, `AGENTS.md`.

## Editing the skills

`skills/` holds the canonical copies. After you edit a skill there, re-copy it to `.claude/skills`, `.agents/skills`, and `.cursor/skills` so the copies do not drift. The easiest way is:

```bash
./scripts/sync-skills.sh
```

Do not edit only a tool-specific copy.

## Credit

The skills are inspired by studying the [Devcon event app](https://app.devcon.org/) and its public source in [efdevcon/monorepo](https://github.com/efdevcon/monorepo) (licensed under [GPL-3.0](https://github.com/efdevcon/monorepo/blob/main/LICENSE)). They are original guides, not a copy of that codebase.
