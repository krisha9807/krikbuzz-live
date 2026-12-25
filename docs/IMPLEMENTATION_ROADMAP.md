# Krikbuzz Live — Phase-Wise Implementation Roadmap

> **Document Status:** Planning Baseline — **Stop & Await Approval Before Phase 1**  
> **Companion Docs:** [PROJECT_PLAN.md](file:///c:/Users/Krisha%20Chaudhari/OneDrive/Desktop/Krikbuzz%20Live/krikbuzz-live/docs/PROJECT_PLAN.md) · [ARCHITECTURE.md](file:///c:/Users/Krisha%20Chaudhari/OneDrive/Desktop/Krikbuzz%20Live/krikbuzz-live/docs/ARCHITECTURE.md) · [DATABASE_SCHEMA.md](file:///c:/Users/Krisha%20Chaudhari/OneDrive/Desktop/Krikbuzz%20Live/krikbuzz-live/docs/DATABASE_SCHEMA.md) · [API_DOCUMENTATION.md](file:///c:/Users/Krisha%20Chaudhari/OneDrive/Desktop/Krikbuzz%20Live/krikbuzz-live/docs/API_DOCUMENTATION.md)

---

## 1. Roadmap Overview

```mermaid
flowchart LR
    P0["P0: Planning & Design (Done)"] --> P1["P1: Foundation & Auth (M1)"]
    P1 --> P2["P2: Scoring Engine & Matches (M2)"]
    P2 --> P3["P3: WS, Seq & Replay (M3) + Simulator"]
    P3 --> P4["P4: Predictions & Leaderboard (M4)"]
    P3 --> P5["P5: Fan Chat & Moderation (M5)"]
    P4 --> P6["P6: Gemini AI Suite (M6, G2)"]
    P5 --> P6
    P6 --> P7["P7: Redis Scaling (G1) & Frontend Polish (M7)"]
    P7 --> P8["P8: Bonus (B1, B2, B3)"]
    P8 --> P9["P9: QA, Load Test & Hardening"]
```

Each phase ends with passing automated checks and a reviewable vertical slice before starting the next phase.

---

## 2. Phase Breakdown

### Phase 0 — Repository Inspection & Architecture Planning (Current)
- **Status:** Complete (awaiting user sign-off).
- **Deliverables:** `docs/PROJECT_PLAN.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE_SCHEMA.md`, `docs/API_DOCUMENTATION.md`, `docs/IMPLEMENTATION_ROADMAP.md`.
- **Note:** Preserved existing `README.md`. Flagged missing Node `.gitignore` and MIT `LICENSE` for confirmation prior to Phase 1.

---

### Phase 1 — Project Scaffolding, Config & Secure Authentication (`M1`)
- **Backend Tasks:**
  - Initialize `server/` (Node.js, Express, Mongoose, Zod, Helmet, CORS, Pino/Winston, Jest + Supertest, `mongodb-memory-server`).
  - Add confirmed `.gitignore` (Node) and `LICENSE` (MIT) if approved.
  - Implement validated `env.js`, MongoDB connection, `/api/v1/health` & `/api/v1/health/ready`, request ID middleware, centralized error handler.
  - Implement `User` & `RefreshToken` models, `bcrypt` (cost 12), JWT access tokens (`15m`), HttpOnly refresh cookie rotation, `POST /auth/ws-ticket`.
  - Implement `authenticate` & `requireRole('admin')` middleware and admin bootstrap CLI script (env-driven, never public signup).
- **Frontend Tasks:**
  - Initialize `client/` (React + Vite + Tailwind CSS), API client with automatic silent refresh, `AuthContext`, Login/Register pages with validation, loading, and error states.
- **Exit Criteria / Tests (Jest + Supertest):**
  - Public signup rejects/strips `{ role: 'admin' }` and always stores `role: 'fan'`.
  - Wrong password → `401`; unauthenticated protected route → `401`; fan hitting admin test route → `403`.
  - Refresh rotates token; revoked token after logout fails with `401`.
  - Password hash & token internals never appear in responses.

---

### Phase 2 — Cricket Scoring Engine, Matches & Persistent Ball Feed (`M2`)
- **Backend Tasks:**
  - Build pure `server/src/engine/cricketEngine.js` with full MCC rule support (legal/illegal, wides, no-balls, byes, leg-byes, free hits, dismissals, strike rotation, MCC 2022 caught rule, maidens, CRR/RRR, innings/match end, replay rebuild).
  - Implement `Match`, `BallEvent`, `AuditLog` Mongoose models & indexes.
  - Implement `matchService`, `scoringService` (per-match mutex + atomic/transactional persistence), and REST routes (`GET /matches`, `/snapshot`, `/balls`, `POST /admin/matches`, `/innings/start`, `/balls`, `/balls/undo`, `/bowler`).
- **Frontend Tasks:**
  - Build responsive Match List & Match Centre core: `ScoreHeader`, `BatterTable`, `BowlerTable`, `OverStrip`, `FallOfWickets`, `BallByBallFeed`, basic `ManualScorerPad` (admin only).
- **Exit Criteria / Tests (Jest + Supertest):**
  - 30+ pure unit tests covering wides, no-balls + free hit carryover, run-out crossing, caught at end of over, bye/leg-bye maiden check, all-out, target chase, tied match, undo rebuild.
  - Integration tests confirm scoreboard snapshot exactly matches recomputed sum of `ball_events`.
  - Consecutive overs by same bowler rejected with `422 INVALID_DELIVERY`.

---

### Phase 3 — Native WebSocket, Sequence Replay (`M3`) & Demo Match Simulator
- **Backend Tasks:**
  - Implement `MatchEvent` collection (`seq` unique per match), `eventBusService` (local EventEmitter interface first), `replayService`.
  - Implement `wsServer.js` with native `ws`: Origin check, WS ticket / cookie auth, anonymous read-only spectator mode, `30s` heartbeat ping/pong, `maxPayload: 16KB`, `bufferedAmount` backpressure guard.
  - Wire `subscribe`, `unsubscribe`, `resume`, `ping` handlers and emit sequenced `ball.recorded`, `score.corrected`, `match.status`, `over.completed`.
  - Build `simulatorModel.js` & `simulatorService.js` (phase-aware probabilities, single active timer per match, graceful `SIGINT`/`SIGTERM` cleanup, admin simulator routes).
- **Frontend Tasks:**
  - Build `wsClient.js` & `useWebSocket` hook (backoff + jitter, gap detection, `resume { lastSeq }`, `snapshot.required` auto-recovery, Reconnect banner).
  - Build Admin `SimulatorControls` (start, pause, resume, step, speed, reset) and visible `DEMO / SIMULATED` match badge.
- **Exit Criteria / Tests:**
  - Automated WS integration tests (`ws` client): live broadcast reaches connected clients; client disconnects, misses 5 balls, reconnects with `lastSeq`, receives exact 5 events in order with zero duplicates; gap > 200 triggers `snapshot.required`.
  - Simulator drives a full short demo match (e.g., 2 overs) through `ScoringService` end-to-end with clean completion.

---

### Phase 4 — Next-Over Predictions, Locking & Leaderboard (`M4`)
- **Backend Tasks:**
  - Build pure `predictionEngine.js` (bracket calc, exact scoring, tie-breaker comparator).
  - Implement `OverWindow`, `Prediction`, `LeaderboardEntry` models & unique indexes.
  - Hook `ScoringService.recordDelivery()` to auto-open next over windows and **atomically lock** the target over before its first delivery (even a wide/no-ball).
  - Trigger idempotent settlement (`LOCKED -> SETTLED` CAS update) on `OVER_COMPLETED` and void incomplete terminal overs (`VOIDED`, 0 pts).
  - Emit sequenced `prediction.window` and `prediction.settled` WS events.
  - Implement prediction & leaderboard REST routes (match + global).
- **Frontend Tasks:**
  - Build `NextOverCard`, `LockCountdown` (drift-corrected using `serverNow`), `PredictionHistory`, and `Leaderboard` page/panel.
- **Exit Criteria / Tests:**
  - Duplicate concurrent submissions for same user/over collapse cleanly (one record via unique index).
  - Submission after lock returns `409 PREDICTION_LOCKED`.
  - Re-running settlement twice awards points **once**.
  - Tie-breakers resolve deterministically (`totalPoints`, `perfectOvers`, `lastPointsAt`, `userId`).

---

### Phase 5 — Real-Time Fan Chat, Rate Limiting & AI Moderation (`M5`)
- **Backend Tasks:**
  - Implement `ChatMessage` model, sliding-window rate limiter (memory now; Redis adapter plugged in Phase 7), `moderationService` (fast rule filter + Gemini adapter with bounded timeout & fail-safe policy).
  - Wire WS `chat.send` + REST `POST /chat` through shared `chatService.postMessage()`, enforcing idempotency (`clientMessageId`), mute checks, and RBAC.
  - Broadcast `chat.message` and `chat.moderated`; add admin moderation queue, delete/approve, and user mute routes.
- **Frontend Tasks:**
  - Build `FanChatPanel` (auto-scroll with "Jump to latest", rate-limit feedback, inline moderation state for sender, keyboard accessible composer) + Admin `ModerationQueue`.
- **Exit Criteria / Tests:**
  - Burst exceeding 5 msgs/10s returns `429` / WS `error` with `retryAfterMs`.
  - Spam/abusive input blocked by deterministic filter without crashing chat; muted user receives `403 USER_MUTED`.
  - Gemini mock timeout gracefully applies configured fallback policy (`UNVERIFIED` / log error).
  - Admin delete broadcasts `chat.moderated` and removes message from live UI & REST history.

---

### Phase 6 — Gemini AI Commentary, Ask the Match (`M6`) & Innings Summary (`G2`)
- **Backend Tasks:**
  - Implement `geminiClient.js` using official `@google/genai` SDK (env-configured models, `AbortController` timeout, single retry on transient 5xx/429, circuit breaker, structured JSON parsing, secret-safe logging).
  - Implement `commentaryService.js` (async post-commit generation + deterministic cricket template fallback; emits `commentary.updated`).
  - Implement `askMatchService.js` (DB context builder from MongoDB match/balls/scorecards/summaries, prompt-injection delimiters, citation validator checking every `refId`, abstention when out-of-scope, SHA-256 query cache keyed by `matchSeq`).
  - Implement `summaryService.js` (triggered on innings completion + admin regenerate; strict validation ensuring **`highlights.length === 3`** with valid ball refs; deterministic fallback).
- **Frontend Tasks:**
  - Display AI vs fallback commentary badges in `BallByBallFeed`.
  - Build `AskTheMatchPanel` (question input, clickable citation chips jumping/highlighting overs, insufficient-data banner).
  - Build `InningsSummaryCard` displaying the narrative + exactly three structured highlight cards.
- **Exit Criteria / Tests:**
  - Scoring latency test proves ball persistence + WS score broadcast completes immediately without waiting on Gemini.
  - Ask the Match tests with mocked Gemini verify: valid citations pass, hallucinated `refId` stripped/rejected, out-of-scope questions abstain, prompt-injection attempt cannot leak secrets or alter instructions.
  - Innings summary schema test guarantees strictly 3 highlights on both AI success and AI failure fallback.

---

### Phase 7 — Redis Scaling (`G1`) & Full UI/Accessibility Polish (`M7`)
- **Backend Tasks:**
  - Implement Redis adapter (`ioredis` or `redis`) in `eventBusService` (Pub/Sub per active `matchId` with ref-counted subscribe/unsubscribe), Redis Streams hot replay cache (`MAXLEN ~ 500`), Redis distributed rate limiter, Redis scoring/simulator locks, single-use WS tickets in Redis, hot snapshot cache invalidation.
  - Verify graceful fallback when `REDIS_ENABLED=false` or Redis disconnects temporarily.
- **Frontend Tasks (M7):**
  - Audit every screen from `360px` mobile to `1440px` desktop.
  - Verify loading skeletons, error boundaries with retry, empty states, offline/reconnecting banners.
  - Run WCAG 2.1 AA audit (keyboard-only traversal, ARIA live regions for score/wickets, contrast check, `prefers-reduced-motion`, table headers, focus restoration).
- **Exit Criteria / Tests:**
  - **Multi-node G1 verification:** Spin up 2 backend instances sharing MongoDB + Redis; commit a ball on Instance A → WS client connected to Instance B receives exact `seq` envelope.
  - Accessibility check (axe/Lighthouse) reports zero critical issues.

---

### Phase 8 — Bonus Features (`B1`, `B2`, `B3`)
- **B1 — Wicket Notifications:** Opt-in browser Notification API toggle + Service Worker `showNotification` + in-app toast fallback + `eventId` deduplication.
- **B2 — Offline PWA Scorecard:** `manifest.webmanifest`, `sw.js` (versioned app shell cache + network-first cached match snapshot), `IndexedDB` snapshot metadata (`lastSyncedAt`, `lastSeq`), offline read-only banner & disabled mutation controls.
- **B3 — Voice Ask the Match:** Web Speech API `SpeechRecognition` button with live transcript review/edit, clear browser-unsupported & mic-denied fallbacks, optional `speechSynthesis` read-aloud toggle.
- **Exit Criteria / Tests:**
  - Simulated wicket triggers exactly 1 notification (duplicate WS replay does not re-notify).
  - Turning DevTools Offline after loading a match still displays cached scoreboard with timestamp & offline indicator.
  - Voice input populates Ask input cleanly; unsupported browser falls back to text without errors.

---

### Phase 9 — Security Audit, 50-Client Load Verification & Deployment Readiness
- **Tasks:**
  - Run full Jest + Supertest + WS test suite with coverage report.
  - Run a 50-simultaneous-WS-client load script (Node `ws` script against a running simulator match) verifying p95 delivery latency (`< 250ms` local/staging), zero dropped `seq` numbers, memory stability, and controlled reconnect storm replay.
  - Verify security checklist: Helmet headers, CORS/Origin strictness, `npm audit`, no secrets committed, `.env.example` complete.
  - Update `README.md` (with approval) with setup, architecture links, env reference, test commands, and scaling notes.

---

## 3. Environment Variables Contract (Names Only — No Secrets)

```text
# Server
NODE_ENV=development|production|test
PORT=5000
CLIENT_ORIGIN=http://localhost:5173
ALLOWED_ORIGINS=http://localhost:5173
LOG_LEVEL=info

# Database
MONGODB_URI=

# Auth (M1)
JWT_ACCESS_SECRET=
JWT_ACCESS_EXPIRES_IN=15m
REFRESH_TOKEN_EXPIRES_DAYS=7
COOKIE_SECURE=false
BCRYPT_ROUNDS=12

# Redis (G1 - optional in local dev)
REDIS_ENABLED=false
REDIS_URL=

# Google Gemini AI (M5, M6, G2)
AI_ENABLED=true
GEMINI_API_KEY=
GEMINI_MODEL=
GEMINI_MODERATION_MODEL=
GEMINI_TIMEOUT_MS=8000

# Simulator & Limits
SIMULATOR_DEFAULT_INTERVAL_MS=4000
SIMULATOR_BREAK_SECONDS=15
CHAT_RATE_LIMIT_MAX=5
CHAT_RATE_LIMIT_WINDOW_MS=10000
ASK_AI_RATE_LIMIT_MAX=10
ASK_AI_RATE_LIMIT_WINDOW_MS=60000

# Frontend (Vite - public non-secret values only)
VITE_API_BASE_URL=http://localhost:5000/api/v1
VITE_WS_URL=ws://localhost:5000/ws
```

---

## 4. Target Performance Benchmarks (50 Simultaneous Clients)

| Metric | Target |
| :--- | :--- |
| REST `GET /matches/:id/snapshot` p95 | `< 50 ms` (cached) / `< 120 ms` (Mongo) |
| Ball record commit → WS fan-out p95 | `< 250 ms` |
| Reconnect replay (50 missed events) | `< 300 ms` |
| Chat message submit → broadcast p95 (rule filter) | `< 150 ms` |
| Ask the Match p95 (cached / Gemini) | `< 50 ms` / `< 4 s` |
| Node RSS with 50 idle/active WS clients | `< 350 MB` |
| Dropped or out-of-order `seq` events | `0` |

---

## 5. Approval Gate Before Phase 1

Please confirm the following items (from [PROJECT_PLAN.md §8](file:///c:/Users/Krisha%20Chaudhari/OneDrive/Desktop/Krikbuzz%20Live/krikbuzz-live/docs/PROJECT_PLAN.md#8-key-architectural-decisions--open-confirmations)) so Phase 1 can begin:
1. Monorepo layout (`server/`, `client/`, `docs/` inside `krikbuzz-live/`).
2. Adding missing standard Node `.gitignore` and MIT `LICENSE` files in Phase 1.
3. Short-lived JWT access token + HttpOnly refresh cookie + single-use WS ticket auth design.
4. Prediction markets (`runsBracket`, `wicketInOver`, `sixInOver` + bonus) and `VOIDED` policy for incomplete terminal overs.
5. Chat moderation fail-safe policy (`UNVERIFIED` when Gemini is unreachable, rule filter always active).
6. Official `@google/genai` SDK with model names configured via `.env`.
