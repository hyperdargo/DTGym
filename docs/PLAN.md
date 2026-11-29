# Gym Platform — Sections 23–33 Implementation Plan

Context: `G:\Gym App` was empty, so the project owner chose to build from scratch.
Stack (agreed): TypeScript npm-workspaces monorepo.

| Path | What |
|---|---|
| `apps/backend` | Node 24 + Fastify 5, zod validation, Prisma (PostgreSQL) schema + repositories; in-memory repositories for tests/dev |
| `apps/web` | Member website (React + Vite) |
| `apps/admin` | Admin dashboard (React + Vite) |
| `packages/shared` | Shared zod schemas / API types |
| `apps/android` | Native Kotlin + Jetpack Compose + Media3 (MediaSessionService) |
| `scripts/` | `probe-iapi.mjs` (live endpoint probe), `secret-scan.mjs` (acceptance 10) |

## Ground rules
- `IAPI_API_KEY` is read **only** from the backend process env. No client ever receives it,
  the base URL, or any provider credential. All AI calls are server-side.
- The admin "API key" field is write-only. For the iAPI provider it shows
  "managed by server environment"; extra providers' keys are stored AES-256-GCM-encrypted
  with `SECRETS_ENCRYPTION_KEY` and never returned by any endpoint.
- Nothing is claimed about the provider that has not been observed. Discovery results,
  health and "model updated" states only come from real provider responses.
- AI recommendations are proposals. Plans change only after member/trainer approval.
- YouTube: official IFrame embed / IFrame Player API only; Data API only on backend.
  No download, no ad blocking/skipping, no player modification.

## Phases
1. **Core** – env config, auth (JWT, scrypt), roles (SUPER_ADMIN, GYM_ADMIN, TRAINER, MEMBER),
   gyms (tenancy), member profile, exercises, weekly plans, workout sessions. Minimal by design.
2. **AI provider + model management (24, 25, 32)** – OpenAI-compatible client (timeouts,
   retries, SSE streaming), provider config per gym, discovery via `/models` with manual-list
   fallback, health checks, activation policy, fallback model, history + rollback, usage
   limits/counters, response cache, error log, admin endpoints.
3. **Coach (23)** – consent-gated minimal context builder, "what to train today" from
   schedule, workout summaries from records, motivation engine with safety filter + quiet
   hours + frequency caps, recommendation proposals with approval, pain/injury referral,
   weekly/monthly progress (recorded vs estimate), chat with history/streaming/deletion.
4. **Media + music (26, 27, 29, 30)** – YouTube video/playlist registry, Data API metadata
   cache, availability handling, quota tracking, exercise demos; gym audio library
   (MP3/AAC/FLAC/OGG, size limits), playlists, favorites, recents, categories, search,
   per-workout-day playlists, workout music preference, offline download authorization.
5. **Web + admin UIs (31)** – navigation, coach chat, motivation, exercise video, music player
   + floating mini-player persisted across routes, AI management dashboard.
6. **Android (28, 31)** – Compose app, bottom nav + AI Coach entry, Media3 ExoPlayer in a
   foreground `MediaSessionService`, notification/lock-screen controls, audio focus,
   becoming-noisy, headset/Bluetooth buttons via MediaSession, offline library downloads,
   YouTube via official IFrame Player in a WebView (foreground only).
7. **Acceptance** – automated tests for 1–6, 9, 10; documented device steps for 7–8.
