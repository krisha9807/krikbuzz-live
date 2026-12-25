# Krikbuzz Live — System Architecture

> **Document Status:** Design Baseline (Awaiting Approval before Phase 1)  
> **Companion Docs:** [PROJECT_PLAN.md](file:///c:/Users/Krisha%20Chaudhari/OneDrive/Desktop/Krikbuzz%20Live/krikbuzz-live/docs/PROJECT_PLAN.md) · [DATABASE_SCHEMA.md](file:///c:/Users/Krisha%20Chaudhari/OneDrive/Desktop/Krikbuzz%20Live/krikbuzz-live/docs/DATABASE_SCHEMA.md) · [API_DOCUMENTATION.md](file:///c:/Users/Krisha%20Chaudhari/OneDrive/Desktop/Krikbuzz%20Live/krikbuzz-live/docs/API_DOCUMENTATION.md) · [IMPLEMENTATION_ROADMAP.md](file:///c:/Users/Krisha%20Chaudhari/OneDrive/Desktop/Krikbuzz%20Live/krikbuzz-live/docs/IMPLEMENTATION_ROADMAP.md)

---

## 1. High-Level System Architecture

```mermaid
flowchart TB
    subgraph Clients["Clients (Browser / PWA)"]
        ReactUI["React + Vite + Tailwind SPA"]
        SW["Service Worker (PWA Cache + Notifications)"]
        Speech["Web Speech API (Voice Ask)"]
    end

    subgraph Edge["Edge / Load Balancer (Scale Tier)"]
        LB["TLS Reverse Proxy / LB (HTTP + WS Upgrade)"]
    end

    subgraph Backend["Node.js + Express + ws Server(s)"]
        API["REST API Layer (Auth, Match, Predict, Chat, AI, Admin)"]
        WS["Native WebSocket Gateway (ws) - Rooms, Heartbeat, Replay"]
        MW["Middleware (JWT, RBAC, Zod, Rate Limit, Origin Check)"]

        subgraph Domain["Domain Services"]
            Scoring["Cricket Scoring Engine (Pure + Service)"]
            Sim["Demo Match Simulator (Timer + Owner Lock)"]
            Pred["Prediction & Leaderboard Engine"]
            Chat["Chat & Moderation Service"]
            AI["Gemini AI Orchestrator (RAG, Commentary, Summary)"]
        end

        Bus["Event Bus Adapter (Local EventEmitter / Redis Pub/Sub)"]
    end

    subgraph Data["Data & External Services"]
        Mongo["MongoDB + Mongoose (Source of Truth & Event Log)"]
        Redis["Redis (Pub/Sub, Streams Cache, Rate Limit, Locks)"]
        Gemini["Google Gemini API"]
    end

    ReactUI --> LB
    SW --> ReactUI
    Speech --> ReactUI
    LB --> API
    LB --> WS

    API --> MW --> Domain
    WS --> MW
    WS <--> Bus

    Scoring --> Mongo
    Scoring --> Bus
    Scoring --> Pred
    Scoring -. async .-> AI
    Sim --> Scoring
    Pred --> Mongo
    Pred --> Bus
    Chat --> Mongo
    Chat --> Bus
    Chat -. bounded timeout .-> AI
    AI --> Mongo
    AI --> Gemini

    Bus <--> Redis
    API --> Redis
```

### Architectural Style: Modular Monolith with Scale-Ready Boundaries
The application runs cleanly as a single deployable Node.js backend (`Express` + `ws` sharing an `http.Server`) for local development and the 50-client deployment, while isolating **state**, **event transport**, and **AI I/O** behind explicit interfaces so the exact same code scales horizontally when `REDIS_ENABLED=true`.

---

## 2. Proposed Repository Structure

```text
krikbuzz-live/
├── README.md                    # Existing repo file (preserved)
├── .gitignore                   # Node .gitignore (verify/add in Phase 1)
├── LICENSE                      # MIT License (verify/add in Phase 1)
├── docs/                        # Planning & architecture documents
│   ├── PROJECT_PLAN.md
│   ├── ARCHITECTURE.md
│   ├── DATABASE_SCHEMA.md
│   ├── API_DOCUMENTATION.md
│   └── IMPLEMENTATION_ROADMAP.md
├── client/                      # React.js + Vite + Tailwind CSS frontend
│   ├── index.html
│   ├── public/
│   │   ├── manifest.webmanifest # PWA manifest (B2)
│   │   ├── sw.js                # Service Worker: offline scorecard + notifications (B1/B2)
│   │   └── icons/
│   ├── src/
│   │   ├── app/                 # App shell, router, ErrorBoundary, providers
│   │   ├── components/
│   │   │   ├── common/          # Skeleton, EmptyState, ErrorState, Badge, Modal, LiveRegion
│   │   │   ├── layout/          # Header, MatchTabs, ReconnectBanner, OfflineBanner
│   │   │   ├── scoreboard/      # ScoreHeader, BatterTable, BowlerTable, OverStrip, FallOfWickets
│   │   │   ├── feed/            # BallByBallFeed, BallItem, AICommentaryTag
│   │   │   ├── predictions/     # NextOverCard, LockCountdown, PredictionHistory, Leaderboard
│   │   │   ├── chat/            # FanChatPanel, ChatMessage, ChatComposer, ModerationBadge
│   │   │   ├── ai/              # AskTheMatchPanel, VoiceMicButton, InningsSummaryCard
│   │   │   └── admin/           # ManualScorerPad, SimulatorControls, ModerationQueue, MatchManager
│   │   ├── hooks/               # useWebSocket, useMatchStream, useAuth, useOfflineScore, useVoiceInput, useNotifications
│   │   ├── services/            # apiClient.js, wsClient.js, storage.js (IndexedDB/localStorage snapshot)
│   │   ├── context/             # AuthContext, MatchContext, ToastContext
│   │   ├── utils/               # formatters.js (overs, rates, timestamps), a11y.js
│   │   ├── pages/               # HomePage, MatchCentrePage, LoginPage, RegisterPage, LeaderboardPage, AdminPage
│   │   └── main.jsx
│   ├── tailwind.config.js
│   ├── vite.config.js
│   └── package.json
└── server/                      # Node.js + Express.js + ws backend
    ├── src/
    │   ├── config/              # env.js (validated), db.js, redis.js, logger.js, constants.js
    │   ├── models/              # Mongoose schemas (User, Match, BallEvent, MatchEvent, Prediction, etc.)
    │   ├── engine/              # Pure domain engines (no Express/Mongoose imports!)
    │   │   ├── cricketEngine.js # Pure ball-by-ball state machine & calculators
    │   │   ├── predictionEngine.js # Pure scoring & tie-breaker rules
    │   │   └── simulatorModel.js # Phase-aware delivery outcome probabilities
    │   ├── services/            # Orchestration & persistence services
    │   │   ├── authService.js
    │   │   ├── matchService.js
    │   │   ├── scoringService.js
    │   │   ├── simulatorService.js
    │   │   ├── predictionService.js
    │   │   ├── leaderboardService.js
    │   │   ├── chatService.js
    │   │   ├── moderationService.js
    │   │   ├── eventBusService.js   # Local / Redis Pub/Sub abstraction
    │   │   ├── replayService.js     # Seq allocation & gap catch-up
    │   │   └── ai/
    │   │       ├── geminiClient.js      # Timeout, retry, circuit breaker, usage tracking
    │   │       ├── commentaryService.js # Ball/milestone commentary + fallback templates
    │   │       ├── askMatchService.js   # DB-grounded RAG context builder + citation validator
    │   │       └── summaryService.js    # Innings summary + exactly 3 highlights validator
    │   ├── ws/
    │   │   ├── wsServer.js      # Upgrade handler, origin check, ticket/cookie auth, heartbeat
    │   │   ├── roomManager.js   # matchId room membership, backpressure, cleanup
    │   │   ├── protocol.js      # Envelope builder & Zod validators for inbound frames
    │   │   └── handlers/        # subscribe, resume, chatSend, ping handlers
    │   ├── controllers/         # Thin HTTP handlers (request -> service -> response)
    │   ├── routes/              # Express routers mounted under /api/v1
    │   ├── middleware/          # authenticate, requireRole, validate, rateLimiter, errorHandler, requestId
    │   ├── validators/          # Zod schemas for REST bodies/params/queries
    │   ├── utils/               # ApiError, asyncHandler, hash, overs, sanitize
    │   ├── app.js               # Express app factory (testable by Supertest without listening)
    │   └── server.js            # HTTP server bootstrap, WS attach, graceful shutdown
    ├── tests/
    │   ├── unit/                # cricketEngine, predictionEngine, simulatorModel, validators
    │   ├── integration/         # auth, matches, scoring, predictions, chat, ai, admin (Jest + Supertest)
    │   ├── ws/                  # broadcast, sequence numbers, reconnect replay, rate limit
    │   └── helpers/             # mongodb-memory-server setup, test factories
    ├── jest.config.js
    └── package.json
```

---

## 3. Frontend Architecture

### 3.1 State Management Strategy
Avoid premature heavy global state libraries; partition state cleanly by lifecycle:
- **Auth State (`AuthContext`):** Current user, role, in-memory access token (never written to `localStorage`), refresh-on-boot via HttpOnly cookie.
- **Server / Match State (`MatchContext` + `useMatchStream`):** Hydrated from `GET /api/v1/matches/:matchId/snapshot`, then updated incrementally from WS envelopes ordered by `seq`. Deduplicates by `seq <= lastAppliedSeq`; triggers replay on `seq > lastAppliedSeq + 1`.
- **Chat & Predictions State:** Scoped to the active match view with bounded in-memory message window (e.g., latest 200 chat messages; older loaded via cursor pagination).
- **Offline Snapshot State (B2):** Last good scoreboard snapshot persisted to `IndexedDB` (or `localStorage` fallback for small payloads) keyed by `matchId`, including `lastSyncedAt` and `lastSeq`.
- **UI State:** Local component state for modals, tabs, composer input, mic transcript, sort filters.

### 3.2 Real-Time Client State Machine (`useWebSocket`)
```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Connecting: matchId selected / fetch WS ticket
    Connecting --> Subscribing: socket open
    Subscribing --> Live: subscribed / resume.complete received
    Live --> Live: event (seq == lastSeq + 1)
    Live --> Resyncing: gap detected (seq > lastSeq + 1)
    Resyncing --> Live: replay / full snapshot applied
    Live --> Reconnecting: close / error / heartbeat timeout
    Reconnecting --> Connecting: exponential backoff + jitter (0.5s..15s)
    Reconnecting --> Offline: navigator.onLine == false
    Offline --> Connecting: online event fired
```

### 3.3 Accessibility (M7) & Responsive Layout
- **Breakpoints:** Mobile-first (`<640px` single column with sticky compact score bar + tabbed panels for Feed / Predict / Chat / Ask), Tablet (`768px` 2-column), Desktop (`1280px` primary scoreboard + feed left, interactive Predict/Chat/Ask rail right).
- **WCAG 2.1 AA Controls:**
  - Semantic landmarks (`<header>`, `<main>`, `<nav>`, `<section aria-labelledby>`, `<table>` with `scope="col"`).
  - Polite ARIA live region (`aria-live="polite"`) for routine score changes; assertive region (`aria-live="assertive"`) for wickets and innings endings (debounced to avoid screen-reader spam).
  - Visible focus rings, skip-to-content link, Escape-key modal close, `prefers-reduced-motion` disables pulse animations on live indicator.
  - Minimum 4.5:1 text contrast; status never conveyed by color alone (icons + text labels for `W`, `4`, `6`, `WD`, `NB`, `LOCKED`, `OFFLINE`).
- **Required UI States (Every Async Panel):** Loading skeleton, Error banner with Retry button, Empty state with helpful prompt, Degraded/Offline/Reconnecting banner.

### 3.4 PWA & Bonus Frontend Capabilities
- **B1 — Wicket Notifications:** Requests `Notification.requestPermission()` only after explicit user toggle click (never on page load). Deduplicates by `eventId` stored in a small in-memory Set + `sessionStorage`. Uses Service Worker `showNotification` when available, with in-app toast fallback.
- **B2 — Offline PWA Scorecard:** Manifest (`display: standalone`) + Service Worker caches static shell (cache-first with versioned cache key) and latest match snapshot GET (network-first with cached fallback). Mutations (chat, predictions, Ask AI, admin scoring) are explicitly disabled offline with clear UI hint.
- **B3 — Voice Ask the Match:** Feature-detects `window.SpeechRecognition || window.webkitSpeechRecognition`. Captures interim + final transcript into the Ask the Match input so users can verify/edit before sending (preventing misheard stats queries). Optional TTS playback button using `window.speechSynthesis`.

---

## 4. Cricket Scoring Engine Design (M2)

The scoring engine in `server/src/engine/cricketEngine.js` is a **pure, side-effect-free module** so every edge case can be exhaustively unit tested with Jest.

### 4.1 Core Data Representation
- `legalBalls`: Integer count of legal deliveries bowled in the innings (single source of truth).
- Display overs: `formatOvers(legalBalls) = "${Math.floor(legalBalls / 6)}.${legalBalls % 6}"`.
- `currentOverIndex`: 1-based over number currently being bowled = `Math.floor(legalBalls / 6) + 1`.
- `ballInOver`: Within-over sequence (legal deliveries are `1..6`; extras like wides/no-balls increment `deliverySubIndex` so every delivery in an over has a unique deterministic label, e.g., `4.3` vs `4.3wd1`).
- `freeHitActive`: Boolean flag indicating whether the **next legal delivery** is a free hit.

### 4.2 Delivery Processing Rules
Given `{ type, runsOffBat, extraRuns, wicket, battersSwappedBeforeDismissal }`:

| Extra Type | Legal Ball? | Team Runs Added | Batter Runs | Batter Balls Faced | Bowler Runs Charged | Bowler Legal Ball | Triggers Next Free Hit? |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `none` (normal) | Yes | `runsOffBat` | `runsOffBat` | +1 | `runsOffBat` | +1 | Clears `freeHitActive` |
| `wide` | No | `1 + extraRuns` | 0 | 0 | `1 + extraRuns` | 0 | No (preserves `freeHitActive`) |
| `no_ball` (off bat) | No | `1 + runsOffBat` | `runsOffBat` | +1 | `1 + runsOffBat` | 0 | Sets `freeHitActive = true` |
| `no_ball` (bye/leg-bye) | No | `1 + extraRuns` | 0 | +1 | `1` | 0 | Sets `freeHitActive = true` |
| `bye` | Yes | `extraRuns` | 0 | +1 | 0 | +1 | Clears `freeHitActive` |
| `leg_bye` | Yes | `extraRuns` | 0 | +1 | 0 | +1 | Clears `freeHitActive` |
| `penalty` | No | `extraRuns` (default 5) | 0 | 0 | 0 | 0 | No |

### 4.3 Dismissal & Free Hit Validation Rules
- **Valid dismissals on a Free Hit:** `run_out`, `obstructing_field`, `timed_out`, `handled_ball` (wait: under modern MCC Laws, only `run_out`, `hit_ball_twice`, `obstructing_field` apply to batters on a no-ball/free hit — engine validates against the allowed list and rejects illegal combinations with `422 INVALID_DELIVERY`).
- **Valid dismissals on a Wide:** `stumped`, `run_out`, `hit_wicket`, `obstructing_field`.
- **Valid dismissals on a No-Ball:** `run_out`, `obstructing_field`.
- **Bowler wicket credit:** Awarded for `bowled`, `caught`, `lbw`, `stumped`, `hit_wicket`. **Not** awarded for `run_out`, `retired_out`, `obstructing_field`, `timed_out`.
- **Strike rotation on dismissal:**
  - If `caught` (MCC Laws 2022 update): incoming batter takes striker's end, *unless* it is the final legal ball of the over (then over-end rotation puts non-striker on strike).
  - If `run_out`: honors explicit `dismissedBatterId` and `battersCrossed` flag to determine surviving batter's end before applying over-end swap.
  - All other non-crossing dismissals: incoming batter replaces dismissed batter at striker's end before over-end swap.

### 4.4 Strike Rotation & Over Completion
1. Count completed **physical runs** crossed (`runsOffBat` for normal/no-ball-off-bat, `extraRuns` for bye/leg-bye/wide).
2. If physical runs are **odd**, swap `strikerId` ↔ `nonStrikerId`.
3. If `isLegal && legalBalls % 6 === 0` (end of over):
   - Finalize over summary; compute **maiden** (6 legal balls, 0 runs charged to bowler — note byes/leg-byes do *not* spoil a maiden, wides/no-balls *do* spoil a maiden).
   - Swap `strikerId` ↔ `nonStrikerId`.
   - Record `lastBowlerId` so engine enforces rule preventing the same bowler from bowling consecutive overs.
   - Emit domain triggers: `OVER_COMPLETED` (triggers prediction settlement for completed over & lock check for next over).

### 4.5 Innings & Match Completion Conditions
- **1st Innings ends** when: `wickets >= maxWickets` (default `10`, or `squadSize - 1`) **OR** `legalBalls >= totalOvers * 6` **OR** admin declares/ends innings. Sets `target = runs + 1`.
- **2nd Innings ends** when: `runs >= target` (chasing team wins by `maxWickets - wickets` wickets) **OR** `wickets >= maxWickets` **OR** `legalBalls >= totalOvers * 6`.
  - If `runs < target - 1`: batting-first team wins by `(target - 1) - runs` runs.
  - If `runs === target - 1`: `TIED` (Super Over optional post-MVP extension).
- **Rates Calculation:**
  - `CRR = legalBalls > 0 ? round((runs * 6) / legalBalls, 2) : 0`
  - `RRR = (inningsNumber === 2 && ballsRemaining > 0) ? round(((target - runs) * 6) / ballsRemaining, 2) : null`

### 4.6 Undo / Correction Integrity
`ScoringService.undoLastDelivery(matchId)` marks the latest `BallEvent` as reverted (or deletes within transaction while writing an audit log entry), replays the remaining ordered `BallEvent` documents through `cricketEngine.replayInnings()`, overwrites the `Innings` / `Match` materialized snapshot, emits a `SCORE_CORRECTION` WS event with a **new higher `seq`**, and recalculates any affected unsettled predictions. Never decrements `seq`.

---

## 5. Real-Time WebSocket & Redis Scaling Architecture (M3 + G1)

### 5.1 Event Ordering & Sequence Guarantee
- Every match maintains a **strictly monotonic integer `seq`** (`1, 2, 3, ...`) stored in MongoDB (`Match.lastSeq`) and updated atomically via `$inc: { lastSeq: 1 }` (or inside the same MongoDB transaction as the domain write).
- In a single-writer-per-match architecture (recommended for both 50 and 100k fans), all score/status mutations for a given `matchId` execute sequentially through a per-match lock (in-process mutex in single-node mode; Redis distributed lock/lease in multi-node mode).
- Every outbound match event is persisted in `match_events` (`{ matchId, seq, type, payload, createdAt }`) **before** publishing to the Event Bus.

### 5.2 Reconnect Replay Flow (M3)
```mermaid
sequenceDiagram
    participant C as Client (ws)
    participant WS as WS Gateway Node
    participant R as Redis Cache / Streams
    participant DB as MongoDB (match_events)

    Note over C: Connection drops at lastSeq = 41
    Note over C: Reconnects with backoff
    C->>WS: HTTP Upgrade (Origin check + ticket/cookie)
    WS-->>C: 101 Switching Protocols
    C->>WS: { type: "resume", matchId, lastSeq: 41 }
    WS->>R: Check cached events for matchId (seq > 41)
    alt Cache covers range (42..45)
        R-->>WS: Events [42, 43, 44, 45]
    else Cache miss / cold restart
        WS->>DB: Query match_events where seq > 41 limit 200
        DB-->>WS: Events [42..45] (or >200 gap)
    end
    alt Gap within replay limit (<= 200)
        WS-->>C: Replay events 42..45 (with replayed: true)
        WS-->>C: { type: "resume.complete", matchId, currentSeq: 45 }
    else Gap too large or lastSeq invalid
        WS-->>C: { type: "snapshot.required", matchId, currentSeq, reason }
        Note over C: Client fetches GET /matches/:id/snapshot & resumes
    end
```

### 5.3 Multi-Node Redis Pub/Sub Design (G1)
- **Channel Naming:** `krikbuzz:match:{matchId}:events` (score, ball, commentary, wicket, prediction lock/result, summary, match status) and `krikbuzz:match:{matchId}:chat` (chat messages & moderation actions).
- **Publish Path:** Service commits to MongoDB → updates Redis hot replay ring (`XADD` capped with `MAXLEN ~ 500` or sorted set / list) → publishes JSON envelope to Redis channel.
- **Subscribe Path:** Each WS Gateway node holds **one** shared Redis subscriber per active `matchId` that currently has `>= 1` local WS clients connected. On zero local subscribers, the node unsubscribes from Redis to save broker memory.
- **Idempotency & Ordering at Gateway:** Nodes do not assume cross-channel ordering. Chat frames carry server timestamps and `messageId`; match state frames carry strict `seq`. Clients ignore already-applied `seq` and request replay on gaps.
- **Graceful Degradation:** Controlled by `REDIS_ENABLED` and runtime health monitor. If Redis is disabled (dev) or momentarily disconnected, `eventBusService` falls back to local Node `EventEmitter` and `/api/v1/health` reports `redis: "degraded"`.

### 5.4 Scaling from 50 Clients to 100,000 Fans
1. **Tier Separation:** Split REST API, WS Gateways, and single-writer Scorer/Simulator Worker.
2. **Connection Capacity:** 100,000 WS connections ÷ ~5,000–8,000 active conns/pod = 13–20 stateless Node pods behind an L7 load balancer (ALB/Nginx/Envoy) with tuned OS file descriptors (`ulimit -n`), TCP keepalives, and disabled/tuned `perMessageDeflate`.
3. **Coalesced Broadcasts & Binary/Compact JSON:** Pre-serialize each event JSON string **once per gateway pod** rather than calling `JSON.stringify` per socket (massive CPU win).
4. **Chat Sharding at Scale:** A single global room for 100k fans is unreadable and bandwidth-prohibitive (`10 msg/s × 100k = 1M msg/s`). Partition fan chat into rooms (`shardId`, e.g., 500–2,000 users/room) with sticky or consistent-hash assignment while keeping the **scoreboard/ball feed global**.
5. **Read Path Offloading:** Put Cloudflare/CDN micro-caching (`s-maxage=1..2s`) in front of `GET /matches`, `GET /matches/:id/snapshot`, and `GET /leaderboard` so traffic spikes during wickets never hit MongoDB directly.
6. **AI Fan-Out Protection:** Commentary, innings summaries, and popular Ask the Match responses are generated **once**, cached in MongoDB/Redis, and served to all 100,000 fans (zero per-viewer LLM multiplication).

---

## 6. Automatic Demo Match Simulator Design

- **Purpose:** Continuously demonstrates live scoring, WebSocket replay, prediction locking/settlement, AI commentary, and innings summary without manual clicking or fake API stubs.
- **Architecture:**
  - `SimulatorService` holds a registry of active match timers (`matchId -> { timerId, speedMultiplier, state, ownerNodeId }`).
  - Multi-node safety: Acquires Redis lease (`krikbuzz:sim:lock:{matchId}`, TTL 30s, renewed every 10s) so only one Node process ever drives a given match.
  - Each tick calls `simulatorModel.pickNextDelivery(inningsState, matchContext)` to produce a realistic delivery input (`runsOffBat`, `extraType`, `wicket`, etc.).
  - Passes that input straight into **`scoringService.recordDelivery()`** — zero shortcuts!
- **Phase-Aware Probability Profile (T20 Example):**
  - *Powerplay (1–6):* Higher boundary rate (~20%), moderate wicket risk (~4–5%), low extras (~5%).
  - *Middle (7–15):* High rotation (1s/2s ~48%), lower risk (~3–4%), moderate boundaries (~12%).
  - *Death (16–20):* Aggressive boundaries/sixes (~24%), elevated wicket risk (~7–8%), slightly higher wide/no-ball pressure (~7%).
  - *Chase modifier:* If 2nd innings `RRR > 10`, boosts both boundary and wicket weights slightly for realistic drama.
- **Innings Break & Auto-Reset Guard:** Supports configurable pause duration (`SIMULATOR_BREAK_SECONDS`, default `15s`) before auto-starting Innings 2, and stops cleanly on `COMPLETED` (never auto-deletes historical matches).
- **Speed Control:** Admin may adjust interval between `1000ms` (fast demo; automatically throttles routine AI commentary calls to protect Gemini quota) and `15000ms` (broadcast pace).

---

## 7. Security Architecture

| Surface | Control |
| :--- | :--- |
| **Authentication (M1)** | `bcrypt` (cost 12); JWT access token (`15m`, `HS256`, issuer & audience checked); HttpOnly + `SameSite=Lax` + `Secure` (prod) refresh cookie stored hashed in DB (`refresh_tokens` / `tokenVersion` revocation on logout). |
| **Authorization (M1)** | Middleware `requireRole('admin')` applied on all scoring, match CRUD, simulator, moderation, and summary-regen routes. Client-supplied `role` stripped by Zod schemas. |
| **WebSocket Auth & CSWSH** | Upgrade handler validates `Origin` against strict `ALLOWED_ORIGINS`. Authenticated features (chat, predictions, user acks) require a short-lived single-use WS ticket (`POST /api/v1/auth/ws-ticket`, 30s TTL stored in Redis/memory) or verified HttpOnly cookie. Anonymous read-only spectators may subscribe strictly to public match/score streams with lower connection/IP rate limits. |
| **Input & Query Safety** | Zod validation on every REST body, query, param, and WS frame; reject unknown keys; explicit Mongoose field projection; disallow `$where` / operator injection; payload size caps (`express.json({ limit: '100kb' })`, `ws maxPayload: 16384`). |
| **HTTP Hardening** | `helmet` security headers (CSP configured for Vite/Gemini/PWA), strict CORS allowlist, per-route rate limiters (`auth`, `chat`, `predictions`, `ask-ai`, global). |
| **AI Safety (M5/M6/G2)** | Untrusted user inputs wrapped in clear boundary tags; strict system prompt refusing instruction overrides; JSON schema output validation; server verifies all cited `refId` values belong to the retrieved DB snapshot; zero PII (emails, password hashes, tokens) ever sent to Gemini. |
| **Auditability** | Admin actions (manual ball edit/undo, simulator control, chat removal, match status change, manual summary regen) recorded in `audit_logs` with `actorId`, `action`, `targetId`, `reason`, `ip`, `requestId`. |
| **Observability** | Structured JSON logging (`pino` / `winston` with secret redaction), `X-Request-Id` propagation, `/api/v1/health` (liveness) & `/api/v1/health/ready` (Mongo + Redis checks), basic metrics hooks (active WS conns, events/sec, replay count, Gemini latency/error/token count). |
