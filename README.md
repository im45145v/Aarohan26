# Event app skills pack

1. Copy `skills/`, `agents/`, `scripts/sync-skills.sh` into the repo root.
   Your repo already has a `skills/` folder: MERGE, do not overwrite. Keep your existing files if they cover the same topic.
2. Paste `AGENTS.snippet.md` into `AGENTS.md`, and add `@AGENTS.md` (or the same section) to `CLAUDE.md`.
3. Run `bash scripts/sync-skills.sh`, then commit.
4. Palette, typography, sports and event facts are already filled in.

| Tool | Reads from |
|---|---|
| Claude Code | `.claude/skills/`, `.claude/agents/`, `CLAUDE.md` |
| GitHub Copilot | `.github/skills/`, `.github/agents/*.agent.md`, `.github/copilot-instructions.md` |
| Codex | `AGENTS.md`, `.agents/skills/` |
| Cursor | `.cursor/rules/*.mdc`, `AGENTS.md` |

## Local demo data

The demo seed refuses to run against production, remote MongoDB, or a database
name that does not end in `_demo`.

```bash
MONGODB_URI=mongodb://127.0.0.1:27017 \
MONGODB_DB=aarohan26_demo \
pnpm seed:demo
```

The command seeds the catalog plus fake `.invalid` users, registrations, teams,
tickets, and a cricket bracket. It is rerunnable. The seeded identities are
clearly named `Demo ...` and do not have passwords; sign in through the normal
OTP flow only if you provide a local development mail endpoint.
