<!-- intent-skills:start -->
# TanStack Intent - before editing files, run the matching guidance command.
tanstackIntent:
  - id: "@tanstack/ai#ai-core"
    run: "pnpm exec intent load @tanstack/ai#ai-core"
    for: "Entry point for TanStack AI skills. Routes to chat-experience, tool-calling, media-generation, structured-outputs, adapter-configuration, ag-ui-protocol, middleware, locks, custom-backend-integration, and debug-logging, plus the skills shipped by companion packages (@tanstack/ai-persistence, @tanstack/ai-code-mode), and computer use (@tanstack/ai-computer-use). Use chat() not streamText(), openaiText() not createOpenAI(), toServerSentEventsResponse() not manual SSE, middleware hooks not onEnd callbacks."
  - id: "@tanstack/ai#ai-core/adapter-configuration"
    run: "pnpm exec intent load @tanstack/ai#ai-core/adapter-configuration"
    for: "Provider adapter selection and configuration: openaiText, anthropicText, geminiText, ollamaText, grokText, groqText, openRouterText, bedrockText, byteplusText, openaiCompatible. Per-model type safety with modelOptions, reasoning/thinking configuration, runtime adapter switching, extendAdapter() for custom models, createModel(). Generic OpenAI-compatible providers (DeepSeek, Together, Fireworks, etc.) via openaiCompatible({ baseURL, apiKey, models }) from @tanstack/ai-openai/compatible. API key env vars: OPENAI_API_KEY, ANTHROPIC_API_KEY, GOOGLE_API_KEY/GEMINI_API_KEY, XAI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY, OLLAMA_HOST, BEDROCK_API_KEY (or AWS_BEARER_TOKEN_BEDROCK). BytePlus needs TWO keys: ARK_API_KEY (ModelArk — chat/video/image) and BYTEPLUS_VOICE_API_KEY (Seed Speech — TTS/transcription); neither is a fallback for the other."
  - id: "@tanstack/ai#ai-core/ag-ui-protocol"
    run: "pnpm exec intent load @tanstack/ai#ai-core/ag-ui-protocol"
    for: "Server-side AG-UI streaming protocol implementation: StreamChunk event types (RUN_STARTED, TEXT_MESSAGE_START/CONTENT/END, TOOL_CALL_START/ARGS/END, RUN_FINISHED, RUN_ERROR, REASONING_*, STATE_SNAPSHOT/DELTA, CUSTOM), toServerSentEventsStream() for SSE format, toHttpStream() for NDJSON format. For backends serving AG-UI events without client packages."
  - id: "@tanstack/ai#ai-core/chat-experience"
    run: "pnpm exec intent load @tanstack/ai#ai-core/chat-experience"
    for: "End-to-end chat implementation: server endpoint with chat() and toServerSentEventsResponse(), client-side useChat hook with fetchServerSentEvents(), message rendering with UIMessage parts, multimodal content, thinking/reasoning display. Covers streaming states, connection adapters, and message format conversions. NOT Vercel AI SDK — uses chat() not streamText()."
  - id: "@tanstack/ai#ai-core/client-persistence"
    run: "pnpm exec intent load @tanstack/ai#ai-core/client-persistence"
    for: "Browser chat persistence on useChat / ChatClient: localStoragePersistence, sessionStoragePersistence, indexedDBPersistence. Client-authoritative (adapter, full transcript) vs server-authoritative (persistence: true, no client cache). Reload restore, pending interrupts, mid-stream rejoin with delivery durability. Use for SPA reload durability — NOT server history alone. Also covers generation hooks (useGenerateImage etc.), which take only the server-driven mode: persistence: true hydrates the last generation for the (REQUIRED) threadId from the server on mount and repaints status/result/error, nothing is cached in the browser. No extra package: the adapters ship in the framework packages."
  - id: "@tanstack/ai#ai-core/custom-backend-integration"
    run: "pnpm exec intent load @tanstack/ai#ai-core/custom-backend-integration"
    for: "Connect useChat to a non-TanStack-AI backend through custom connection adapters. ConnectConnectionAdapter (single async iterable) vs SubscribeConnectionAdapter (separate subscribe/send). Customize fetchServerSentEvents() and fetchHttpStream() with auth headers, custom URLs, and request options. Import from framework package, not @tanstack/ai-client."
  - id: "@tanstack/ai#ai-core/debug-logging"
    run: "pnpm exec intent load @tanstack/ai#ai-core/debug-logging"
    for: "Pluggable, category-toggleable debug logging for TanStack AI activities. Toggle with `debug: true | false | DebugConfig` on chat(), summarize(), generateImage(), generateSpeech(), generateTranscription(), generateVideo(). Categories: request, provider, output, middleware, tools, agentLoop, config, errors. Pipe into pino/winston/etc via `debug: { logger }`. Errors log by default even when `debug` is omitted; silence with `debug: false`."
  - id: "@tanstack/ai#ai-core/locks"
    run: "pnpm exec intent load @tanstack/ai#ai-core/locks"
    for: "LockStore, InMemoryLockStore, LocksCapability and withLocks for multi-instance coordination in TanStack AI. Ships in @tanstack/ai — NOT in @tanstack/ai-persistence. Separate from AIPersistence state stores — not a stores key, not composable. InMemoryLockStore vs a distributed (e.g. Cloudflare Durable Object) lock, lease recovery, AbortSignal in critical sections. Use when sandbox or other middleware needs cross-worker mutual exclusion — NOT for storing messages/runs (use withPersistence)."
  - id: "@tanstack/ai#ai-core/media-generation"
    run: "pnpm exec intent load @tanstack/ai#ai-core/media-generation"
    for: "Image, audio, video, speech (TTS), and transcription generation using activity-specific adapters: generateImage() with openaiImage/geminiImage/byteplusImage, generateAudio() with geminiAudio/falAudio, generateVideo() with async polling (openaiVideo/geminiVideo/grokVideo/falVideo/byteplusVideo/openRouterVideo, per-model typed durations), generateSpeech() with openaiSpeech/byteplusSpeech/elevenlabsSpeech/cartesiaSpeech, generateTranscription() with openaiTranscription/byteplusTranscription/cartesiaTranscription, generateVoice() with elevenlabsVoiceDesign (create a voice, then speak with it). React hooks: useGenerateImage, useGenerateAudio, useGenerateSpeech, useTranscription, useGenerateVideo. TanStack Start server function integration with toServerSentEventsResponse."
  - id: "@tanstack/ai#ai-core/middleware"
    run: "pnpm exec intent load @tanstack/ai#ai-core/middleware"
    for: "Chat lifecycle middleware hooks: onConfig, onStart, onChunk, onBeforeToolCall, onAfterToolCall, onUsage, onFinish, onAbort, onError. Use for analytics, event firing, tool caching (toolCacheMiddleware), logging, and tracing. Middleware array in chat() config, left-to-right execution order. NOT onEnd/onFinish callbacks on chat() — use middleware."
  - id: "@tanstack/ai#ai-core/structured-outputs"
    run: "pnpm exec intent load @tanstack/ai#ai-core/structured-outputs"
    for: "Type-safe JSON schema responses from LLMs using outputSchema on chat() and useChat(). Supports Zod, ArkType, and Valibot schemas. The adapter handles provider-specific strategies transparently — never configure structured output at the provider level. Pass stream:true alongside outputSchema for incremental JSON deltas + a completed typed object via the `structured-output.complete` event. Each successfully completed structured-output run adds a typed `StructuredOutputPart` to message history. partial/final derive from the most recent structured-output part after the latest user message. convertSchemaToJsonSchema() for manual schema conversion."
  - id: "@tanstack/ai#ai-core/tool-calling"
    run: "pnpm exec intent load @tanstack/ai#ai-core/tool-calling"
    for: "Isomorphic tool system: toolDefinition() with Zod schemas, .server() and .client() implementations, passing tools to both chat() on server and useChat/clientTools on client, tool approval flows with needsApproval and bound interrupts (resolveInterrupt), generic middleware interrupts with defineInterrupt(), lazy tool discovery with lazy:true, rendering ToolCallPart and ToolResultPart in UI."
<!-- intent-skills:end -->

# Aarohan26

Aarohan26 is the web app for a sports fest between the eastern IIMs (seeded: IIM Ranchi, IIM Calcutta, IIM Bodh Gaya, IIM Sambalpur, IIM Shillong; the college list is configurable). People browse events, register for solo or team events (paying a per-event fee where there is one), follow fixtures, live scores and the medal tally, chat, and check in with a QR code. The look and UX are inspired by the Devcon event app, through the skills below. The focus is the attendee experience before and during the event.

## Build the app by following the plan

**Follow `docs/build-plan.md` step by step. Implement only the step you were asked to do; do not implement future steps.** Leave a `// TODO(step N)` where a later step needs a hook. Read `docs/progress.md` first to see what already exists, and append an entry when a step is done. The plan has 11 steps: scaffold, auth and profiles, events catalog, registration and teams, Razorpay, schedule views, roles and dashboards, chat and push, QR check-in, scores and medals and certificates, then AWS deployment and hardening.

## Locked stack

- Next.js App Router + TypeScript (strict) + Tailwind CSS + shadcn/ui, installable PWA. Package manager: **pnpm**.
- Backend: the same Next.js app (route handlers and server actions), hosted on **AWS Amplify**.
- Database: **MongoDB Atlas** (AWS ap-south-1) with **Mongoose** models and **zod** validation.
- Auth: **Auth.js** with email one-time codes sent through **AWS SES**.
- Payments: **Razorpay** (server-computed prices, webhooks are the source of truth).
- Chat and live updates: **Ably** (server publishes, clients subscribe with short-lived tokens).
- Files: **S3** (ID uploads, certificates), private, presigned URLs.
- Offline: IndexedDB (Dexie) and a service worker that precaches only the app shell.

## Roles

| Role | Scope |
| --- | --- |
| `participant` | Default for every account. Browse, follow, register, pay, own team, own tickets. |
| `volunteer` | Scan QR codes for the events in their grant. No payments, no registrant lists, no exports. |
| `event_manager` | Only their assigned events: registrations, rosters, fixtures, scores, check-in, announcements, chat moderation. No finances or roles. |
| `college_poc` | One or more per college, assigned by an admin. Scope is **their own college only**: see its participants, registrations, teams, payment status, check-in status, schedule and fixtures involving it, and the medal tally; export their college's CSV; receive college-targeted announcements; use the POC and organisers chat channel; nudge their teams; approve or reject rosters only for events where the per-event "college approval" toggle is on. Cannot edit events, fixtures or scores, and cannot see other colleges' data, gateway ids, ID uploads or emergency contacts. |
| `admin` | Everything: roles, finances, refunds, exports, events and colleges, audit log. |

Roles live on the user as grants (`roles: [{ role, eventIds?, collegeId?, ... }]`). `src/lib/authz.ts` is the only place roles are interpreted. Always check permissions on the server and read the grant from the database. A college POC's scope comes from their own grant, never from a request parameter.

## Rules that apply to every change

- Money is integer paise. Times are stored in UTC and shown in `Asia/Kolkata`. The server decides prices, roles and scope.
- Validate every input with zod. Never log secrets, OTPs, card data or ID-document contents. Secrets only in env (see `.env.example`).
- A payment counts only when the Razorpay webhook says so. Use the official Razorpay, Ably, Auth.js, SES and S3 docs linked in `docs/build-plan.md`; do not guess API details.
- Collect only the profile data a registration needs, when it needs it.

## Before you plan or build

- Before planning product, information architecture, or user flows, read `skills/event-app-ux-philosophy/SKILL.md`.
- Before building accounts, registration, sub-event pricing, checkout, payments, QR check-in or the organiser dashboard, read `skills/event-registration-and-payments/SKILL.md`.
- Before any visual work (colours, typography, layout, components, motion), read `skills/event-app-design-style/SKILL.md`.
- Re-theme the starter violet accent (`#7235ed`) to Aarohan26's brand colour. Keep the one-accent structure: one saturated brand colour for actions, pastels for categories. (Until the brand colour is final, use a placeholder defined in one tokens block.)

`skills/` holds the canonical copies of those guides. If you edit a skill, run `scripts/sync-skills.sh` so the copies under `.claude/skills`, `.agents/skills`, and `.cursor/skills` stay in sync.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
