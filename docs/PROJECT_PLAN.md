# Krikbuzz Live — Project Plan

> **Document Status:** Architecture & Planning Baseline (Awaiting Approval before Phase 1)  
> **Repository:** `krikbuzz-live` (`https://github.com/krisha9807/krikbuzz-live.git`)  
> **Current Repository Baseline:** Commit `32554d1` (`Initial commit` — contains `README.md` only; Node `.gitignore` and MIT `LICENSE` were not present at inspection time and should be verified/added prior to Phase 1 code commits).  
> **Scope Rule:** Planning artifacts only. No application source code, seed scripts, fake data, or mock APIs are created in this phase.

---

## 1. Executive Summary

**Krikbuzz Live – Real-Time Cricket Match Centre** is a full-stack, event-driven live cricket platform designed to deliver accurate ball-by-ball scoring, low-latency real-time fan experiences, interactive next-over predictions, moderated fan chat, and database-grounded Google Gemini AI features.

The system is architected around two core engineering principles:
1. **Single Source of Truth & Deterministic State:** Every score mutation passes through a pure, server-side **Cricket Scoring Engine** backed by MongoDB persistence and monotonic sequence numbering. Neither the client nor the AI layer can mutate match state.
2. **Graceful Real-Time & AI Degradation:** Real-time broadcasting uses native WebSockets (`ws`) with sequence-based replay so transient disconnects never drop deliveries. AI calls (commentary, chat moderation, Ask the Match, innings summaries) run through isolated, timeout-bounded adapters with deterministic fallbacks so core scoring never stalls.

---

## 2. Goals & Non-Goals

### 2.1 Goals
- Deliver every mandatory requirement (**M1–M7**), scaling/growth goal (**G1–G2**), and specified bonus feature (**B1–B3**) on the exact mandated tech stack.
- Maintain strict separation between domain logic (scoring engine, prediction engine, simulator), infrastructure (MongoDB, Redis, `ws`, Gemini API), and transport (Express REST controllers, WS handlers).
- Support **50 simultaneous real-time clients** reliably on a single-node deployment with clear, measured resource budgets, and provide an actionable horizontal scaling path toward **100,000 concurrent fans**.
- Ensure security by default: server-side RBAC, origin-validated WebSockets, server-authoritative timestamps/locks, rate limiting, prompt-injection defenses, and zero secrets in client bundles.

### 2.2 Non-Goals (Out of Scope for Initial Build)
- Real-money wagering or gambling integrations (predictions are free-to-play points only).
- Scraping third-party proprietary cricket feeds or unauthorized live data APIs.
- Video/audio live match streaming.
- Native iOS/Android binaries (mobile experience is delivered via responsive UI + installable PWA).
- Replacing `ws` with Socket.IO or introducing unnecessary microservices for the MVP.

---

## 3. Repository & Tech Stack Contract

### 3.1 Mandated Tech Stack
| Layer | Technology | Rationale / Usage |
| :--- | :--- | :--- |
| Frontend | **React.js + Vite** | Fast dev/build pipeline, component-based SPA, easy PWA integration |
| Styling | **Tailwind CSS** | Utility-first responsive design system, accessible tokens, dark/light readiness |
| Backend | **Node.js + Express.js** | REST API surface, middleware pipeline, modular domain services |
| Database | **MongoDB + Mongoose** | Document store for match snapshots, ball-by-ball logs, chat, predictions, AI logs |
| Real-Time | **Native WebSocket (`ws`)** | Lightweight RFC 6455 sockets, explicit heartbeat, sequence replay, low overhead |
| Scaling (G1) | **Redis** (`ioredis` or `redis`) | Pub/Sub fan-out across WS nodes, distributed rate limiting, replay cache/hot reads |
| Authentication | **JWT + bcrypt** | Stateless short-lived access tokens (+ refresh cookie), salted adaptive password hashing |
| AI | **Google Gemini API** | Official SDK behind an adapter layer for commentary, moderation, Q&A, innings summary |
| Testing | **Jest + Supertest** | Unit tests (scoring/prediction engines), REST integration tests, WS replay tests |

### 3.2 Existing Repository Preservation
- `README.md`: Preserved untouched in this planning phase (to be expanded only upon approval in a later documentation phase).
- Node `.gitignore` and MIT `LICENSE`: Requested to be preserved; **inspection finding:** neither file currently exists in local commit `32554d1`. No files were deleted or overwritten. Confirm whether to add standard Node `.gitignore` and MIT `LICENSE` at the start of Phase 1.

---

## 4. Complete Requirements Analysis & Traceability Matrix

| ID | Requirement | Functional Scope | Key Technical Controls | Acceptance Criteria (Summary) |
| :--- | :--- | :--- | :--- | :--- |
| **M1** | Secure authentication & server-side fan/admin roles | Register, login, logout, refresh/session check (`me`), RBAC guards | `bcrypt` (cost 12), signed JWT access token + HttpOnly refresh cookie, role always defaulted to `fan` on register; admin provisioned server-side only | Invalid creds → `401`; fan hitting admin route → `403`; client sending `{ role: "admin" }` cannot escalate privileges |
| **M2** | Persistent ball-by-ball feed & accurate cricket scoreboard | Matches, squads, innings, ball events, extras, wickets, strike rotation, CRR/RRR, batting/bowling cards, fall of wickets, overs (`X.Y`), correction/undo | Pure Cricket Scoring Engine, transactional/atomic persistence in MongoDB, unique `(matchId, inningsNumber, eventIndex)` | Scoreboard matches sum of ball events 100%; wides/no-balls do not advance legal ball count; free hits, run-outs, strike swaps follow MCC Laws |
| **M3** | Real-time WebSocket broadcasting, sequence numbers & reconnect replay | Live score, commentary, chat, prediction lock/result, match status push; heartbeat; reconnect catch-up | Native `ws`, monotonic per-match `seq`, server-assigned `eventId`, durable `match_events` log in MongoDB (+ Redis cache), `client.resume { lastSeq }` | Disconnected client reconnects with `lastSeq` and receives every missed event in order with zero duplicates; out-of-range `lastSeq` triggers full snapshot sync |
| **M4** | Next-over predictions, locking, scoring & leaderboard | User predicts next over outcome (runs range, wicket Y/N, six Y/N — extensible), server-side lock, deterministic scoring, global & per-match leaderboard | Server timestamps only; unique index `(matchId, inningsNumber, overNumber, userId)`; atomic lock transition `OPEN -> LOCKED`; idempotent settlement `LOCKED -> SETTLED` | Submissions after lock return `409 PREDICTION_LOCKED`; duplicate settlement does not double-award points; deterministic tie-breaking |
| **M5** | Real-time fan chat, rate limiting & AI moderation | Match chat room via WS + paginated REST history; spam/rate controls; automated moderation; admin delete/mute | Per-user & per-IP sliding-window limits (Redis when enabled, memory fallback in dev), fast deterministic pre-filter, Gemini moderation adapter, audit logs | Burst above limit → `429` / WS error frame; abusive/spam messages blocked or flagged without crashing chat; admin moderation broadcasts removal |
| **M6** | AI commentary & DB-grounded Ask the Match | Auto commentary on key/all deliveries; natural-language Q&A strictly grounded in persisted match records | Async fire-and-forget commentary queue, timeout + circuit breaker + deterministic template fallback; RAG-style DB context builder with ball/over citations & abstention rules | Commentary delay never slows ball ingestion; Ask the Match refuses questions outside match DB facts and cites supporting overs/balls |
| **M7** | Responsive UI, loading, error, empty & accessibility states | Mobile-first layout, skeletons, error boundaries, retry actions, empty states, WCAG 2.1 AA semantics | Tailwind CSS responsive grid, ARIA live regions for score/wickets, keyboard focus order, `prefers-reduced-motion`, offline/reconnect banners | Usable on 360px mobile to desktop; full keyboard navigation; zero silent failures; clear states for empty/loading/error/reconnecting |
| **G1** | Redis-based WebSocket scaling | Multi-instance Node/WS deployment sharing real-time events, rate limits & hot snapshots | Redis Pub/Sub channel per match (`krikbuzz:match:{matchId}`), instance-agnostic WS nodes, single-writer per match sequencer, graceful standalone fallback | Event emitted on Node A reaches WS client connected to Node B within target latency; Redis disconnect degrades cleanly & alerts health endpoint |
| **G2** | AI innings summary with three highlights | End-of-innings narrative summary plus **exactly three** structured highlights with ball references | Structured JSON output schema validated server-side; persisted in `innings_summaries`; admin regenerate option; deterministic highlight fallback | Completed innings yields 1 summary + array of exactly 3 validated highlights citing valid ball events; survives Gemini outage |
| **B1** | Wicket notifications (Bonus) | Real-time browser/in-app notification when a wicket falls | Web Notifications API (permission opt-in), in-app toast fallback, deduplication key per wicket `eventId`, user mute toggle | Single notification per wicket per tab; respects denied/default browser permission gracefully |
| **B2** | Offline PWA scorecard (Bonus) | Installable app shell + cached read-only latest scorecard when offline | Web App Manifest, Service Worker (app shell cache + API stale-while-revalidate snapshot), IndexedDB/local snapshot metadata (`lastSyncedAt`) | Going offline still renders last cached scorecard with clear offline badge & timestamp; auto-resyncs on reconnect |
| **B3** | Voice Ask the Match (Bonus) | Voice input for Ask the Match with optional spoken answer | Browser Web Speech API (`SpeechRecognition` / `SpeechSynthesis`), feature detection, transcript review/edit, text fallback | Unsupported browsers smoothly fall back to text input; mic permission denial displays actionable message |

---

## 5. Deep-Dive Plans for Core Subsystems

### 5.1 Cricket Scoring Engine (Domain Core)
Full architectural details reside in [ARCHITECTURE.md](file:///c:/Users/Krisha%20Chaudhari/OneDrive/Desktop/Krikbuzz%20Live/krikbuzz-live/docs/ARCHITECTURE.md#4-cricket-scoring-engine-design). Core guarantees:
- Pure, deterministic state transition: `applyDelivery(inningsState, deliveryInput) -> { nextState, ballRecord, derivedStats, triggers }`.
- Supports legal deliveries, `wide`, `no_ball`, `bye`, `leg_bye`, combined extras (e.g., no-ball + bye, wide + runs), penalty runs (optional admin event), `freeHit` carryover (next **legal** delivery only; persists across wides/no-balls), all dismissal types (`bowled`, `caught`, `lbw`, `run_out`, `stumped`, `hit_wicket`, `retired_out`, `obstructing_field`, `timed_out`, `handled_ball`).
- Accurate strike rotation: odd completed runs swap strike, end-of-over swaps strike, both applied sequentially (so 1 run on legal ball 6 keeps the same batter on strike for ball 1 of next over). Handles non-crossing dismissals per MCC Laws 2022 update (new batter takes strike on caught dismissal except at over end).
- Never computes overs with base-10 floating point arithmetic. Stores integer `legalBalls` and formats display overs as `Math.floor(legalBalls / 6) + "." + (legalBalls % 6)`.
- Full `undoLastDelivery` / administrative correction rebuilds derived state from the authoritative ordered `ball_events` log to eliminate drift.

### 5.2 Automatic Demo Match Simulator
The simulator is a **server-side match driver** used for live demonstrations, load testing, and verification without fake frontend data or hardcoded mock APIs.
- **Explicit Labeling:** Matches created by the simulator carry `source: "SIMULATOR"` (vs `"MANUAL"`). The UI surfaces a clear `DEMO / SIMULATED` badge.
- **Same Write Path:** Every simulated delivery invokes the **exact same `ScoringService.recordDelivery()` pipeline** as an admin manual entry — meaning MongoDB persistence, sequence increment, prediction auto-lock/settlement, WS broadcast, Redis publish, and AI commentary triggers are all genuinely exercised end to end.
- **State Machine:** `IDLE -> RUNNING -> PAUSED -> INNINGS_BREAK -> RUNNING (Innings 2) -> COMPLETED`.
- **Realistic Outcome Model:** Configurable probability matrix conditioned on match phase (Powerplay 1–6, Middle 7–15, Death 16–20 for T20; scalable to custom overs), bowling/batting role weights, and target chase pressure (e.g., higher boundary/wicket variance when RRR > CRR).
- **Controls & Auth:** Admin-only REST endpoints (`start`, `pause`, `resume`, `step`, `speed`, `reset/abort`). Configurable delivery interval (e.g., 2s–15s, bounded min/max to prevent runaway Gemini costs).
- **Process Safety:** Single active timer per match using an owner lock (Redis lease in multi-node mode, in-memory map in single-node mode). Clean shutdown cancels timers on `SIGINT`/`SIGTERM` and leaves match state recoverable in MongoDB.

### 5.3 Next-Over Prediction & Leaderboard Logic
To guarantee fairness and prevent race conditions:
- **Markets (per upcoming over):**
  1. `runsBracket`: e.g. `0-4`, `5-8`, `9-12`, `13-16`, `17+` (40 pts exact bracket)
  2. `wicketInOver`: `boolean` (30 pts exact)
  3. `boundaryCountBracket` or `sixInOver`: `sixInOver: boolean` (20 pts exact)
  - Optional exact-match bonus: `+20 pts` when all three selections are correct in the same over (max 110 pts/over).
- **Lifecycle:**
  - `UPCOMING` → opens automatically when over `N-1` reaches its 3rd legal ball (or innings start for over 1, or configured lead window).
  - `LOCKED` → transitions atomically on server when over `N-1` completes its 6th legal ball (or before over `N` accepts its first delivery, even if a wide/no-ball happens first!). **Hard gate inside `ScoringService.recordDelivery`:** if target over's prediction window is still `OPEN`, lock it transactionally before recording ball 1.
  - `SETTLED` → triggered automatically when over `N` finishes its 6th legal ball (or innings ends early via all-out / target chased; partial overs can either be voided/refunded or scored per explicit rule — **design decision:** void predictions for incomplete terminal overs `< 6` legal balls *unless* `wicketInOver` was already hit; simplest fair rule: mark incomplete terminal overs `VOIDED` with 0 points change so all users are treated identically, documented clearly in API & UI).
- **Concurrency & Idempotency:** Unique DB index prevents double predictions; optimistic conditional update (`status: "LOCKED" -> "SETTLED"`) prevents double scoring even if retries/workers collide.
- **Leaderboard Ranking & Tie-Breakers:**
  1. `totalPoints` (descending)
  2. `perfectOvers` (descending — all 3 picks right)
  3. `correctPredictionsCount` (descending)
  4. `earliestAchievedAt` (ascending — timestamp of last scoring event reaching that point total)
  5. `userId` (ascending — deterministic final tie-break)

### 5.4 AI Integrations (Google Gemini API)
All Gemini calls pass through a single server-side `GeminiService` adapter:
- **Model Configuration:** Configured strictly via environment variables (`GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_MODERATION_MODEL`, `GEMINI_TIMEOUT_MS`, `AI_ENABLED`). Never hardcoded in frontend or scattered across controllers.
- **Four Capabilities:**
  1. **Ball-by-Ball & Milestone Commentary (M6):** Short, punchy broadcast-style line. Triggered asynchronously *after* DB commit + WS score broadcast. High-priority events (wickets, boundaries, milestones, last over) always call Gemini (subject to budget); routine dot/single deliveries may use configurable sampling or cache templates to control latency & cost. Failure fallback: deterministic cricket template commentary flagged `aiGenerated: false`.
  2. **Chat Moderation (M5):** Tiered pipeline: (a) fast local rule filter (length, control chars, spam repeats, explicit slur/phishing regex list) runs synchronously in `< 2ms`; (b) Gemini safety classification (`ALLOW | FLAG | BLOCK`, category + confidence) runs for ambiguous/standard messages under strict timeout. Fail-safe policy: if Gemini times out or errors, allow benign-looking messages flagged `pending_review` (or rate-limit cautiously) and log error — never silently drop innocent fan chat or crash WS delivery.
  3. **Database-Grounded Ask the Match (M6 + B3):** No hallucinated stats allowed. Server classifies intent, queries MongoDB for compact authoritative JSON (match header, current scoreboard, batters/bowlers, fall of wickets, last N balls, relevant player/over slices, innings summary), wraps user question inside untrusted delimiters, and instructs Gemini to answer **strictly** from supplied context and return structured JSON `{ answer, citations: [{ type, refId, label }], grounded, insufficientData }`. Server validates every cited ID exists in the supplied context before returning.
  4. **Innings Summary with 3 Highlights (G2):** Triggered on innings end (and admin regenerate). Supplies full innings scorecard + key ball events (wickets, 4s/6s, biggest over, partnerships, milestones). Enforces structured JSON schema with `summary` (max ~120 words) and `highlights` (array length **strictly 3**). Validated via schema check; retries once on invalid JSON; deterministic statistical fallback if unavailable.

---

## 6. Capacity & Scaling Strategy (50 → 100,000 Fans)

| Dimension | Launch / Assignment Target (50 Clients) | Scale Target (100,000 Fans) |
| :--- | :--- | :--- |
| **Compute Topology** | 1 Node.js instance (Express + `ws` on same HTTP server) | Auto-scaled stateless WS Gateway tier (e.g., 10–20 pods at 5k–10k conns/pod) + dedicated REST API tier + single-writer Match Engine/Simulator worker |
| **Memory Estimate** | ~150–300 MB RSS (~30–60 KB/WS conn incl. buffers + ~150 MB Node/app) | ~15–25 GB aggregate WS RAM across pods (`perMessageDeflate` disabled or tuned at high fanout to protect CPU/RAM) |
| **Broadcast Fan-out** | ~1 score event / 3–10s = ~5–17 msgs/sec; chat burst ~20–50 msgs/sec → negligible CPU | 100k × 1 score payload (~0.6 KB) = **~60 MB/s** outbound per ball; fan chat **must be sharded** into room/regional channels or throttled/sampled (cannot broadcast every fan msg to 100k sockets) |
| **Real-Time Backbone** | In-process EventEmitter (or single Redis instance for G1 verification) | Redis Pub/Sub (or Redis Cluster / NATS for >50k conns/topic) + Redis Streams ring buffer for hot replay; MongoDB as durable archive |
| **Read Caching** | MongoDB primary with indexed queries (`< 20ms`) | CDN/Edge cache (`Cache-Control: public, s-maxage=1–2s, stale-while-revalidate=5`) + Redis hot snapshot cache + MongoDB read replicas |
| **Slow Client Protection** | Check `ws.bufferedAmount`; terminate stalled sockets after threshold | Strict backpressure threshold, coalesced latest-score-wins frames for slow clients, drop non-critical chat before score events |
| **AI Cost / Rate Control** | Direct per-event Gemini call with basic cache & timeout | Single-flight deduplication (1 commentary per ball shared by all 100k fans), FAQ answer cache for Ask the Match, strict per-user quotas & token budgets |
| **Database Load** | 1 MongoDB instance (Atlas M0/M10 or local replica set) | MongoDB Replica Set / Sharded cluster keyed by `matchId`; materialized scoreboard snapshots; read-replica routing for history & leaderboards |

*Note:* The 50-client architecture uses the exact same module boundaries and event envelopes as the 100,000-fan design, so scaling is an infrastructure/configuration evolution rather than a rewrite.

---

## 7. Key Risks & Mitigations

| Category | Risk | Severity | Mitigation |
| :--- | :--- | :--- | :--- |
| **Security** | Privilege escalation via forged JWT payload or `role` on signup | Critical | Hardcode `role: 'fan'` at signup; verify JWT signature & algorithm whitelist (`HS256`/`RS256`); check `req.user.role` server-side |
| **Security** | Cross-Site WebSocket Hijacking (CSWSH) / unauthorized WS upgrades | High | Validate `Origin` header allowlist during HTTP upgrade; authenticate WS with HttpOnly cookie or short-lived single-use WS ticket |
| **Security** | Prompt injection in Ask the Match or chat moderation | High | Delimit untrusted text, forbid tool/instruction overrides in system prompt, restrict Gemini context to sanitized DB JSON, validate output schema & citations |
| **Security** | NoSQL injection / XSS in chat & queries | High | Strict Zod/Joi validation on all inputs, reject `$`/`$`-prefixed keys, escape/render text safely in React (never `dangerouslySetInnerHTML`) |
| **Security** | Gemini API key leakage or billing abuse (DoS) | High | Server-side only key, per-user AI rate limits, daily/global circuit breaker, input length caps, cache repeated queries |
| **Integrity** | Race condition: prediction submitted as over starts / double settlement | High | Server timestamps, transactional/conditional lock in scoring pipeline before ball 1, unique DB indexes, idempotent settlement CAS update |
| **Integrity** | Scoreboard drift from ball-event history | High | Single-writer per match, immutable append-only ball log, deterministic rebuild function used on undo/correction and reconciliation tests |
| **Performance** | Slow WS client exhausts Node memory | Medium | Enforce `ws.bufferedAmount` cap, heartbeat ping/pong (30s) with terminate on missed pong, max payload size (`maxPayload: 16KB`) |
| **Performance** | Event loop blocked by AI calls or large leaderboard aggregations | Medium | Async non-blocking AI pipeline, timeout/abort signals, bounded pagination, incremental/materialized leaderboard docs with Redis caching |
| **Reliability** | Redis outage halts real-time updates | Medium | Standalone EventEmitter fallback mode (with clear warning & degraded health status) + automatic Redis reconnect with backoff |
| **Reliability** | MongoDB unavailable or partial write | High | Use MongoDB transactions (replica set) where multi-doc atomicity matters; otherwise write canonical event first with idempotent projection recovery |

---

## 8. Key Architectural Decisions & Open Confirmations

| # | Decision | Proposed Choice | Alternative Considered | Needs User Approval? |
| :--- | :--- | :--- | :--- | :--- |
| D1 | Repository layout | Monorepo with `/server`, `/client`, `/docs` inside `krikbuzz-live/` | Separate repos | Confirm before Phase 1 |
| D2 | Missing `.gitignore` & `LICENSE` | Add standard Node `.gitignore` and MIT `LICENSE` in Phase 1 setup | Leave absent | Confirm before Phase 1 |
| D3 | Incomplete terminal over predictions | Mark `VOIDED` (0 pts) if over ends with `< 6` legal balls | Score partial events | Confirm before Phase 4 |
| D4 | Auth token transport | Short-lived JWT access token (`15m`, memory/header) + HttpOnly `SameSite=Lax` refresh cookie (`7d`) + WS ticket endpoint | Single `localStorage` JWT (less secure against XSS) | Confirm before Phase 1 |
| D5 | Default prediction markets | `runsBracket`, `wicketInOver`, `sixInOver` (+ exact combo bonus) | Single exact-runs market | Confirm before Phase 4 |
| D6 | Chat moderation failure policy | Fail-open with `flagged: false, moderationState: "UNVERIFIED"` + rate limit (strict local filter always runs) | Fail-closed (block all chat on Gemini error) | Confirm before Phase 5 |
| D7 | Gemini SDK & model | Official `@google/genai` SDK; model names driven via `.env` (`GEMINI_MODEL`) | Legacy `@google/generative-ai` | Confirm before Phase 6 |
| D8 | Match format scope | Full support for limited-overs cricket; T20 (20 overs) primary, configurable overs (e.g., 5/10/20/50) for fast demos | Hardcoded T20 only | Confirm before Phase 2 |
