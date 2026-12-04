---
name: event-ai-assistant
description: OPTIONAL. Guidelines for adding an AI "Ask the event" assistant using TanStack AI. Use only when the user asks for chat, AI assistant, recommendations or natural-language queries over schedule and scores. Do not use if no AI feature is requested.
---

# AI Assistant (optional)

Before writing code, load the TanStack AI guidance: `node_modules/@tanstack/ai/skills/ai-core/SKILL.md` (installed via `npx @tanstack/intent@latest install`). Follow it for API details; this file only adds project rules.

## Project rules
- Answers about fixtures, scores and venues must come from **tools** that query our own data layer, not model memory.
- Tools run with the caller's permissions (`event-roles-auth`). The assistant can never write scores or change data.
- Streaming endpoint is a Next.js route handler; rate-limit per user/IP; cap tokens per request.
- Provider keys only in env vars. Add a kill switch env flag.
- Show "AI-generated, check official schedule" on answers; link to the source match/page.
- Add tests with the model mocked.
