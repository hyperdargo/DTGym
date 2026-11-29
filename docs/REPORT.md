# DTGym release (2026-11-29)

## What changed
- **Landing page.** A public page at `/` (signed in: `/welcome`) with about, features, coach, the Android app and community sections. It has ten original effects:
  - liquid cursor reveal
  - 3D flythrough
  - click/drag momentum
  - particle disintegration
  - genie scroll
  - 3D phone flip
  - hyperspace footer
  - clip-path reveal
  - cylinder carousel
  - agentic build

  Every effect has a static fallback for reduced motion or missing WebGL. WebGL contexts are created only while their section is near the viewport and are released afterwards, so at most 2 are live.
- **Coach day swaps.** The member writes something like "only 3 chest, 3 shoulder on Sunday". The coach then proposes a one-day workout from the gym library and keeps the trainer's sets where they exist. It applies only after one tap, and the trainer's plan is never edited.
- **Wellness.** Water tracking with reminders (browser notifications; Android local alarms that work offline), a gym check-in timer, a streak that respects rest days, and body weight with BMI.
- **Videos per muscle part.** 17 parts. Trainer-curated clips come first (YouTube Shorts accepted), then a cached, quota-aware Data API search on the backend. The upper chest default is `R2ANv-6JG3A`.
- **Branding.** DTGym name and an original D/T plate logo on the site, admin and Android adaptive icon, plus a DTEmpire Discord watermark.
- **Ops.**
  - The code is on GitHub at `hyperdargo/DTGym` and the server deploys from git (`deploy/deploy.sh`).
  - Secrets and data live in `~/dtgym-data`.
  - Postgres is backed up nightly (`gym-backup.timer`, newest 7 kept).
  - The APK is served at `/downloads/DTGym.apk`.

## Verified
- **Automated tests:**
  - backend 87 (coverage gate passes)
  - ui-core 8
  - web 3 (new landing fallback test)
  - admin 3
  - secret scanner 2
  - Android JVM 20 (new: water schedule, wellness parsing against the live response shapes)
- **Landing page in headless Edge (hardware GPU):**
  - every effect renders at 1440×900 and at 390×844 with touch emulation, with no console errors and no horizontal overflow;
  - with reduced motion: 0 WebGL contexts and every fallback is shown.
- **Live server (LAN and the tunnel):**
  - `/`, `/login`, `/admin/` and `/api/health` respond;
  - `/downloads/DTGym.apk` returns 2.6 MB with the APK MIME type; unknown files and path traversal return 404;
  - the member API answers water, visits, parts and the upper-chest video;
  - the coach turned the exact sentence above into a "Chest & Shoulders (your pick)" proposal for Sunday, which was then dismissed so no test data was left.
- **Release APK:** signed (v2, `CN=DTGym`), label DTGym, version 1.0.0. The secret scan is clean across both bundles, the APKs and client sources. The live server secrets were checked against every tracked file before pushing: 0 matches.

## Not verified
- **Physical devices:** nothing has been run on a real phone yet (see `MANUAL_TESTS.md` L1–L4, A1–A5).
- **Edge reloads:** headless SwiftShader Edge on the dev machine reloaded the page mid-scroll. That machine has an injected anti-fingerprinting script. The hardware-GPU runs did not reload.
- **YouTube search:** off until `YOUTUBE_API_KEY` is set. Curated clips and the gym library still work.
- **Reinstall needed:** the APK is signed with a new release key (`~/.android/dtgym-release.jks` on the build PC, not in the repo; back it up). Any earlier debug install must be uninstalled first.

---

# Sections 23–33: status report (2026-11-28)

## What works (automated tests passing)

| Area | Tests | Result |
|---|---|---|
| Backend (Fastify + zod; in-memory store) | 74 vitest | All pass. Coverage: 88.8% statements, 75.2% branches, 88.3% functions, 94.2% lines. The 80% gate passes. |
| Backend live iAPI | 4 vitest (`IAPI_LIVE=1`) | All pass against `route.ankitgupta.com.np` (see `IAPI_PROBE.md`) |
| `packages/ui-core` (queue, YouTube IFrame API loader/errors) | 8 | Pass |
| Member web (workout-music integration) | 2 | Pass |
| Admin (AI Management page, write-only key handling) | 3 | Pass |
| Secret scanner | 2 node:test | Pass |
| Android JVM (SSE parser, offline cleanup policy, queue persistence, YouTube embed sanitising) | 10 JUnit | Pass. `assembleDebug` builds `app-debug.apk`. |
| Acceptance 10 scan | `npm run scan:secrets` | Clean across both web bundles, client source and the debug APK |

### Acceptance coverage

| # | Scenario | How it's covered |
|---|---|---|
| 1 | "What should I train today?" | Automated (`acceptance.test.ts`). The answer comes from the assigned schedule, not the model. |
| 2 | Workout summary from real records | Automated, including the template fallback when AI is down |
| 3 | Model discovery, key never exposed | Automated, and verified live (103 models) |
| 4 | Active model unavailable → fallback | Automated, and verified live (real 404 `model_not_found`) |
| 5 | Trainer assigns a YouTube demo | Backend automated. Device check: `MANUAL_TESTS.md` 5.1. |
| 6 | Member adds a YouTube playlist | Backend automated. Device check: 6.1. |
| 7 | Android background playback | Manual steps in `MANUAL_TESTS.md` (7.1–7.10). JVM tests cover queue persistence and resumption. |
| 8 | Offline playback | Manual steps (8.1–8.7). JVM tests cover the cleanup and size-cap policy. |
| 9 | Workout start offers the selected playlist | Automated on the backend and web |
| 10 | No secrets in web bundles or APK | Automated scanner. Run it on every build. |

### Android implementation (section 28)
- **Playback service:** `PlaybackService` is a Media3 `MediaSessionService` with an `ExoPlayer`. It has:
  - foreground service type `mediaPlayback`;
  - audio focus;
  - becoming-noisy pause;
  - a network wake lock;
  - a session activity;
  - `onTaskRemoved` that keeps playing.
- **Resumption:** `onPlaybackResumption` rebuilds the queue from a persisted snapshot. It re-signs stream URLs, which expire after 6 h, or uses the offline file when one exists.
- **Controls:** notification, lock-screen and headset/Bluetooth controls come from the MediaSession.
- **UI connection:** the UI only holds a `MediaController`, so changing screens never stops playback.
- **Offline storage:** only gym-library tracks can be downloaded. Files go to app-private storage through a `.part` temp file and show download progress. Download grants are recorded and released on the server. There is a storage usage view, auto-cleanup by unplayed days (setting on Profile), and a 2 GB cap.
- **YouTube:** the official embed runs in a WebView and pauses when the app goes to the background. It is never downloaded or played in the background.
- **Navigation:** bottom navigation is Home / Workouts / Exercises / Music / Profile. An **AI Coach** button opens a streaming chat. A persistent mini-player sits above the navigation.

## What was verified live against iAPI
- **Endpoints:**
  - `GET /models` (103 models) and `GET /models/{id}`;
  - chat completions with usage;
  - SSE streaming ending in `[DONE]`;
  - 404 `model_not_found` for unknown models.
- **Backend gateway against the real provider:**
  - complete and stream;
  - fallback on a real 404;
  - activation refused after a failing test (ASR model);
  - a healthy health check.
- **Hermes is a routing "combo" model.** The served model differs from the requested one (`beam-free` was observed), so both are logged.
- **Bug found live and fixed.** Hermes spends output budget on reasoning, so `max_tokens: 16` returned empty content. The model test now uses 256 tokens.

## Not verified or not built
- **Postgres:** the automated tests still use the in-memory store. On 2026-11-28 the Prisma store was deployed against PostgreSQL 17 on the home server (`prisma db push`, 22 tables). A manual smoke test passed: seeding, login, member and admin reads, starting a workout, a coach chat reply and creating a user. Accounts survived a backend restart. There is no automated test against Postgres yet.
- **YouTube Data API v3:** not verified live, because no `YOUTUBE_API_KEY` was available. Only the oEmbed fallback and fakes are tested. Quota tracking (stop at 90%) is unit-tested only.
- **Android YouTube embed origin:** the WebView uses base URL `https://localhost`. YouTube's embed-referrer checks (errors 152/153) need checking on a device. If embeds are refused, serve the embed page from the backend's HTTPS origin.
- **Android on device:** acceptance 7 and 8 have not been run on hardware yet. Steps are in `MANUAL_TESTS.md`. Set logging is on web only; Android shows the plan and the music offer.
- **Live key values in the APK:** the APK scan passed, but no secret env vars were set in the scanning shell, so it only checked key patterns, env names and the provider host. Re-run `npm run scan:secrets` with `IAPI_API_KEY` exported to also confirm its value is absent.
- **Model auto-update:** the auto-update policy has not seen a newly published model, because none appeared while testing. It is unit-tested with a fake provider.
- **Not built (outside 23–33):** push-notification delivery for motivation messages (messages are stored and shown in-app), and the Memberships, Payments and Attendance pages (placeholder pages in admin).
- **Release build:** superseded by the 2026-11-29 release. The release APK is now signed.
- **Key rotation:** the iAPI key shared in chat should be rotated. It was only ever passed inline as an env var and never written to disk.
