# Krikbuzz Live — Optional Bonus Features Documentation

All six optional bonus features are implemented without breaking any mandatory feature (`M1–M7`).

---

## 1. Wicket Push Notifications (`B1`)
- **Files:** `frontend/src/utils/wicketNotifications.js`, `frontend/src/components/Layout.jsx`, `frontend/src/context/MatchStreamContext.jsx`, `frontend/public/sw.js`.
- **Behavior:**
  - Opt-in toggle button (`Wicket Alerts` / `Alerts On`) in the top navigation bar; permission is requested **only** on user click.
  - Strictly deduplicated per `${matchId}:${seq}` in both `sessionStorage` and OS notification `tag`, preventing duplicate alerts on reconnects or replays.
  - Uses Service Worker `registration.showNotification()` when registered, falling back to `new Notification()` and existing in-app wicket toasts.
  - Clicking a notification focuses the app window or opens `/match`.

## 2. PWA Installation Support (`B2`)
- **Files:** `frontend/public/manifest.webmanifest`, `frontend/public/icons/icon.svg`, `frontend/public/sw.js`, `frontend/index.html`, `frontend/src/main.jsx`, `frontend/src/hooks/useInstallPrompt.js`.
- **Behavior:**
  - Installable standalone web app (`theme_color: #0B1220`, `background_color: #0B1220`, maskable SVG icon).
  - Service worker (`krikbuzz-live-v1`) precaches app shell, serves static assets cache-first, and serves match API GET requests network-first with cached fallback.
  - Displays an **Install App** button automatically when the browser emits `beforeinstallprompt`.

## 3. Offline Scorecard Using Cached Match Data (`B3`)
- **Files:** `frontend/src/utils/offlineCache.js`, `frontend/src/context/MatchStreamContext.jsx`, `frontend/src/components/Layout.jsx`.
- **Behavior:**
  - Continuously persists the latest live match snapshot, recent deliveries (last 60), `lastSeq`, and `savedAt` timestamp in `localStorage`.
  - Listens to browser `online` / `offline` events; when offline or API fetch fails, hydrates the last cached scorecard with a clear **Offline Scorecard** banner displaying the last synced timestamp.
  - Resumes live WebSocket updates automatically once connectivity returns.

## 4. Voice-Based Ask the Match (`B4`)
- **Files:** `frontend/src/hooks/useVoiceInput.js`, `frontend/src/components/AskMatchPanel.jsx`.
- **Behavior:**
  - Uses browser Web Speech API (`SpeechRecognition || webkitSpeechRecognition`) with live transcript preview so users can edit before submitting.
  - Handles unsupported browsers and denied microphone permissions gracefully with actionable messages.
  - Includes optional **Read Aloud / Stop Audio** playback via `window.speechSynthesis`.

## 5. Redis Pub/Sub for Two WebSocket Backend Instances (`G1`)
- **Files:** `backend/src/services/redisBus.service.js`, `backend/src/ws/wsManager.js`, `backend/server.js`, `backend/src/controllers/health.controller.js`.
- **Behavior:**
  - Uses `ioredis` with dedicated publisher and pattern-subscriber connections (`PSUBSCRIBE krikbuzz:balls:*`, `krikbuzz:events:*`).
  - Controlled via `REDIS_ENABLED=true` and `REDIS_URL` (defaults to `false` for zero-dependency single-node dev).
  - Stamps every published envelope with `originInstanceId` to suppress self-echo and prevent duplicate deliveries.
  - Gracefully degrades to single-node mode if Redis is unreachable; exposed via `GET /api/health/ready` (`redis: "disabled" | "connected" | "degraded"`).

### Running Two Real Backend Instances with Redis
```powershell
# Start Redis (e.g., Docker)
docker run -d --name krikbuzz-redis -p 6379:6379 redis:7-alpine

# Terminal 1 — Instance A (port 5000, runs simulator)
$env:PORT="5000"; $env:REDIS_ENABLED="true"; $env:REDIS_URL="redis://127.0.0.1:6379"; $env:SIMULATOR_AUTO_START="true"; npm --prefix krikbuzz-live/backend start

# Terminal 2 — Instance B (port 5001, WS subscriber/fan-out node)
$env:PORT="5001"; $env:REDIS_ENABLED="true"; $env:REDIS_URL="redis://127.0.0.1:6379"; $env:SIMULATOR_AUTO_START="false"; npm --prefix krikbuzz-live/backend start
```
Clients connected to `ws://localhost:5001/ws?matchId=demo&since=0` receive every ball persisted by Instance A in real time via Redis Pub/Sub.

## 6. AI Innings Summary with Three Verified Highlights (`G2`)
- **Files:** `backend/src/models/InningsSummary.js`, `backend/src/services/ai/summary.service.js`, `backend/src/controllers/summary.controller.js`, `backend/src/routes/match.routes.js`, `frontend/src/components/InningsSummaryPanel.jsx`.
- **Endpoints:**
  - `GET /api/matches/:id/summary?innings=1|2` (Public — returns persisted summaries for the active cycle).
  - `POST /api/matches/:id/summary/generate` (Admin JWT — generates/regenerates summary and broadcasts `summary_ready` over WS).
- **Integrity:**
  - Mongoose schema validator strictly enforces `highlights.length === 3`.
  - Backend deterministically computes verified candidates (top scorer, biggest over, bowling lead / powerplay) citing real MongoDB `ballSeqs` and `oversRef`.
  - Gemini formats natural-language copy only; on invalid JSON or AI outage, deterministic fallback persists strictly **3 verified highlights** (`aiGenerated: false`).
  - Auto-triggers inside `simulator.service.js` whenever an innings finishes.

---

## Independent Verification Results
- **Backend Jest Suite:** `11/11` suites passed, **`59/59` tests passed in `12.164 s`**.
  - `tests/bonus.test.js` (4 tests): Redis disabled/self-echo suppression, **2-instance WebSocket Pub/Sub fan-out with zero duplicates**, admin-only summary generation with 3 verified DB-cited highlights, and fallback + Mongoose schema length-3 enforcement.
- **Frontend Bonus Helpers:** `offlineCache.js` save/load (`PASS`) and `wicketNotifications.js` `matchId:seq` deduplication (`PASS`).
- **Frontend Production Build:** `vite build` passed in `1.46 s`; confirmed `dist/manifest.webmanifest`, `dist/sw.js`, and `dist/icons/`.
- **Note:** Real Redis broker TCP connection was not run in this environment because no local Redis server is installed; two-instance synchronization was verified via the `MockPubSubBroker` implementing `RedisEventBus`'s exact `handleIncomingMessage` / `publishBall` / `originInstanceId` contract. Browser voice mic capture & install prompt require manual browser interaction.
