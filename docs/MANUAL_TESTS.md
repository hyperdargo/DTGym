# Manual on-device tests

Acceptance 7 and 8 depend on Android's media framework, the lock screen and real audio hardware,
so they can't be fully automated on the JVM. The JVM tests cover the logic underneath them:
queue persistence, offline cleanup and the SSE parser. Acceptance 5 and 6 also need one manual
check on a device, because the YouTube player only runs inside a real WebView.

## Setup

1. Start the backend:
   `cd apps/backend && SEED_PASSWORD=<choose one> JWT_SECRET=<32+ chars> npm run dev`
   - This uses the in-memory store. Set `DATABASE_URL` to use Postgres instead.
2. In the admin site, upload 3 or more MP3/M4A tracks under **Music Library**.
   Then create a playlist with workout focus `chest`.
3. Build and install the app:
   - Run `cd apps/android && ./gradlew installDebug` with JDK 17 or 21.
   - The emulator reaches the host backend at `http://10.0.2.2:4000`.
   - On a physical device, pass `-PgymApiBaseUrl=http://<host-ip>:4000`. You must also add that
     host to `res/xml/network_security_debug.xml`.
4. Sign in as the seeded member.

## Acceptance 7: background playback

| # | Step | Expected |
|---|---|---|
| 7.1 | Music → Play the `chest` playlist | Audio starts. The mini-player appears above the bottom navigation. A media notification appears. |
| 7.2 | Switch to Home, Exercises and AI Coach | Music keeps playing with no gap. The mini-player stays visible. |
| 7.3 | Press Home and open another app | Music keeps playing (foreground service). |
| 7.4 | Turn the screen off for 2+ minutes, then lock the device | Music keeps playing. Lock-screen controls show title and artist, and play/pause/next/previous work. |
| 7.5 | Use a wired or Bluetooth headset button: play/pause, then next | Playback responds to both. |
| 7.6 | Unplug the wired headset, or disconnect Bluetooth | Playback pauses (becoming-noisy). |
| 7.7 | Start a phone call, or play audio in another app | Playback pauses or ducks (audio focus). Normal focus rules apply when the call ends. |
| 7.8 | Swipe the app away from Recents while music is playing | Music keeps playing. Tapping the notification reopens the app. |
| 7.9 | Pause, swipe the app away, then use "resume" in the system media controls | The same queue resumes at the saved track and position. Shuffle and repeat are restored. |
| 7.10 | Open an exercise with a YouTube demo, play it, then press Home | The YouTube video **pauses**. It never plays in the background, and the app never hides or skips YouTube ads. |

## Acceptance 8: offline playback

| # | Step | Expected |
|---|---|---|
| 8.1 | Music → Gym library → **Download** on two tracks | A progress bar shows for each. The rows then say "offline". The storage line updates. |
| 8.2 | Profile → Offline music | Shows the count and bytes used, out of the 2 GB cap. |
| 8.3 | Turn on airplane mode, then play a downloaded track | It plays from local storage. Background and lock-screen behaviour match 7.3–7.4. |
| 8.4 | In airplane mode, play a track that isn't downloaded | It fails with an error message. The app doesn't crash. |
| 8.5 | YouTube playlist entries | No Download button is offered. YouTube is never saved offline. |
| 8.6 | Tap **Remove** on a downloaded track | The file is deleted and the server download grant is released. |
| 8.7 | In the app, Profile → Offline music, set auto-remove to **7 days**. Move the device clock forward 8 days, then tap **Run auto-cleanup now** | Tracks not played for over 7 days are removed. Tracks played in the last 7 days stay. |

## Acceptance 5 and 6: YouTube in the app

| # | Step | Expected |
|---|---|---|
| 5.1 | Exercises → Bench Press, after a trainer has linked a video in the admin site | The official YouTube player renders and plays when tapped. The YouTube notice is shown under it. |
| 6.1 | Music → play a playlist that has a YouTube playlist entry | The official embedded playlist player shows in "YouTube (foreground only)". |

Embeds use `youtube-nocookie.com` in a WebView whose base URL is `https://localhost`. YouTube's
embed-referrer rules (error 152/153) have not been checked on a device. If embeds refuse to play,
serve the embed page from the backend's HTTPS origin instead. Record the result in `docs/REPORT.md`.

## Acceptance 10: secrets (automated)

Run `npm run scan:secrets` from the repo root after
`npm run build` and `./gradlew assembleDebug`.

It scans:
- both web bundles,
- client source,
- every APK under `apps/android/app/build/outputs/apk`, including dex strings stored as UTF-16.

It looks for:
- API-key shapes,
- secret env-var names,
- the AI provider host,
- the live values of secret env vars that are set in the scanning shell.

It exits non-zero if it finds anything, or if a build artifact is missing.
