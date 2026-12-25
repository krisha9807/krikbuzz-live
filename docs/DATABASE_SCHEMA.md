# Krikbuzz Live — Database Schema & Indexing Specification

> **Database Engine:** MongoDB (6.x+ / Atlas compatible, replica set recommended for multi-document transactions)  
> **ODM:** Mongoose  
> **Companion Docs:** [PROJECT_PLAN.md](file:///c:/Users/Krisha%20Chaudhari/OneDrive/Desktop/Krikbuzz%20Live/krikbuzz-live/docs/PROJECT_PLAN.md) · [ARCHITECTURE.md](file:///c:/Users/Krisha%20Chaudhari/OneDrive/Desktop/Krikbuzz%20Live/krikbuzz-live/docs/ARCHITECTURE.md) · [API_DOCUMENTATION.md](file:///c:/Users/Krisha%20Chaudhari/OneDrive/Desktop/Krikbuzz%20Live/krikbuzz-live/docs/API_DOCUMENTATION.md)

---

## 1. Design Principles

1. **Append-Only Canonical Log + Materialized Read Snapshot:** Ball deliveries (`ball_events`) and real-time envelopes (`match_events`) are append-only (corrections mark `isReverted: true` with an audit entry). The `matches` document stores a materialized scoreboard snapshot for single-query `GET /matches/:matchId/snapshot` reads.
2. **No Unbounded Document Growth:** Ball events, chat messages, predictions, and WS replay events live in their **own collections** indexed by `matchId` — never embedded as unbounded arrays inside `Match`.
3. **Server-Authoritative Uniqueness & Time:** Unique compound indexes enforce invariants (one email per user, one prediction per user per over, unique monotonic `seq` per match) even under concurrent requests.
4. **Zero Sensitive Leaks:** Password hashes, refresh token hashes, and internal moderation details are marked `select: false` in Mongoose and stripped by DTO serializers.

---

## 2. Entity Relationship Overview

```mermaid
erDiagram
    USERS ||--o{ REFRESH_TOKENS : holds
    USERS ||--o{ PREDICTIONS : submits
    USERS ||--o{ LEADERBOARD_ENTRIES : ranks
    USERS ||--o{ CHAT_MESSAGES : sends
    USERS ||--o{ AUDIT_LOGS : performs

    MATCHES ||--o{ BALL_EVENTS : records
    MATCHES ||--o{ MATCH_EVENTS : emits
    MATCHES ||--o{ OVER_WINDOWS : opens
    MATCHES ||--o{ PREDICTIONS : hosts
    MATCHES ||--o{ LEADERBOARD_ENTRIES : aggregates
    MATCHES ||--o{ CHAT_MESSAGES : scopes
    MATCHES ||--o{ INNINGS_SUMMARIES : summarizes
    MATCHES ||--o{ AI_QUERY_LOGS : answers
```

---

## 3. Collection Schemas

### 3.1 `users` (M1)
Stores registered fans and server-provisioned admins.

```js
{
  _id: ObjectId,
  username: String,          // 3..24 chars, alphanumeric + underscore, unique (case-insensitive via lower field)
  usernameLower: String,     // normalized lowercase for unique index
  email: String,             // normalized lowercase, unique
  passwordHash: String,      // bcrypt cost 12 (select: false)
  role: String,              // enum: ['fan', 'admin'], default 'fan' (never accepted from public signup)
  displayName: String,       // 1..40 chars
  isActive: Boolean,         // default true
  isChatMutedUntil: Date,    // nullable, admin moderation mute expiry
  tokenVersion: Number,      // default 0; incremented on logout-all / password change
  notificationPrefs: {
    wickets: Boolean         // default true (used by B1)
  },
  lastLoginAt: Date,
  createdAt: Date,
  updatedAt: Date
}
```
**Indexes:**
- `{ email: 1 }` — `unique: true`
- `{ usernameLower: 1 }` — `unique: true`
- `{ role: 1, isActive: 1 }`

---

### 3.2 `refresh_tokens` (M1)
Tracks hashed refresh tokens for rotation and explicit logout revocation.

```js
{
  _id: ObjectId,
  userId: ObjectId,          // ref: 'users'
  tokenHash: String,         // SHA-256 hash of opaque token (never raw token)
  userAgent: String,
  ip: String,
  expiresAt: Date,
  revokedAt: Date,           // nullable
  replacedByTokenHash: String, // nullable (rotation chain audit)
  createdAt: Date
}
```
**Indexes:**
- `{ tokenHash: 1 }` — `unique: true`
- `{ userId: 1, revokedAt: 1 }`
- `{ expiresAt: 1 }` — `expireAfterSeconds: 0` (MongoDB TTL auto-cleanup)

---

### 3.3 `matches` (M2 + M3 + Simulator)
Core match metadata, team squads (bounded: max 15 players/side), toss, simulator metadata, monotonic `lastSeq`, and **materialized innings scoreboard snapshots**.

```js
{
  _id: ObjectId,
  slug: String,              // unique readable key, e.g., 'ind-vs-aus-2026-t20-1'
  title: String,             // e.g., 'India vs Australia - 1st T20I'
  venue: String,
  format: String,            // enum: ['T20', 'ODI', 'CUSTOM'], default 'T20'
  totalOvers: Number,        // e.g., 20 (range: 1..50; allows fast 2/5-over demo matches)
  maxWickets: Number,        // default 10 (derived as min(10, squadSize - 1))
  source: String,            // enum: ['MANUAL', 'SIMULATOR']
  isSimulated: Boolean,      // true when driven by Demo Match Simulator
  status: String,            // enum: ['UPCOMING', 'LIVE', 'INNINGS_BREAK', 'COMPLETED', 'ABANDONED']
  lastSeq: Number,           // default 0; strictly monotonic per-match event counter (M3)

  teams: {
    home: {
      code: String,          // e.g., 'IND'
      name: String,
      colorHex: String,      // UI accent (validated hex)
      squad: [{
        playerId: String,    // stable ID within match, e.g., 'p_ind_01'
        name: String,
        role: String,        // enum: ['BATTER', 'BOWLER', 'ALL_ROUNDER', 'WICKET_KEEPER']
        battingOrder: Number
      }]
    },
    away: { /* identical shape */ }
  },

  toss: {
    winnerSide: String,      // enum: ['home', 'away', null]
    decision: String         // enum: ['BAT', 'BOWL', null]
  },

  currentInningsNumber: Number, // 0 (upcoming), 1, or 2
  target: Number,               // set on innings 1 completion (innings1.runs + 1)

  inningsSnapshots: [{       // max length 2 (bounded!)
    inningsNumber: Number,   // 1 or 2
    battingSide: String,     // 'home' | 'away'
    bowlingSide: String,     // 'home' | 'away'
    status: String,          // 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED'
    runs: Number,            // default 0
    wickets: Number,         // default 0
    legalBalls: Number,      // default 0 (authoritative over counter)
    oversDisplay: String,    // e.g., '14.3'
    runRate: Number,         // CRR
    requiredRunRate: Number, // RRR (innings 2 only)
    freeHitActive: Boolean,
    extras: {
      total: Number,
      wides: Number,
      noBalls: Number,
      byes: Number,
      legByes: Number,
      penalties: Number
    },
    strikerId: String,
    nonStrikerId: String,
    currentBowlerId: String,
    lastBowlerId: String,
    battingCard: [{
      playerId: String,
      name: String,
      runs: Number,
      balls: Number,
      fours: Number,
      sixes: Number,
      strikeRate: Number,
      status: String,        // 'YET_TO_BAT' | 'NOT_OUT' | 'OUT'
      dismissalText: String, // e.g., 'c Kohli b Starc'
      dismissalType: String,
      bowlerId: String,
      fielderId: String
    }],
    bowlingCard: [{
      playerId: String,
      name: String,
      legalBalls: Number,
      oversDisplay: String,
      maidens: Number,
      runsConceded: Number,
      wickets: Number,
      wides: Number,
      noBalls: Number,
      economy: Number
    }],
    fallOfWickets: [{
      wicketNumber: Number,
      runsAtFall: Number,
      oversDisplay: String,
      playerId: String,
      playerName: String,
      ballEventId: ObjectId
    }],
    currentOverBalls: [{     // max ~10-12 deliveries for quick UI over strip
      label: String,         // e.g., '0', '1', '4', '6', 'W', 'WD', 'NB+4'
      eventId: ObjectId,
      isWicket: Boolean,
      isBoundary: Boolean
    }],
    completedOvers: [{       // max 50 items
      overNumber: Number,
      bowlerId: String,
      runs: Number,
      wickets: Number,
      isMaiden: Boolean
    }],
    startedAt: Date,
    endedAt: Date
  }],

  result: {
    winnerSide: String,      // 'home' | 'away' | 'TIE' | 'NO_RESULT' | null
    summaryText: String,     // e.g., 'India won by 6 wickets'
    marginType: String,      // 'RUNS' | 'WICKETS' | null
    marginValue: Number
  },

  simulatorState: {
    state: String,           // 'IDLE' | 'RUNNING' | 'PAUSED' | 'INNINGS_BREAK' | 'COMPLETED'
    intervalMs: Number,      // default 4000 (min 1000, max 15000)
    ownerNodeId: String,     // instance running active timer
    breakEndsAt: Date,       // nullable
    lastTickAt: Date
  },

  scheduledStartAt: Date,
  startedAt: Date,
  completedAt: Date,
  createdBy: ObjectId,       // ref: 'users' (admin)
  createdAt: Date,
  updatedAt: Date
}
```
**Indexes:**
- `{ slug: 1 }` — `unique: true`
- `{ status: 1, scheduledStartAt: -1 }`
- `{ updatedAt: -1 }`

---

### 3.4 `ball_events` (M2 + M6 + G2)
Authoritative, append-only ball-by-ball delivery log. Source for scoreboard rebuilds, Ask the Match citations, and innings summaries.

```js
{
  _id: ObjectId,
  matchId: ObjectId,         // ref: 'matches'
  inningsNumber: Number,     // 1 | 2
  eventIndex: Number,        // strictly increasing delivery counter within innings (1, 2, 3...)
  overNumber: Number,        // 1-based over number
  legalBallNumber: Number,   // 0..6 (0 if wide/no-ball before first legal ball; otherwise current legal ball in over)
  deliverySubIndex: Number,  // 1..N within same legal position (for consecutive wides/no-balls)
  oversDisplay: String,      // e.g., '12.4'
  label: String,             // short chip e.g., '4', 'W', '1wd', 'nb+6'
  seq: Number,               // match seq assigned when broadcast

  batterId: String,
  nonStrikerId: String,
  bowlerId: String,

  runsOffBat: Number,        // 0..6 (rarely higher via overthrows)
  extraType: String,         // enum: ['none', 'wide', 'no_ball', 'bye', 'leg_bye', 'penalty']
  extraRuns: Number,         // additional runs (excluding automatic 1 for wide/no-ball)
  totalRuns: Number,         // exact team runs added on this delivery
  isLegal: Boolean,
  isFreeHit: Boolean,        // true if this delivery itself was a free hit
  isBoundaryFour: Boolean,
  isBoundarySix: Boolean,

  wicket: {
    isWicket: Boolean,
    dismissalType: String,   // null | 'bowled' | 'caught' | 'lbw' | 'run_out' | 'stumped' | 'hit_wicket' | 'retired_out' | 'obstructing_field' | 'timed_out' | 'handled_ball'
    dismissedBatterId: String,
    fielderId: String,
    bowlerCredited: Boolean,
    battersCrossed: Boolean,
    incomingBatterId: String,
    description: String
  },

  snapshotAfter: {           // compact point-in-time totals for fast citations & replay
    runs: Number,
    wickets: Number,
    legalBalls: Number,
    oversDisplay: String
  },

  commentary: {
    text: String,            // populated synchronously with template or asynchronously by Gemini
    aiGenerated: Boolean,    // true when Gemini produced it; false for deterministic fallback
    model: String,           // nullable (e.g., value of GEMINI_MODEL)
    status: String,          // 'PENDING' | 'READY' | 'FALLBACK'
    generatedAt: Date
  },

  source: String,            // 'MANUAL' | 'SIMULATOR'
  isReverted: Boolean,       // default false (true if undone by admin)
  revertedAt: Date,
  revertedBy: ObjectId,
  recordedBy: ObjectId,      // admin userId (null if automated simulator tick)
  createdAt: Date
}
```
**Indexes:**
- `{ matchId: 1, inningsNumber: 1, eventIndex: 1 }` — `unique: true`
- `{ matchId: 1, inningsNumber: 1, isReverted: 1, eventIndex: -1 }` (fast latest-balls feed)
- `{ matchId: 1, inningsNumber: 1, overNumber: 1, isReverted: 1 }` (over settlement & Ask the Match over lookups)
- `{ matchId: 1, 'wicket.isWicket': 1, isReverted: 1 }` (Ask the Match wicket queries & summaries)

---

### 3.5 `match_events` (M3 + G1)
Durable per-match real-time event log enabling deterministic sequence-based reconnect replay.

```js
{
  _id: ObjectId,
  matchId: ObjectId,
  seq: Number,               // strictly monotonic per matchId (1, 2, 3...)
  type: String,              // e.g., 'ball.recorded', 'commentary.updated', 'prediction.locked', 'match.status', 'summary.ready', 'score.corrected'
  payload: Mixed,            // compact versioned JSON event payload
  createdAt: Date
}
```
**Indexes:**
- `{ matchId: 1, seq: 1 }` — `unique: true`
- `{ createdAt: 1 }` — `expireAfterSeconds: 604800` (7-day retention; matches remain durable in `matches` & `ball_events`)

*Why separate `match_events` from `ball_events`?* Non-ball updates (commentary edits, prediction locks, match status changes, innings summaries, score corrections) also need monotonic `seq` values for gap-free replay without polluting the cricket scoring ledger.

---

### 3.6 `over_windows` (M4)
Authoritative lifecycle record for each predictable over. Eliminates ambiguity about whether an over is open, locked, settled, or voided.

```js
{
  _id: ObjectId,
  matchId: ObjectId,
  inningsNumber: Number,     // 1 | 2
  overNumber: Number,        // 1..totalOvers
  status: String,            // enum: ['UPCOMING', 'OPEN', 'LOCKED', 'SETTLED', 'VOIDED']
  openedAt: Date,
  lockedAt: Date,            // server timestamp when locked before first delivery
  settledAt: Date,
  voidReason: String,        // nullable (e.g., 'INNINGS_ENDED_EARLY')
  actualOutcome: {           // populated on settlement
    runsScored: Number,
    runsBracket: String,     // '0-4' | '5-8' | '9-12' | '13-16' | '17+'
    wicketInOver: Boolean,
    sixInOver: Boolean,
    legalBallsBowled: Number
  },
  updatedAt: Date
}
```
**Indexes:**
- `{ matchId: 1, inningsNumber: 1, overNumber: 1 }` — `unique: true`
- `{ matchId: 1, status: 1 }`

---

### 3.7 `predictions` (M4)
One user prediction per `(matchId, inningsNumber, overNumber)`.

```js
{
  _id: ObjectId,
  matchId: ObjectId,
  inningsNumber: Number,
  overNumber: Number,
  userId: ObjectId,
  username: String,          // denormalized snapshot for fast reads

  picks: {
    runsBracket: String,     // enum: ['0-4', '5-8', '9-12', '13-16', '17+']
    wicketInOver: Boolean,
    sixInOver: Boolean
  },

  status: String,            // enum: ['SUBMITTED', 'LOCKED', 'SETTLED', 'VOIDED']
  pointsAwarded: Number,     // default 0
  breakdown: {
    runsPoints: Number,      // 0 or 40
    wicketPoints: Number,    // 0 or 30
    sixPoints: Number,       // 0 or 20
    perfectBonus: Number     // 0 or 20
  },
  isPerfectOver: Boolean,    // default false
  settledAt: Date,
  createdAt: Date,
  updatedAt: Date
}
```
**Indexes:**
- `{ matchId: 1, inningsNumber: 1, overNumber: 1, userId: 1 }` — `unique: true` (prevents duplicates under race conditions)
- `{ matchId: 1, userId: 1, createdAt: -1 }` (user prediction history)
- `{ matchId: 1, inningsNumber: 1, overNumber: 1, status: 1 }` (batch settlement scan)

---

### 3.8 `leaderboard_entries` (M4)
Materialized per-match and global (`matchId: null`) standings updated atomically during over settlement for O(log N) leaderboard reads.

```js
{
  _id: ObjectId,
  matchId: ObjectId,         // ObjectId for match leaderboard; null for global leaderboard
  userId: ObjectId,
  username: String,
  displayName: String,
  totalPoints: Number,       // default 0
  predictionsSettled: Number,// default 0
  correctRunsCount: Number,
  correctWicketCount: Number,
  correctSixCount: Number,
  perfectOvers: Number,
  lastPointsAt: Date,        // tie-breaker: earlier wins equal points
  updatedAt: Date
}
```
**Indexes:**
- `{ matchId: 1, userId: 1 }` — `unique: true`
- `{ matchId: 1, totalPoints: -1, perfectOvers: -1, lastPointsAt: 1, userId: 1 }` (covers exact leaderboard ranking query & tie-breakers!)

---

### 3.9 `chat_messages` (M5)
Persistent fan chat history with automated and admin moderation metadata.

```js
{
  _id: ObjectId,
  matchId: ObjectId,
  userId: ObjectId,
  username: String,
  role: String,              // 'fan' | 'admin' (badge display snapshot)
  text: String,              // trimmed, max 300 chars
  clientMessageId: String,   // idempotency key from client
  moderation: {
    state: String,           // enum: ['APPROVED', 'FLAGGED', 'BLOCKED', 'DELETED', 'UNVERIFIED']
    source: String,          // enum: ['RULE_FILTER', 'GEMINI', 'ADMIN', 'FALLBACK']
    reason: String,          // short safe code, e.g., 'SPAM', 'HARASSMENT', 'PHISHING'
    confidence: Number,      // nullable (0..1)
    reviewedBy: ObjectId,    // admin userId if manually moderated
    reviewedAt: Date
  },
  isVisible: Boolean,        // true only when state in ['APPROVED', 'UNVERIFIED'] (admin sees all)
  createdAt: Date
}
```
**Indexes:**
- `{ matchId: 1, isVisible: 1, createdAt: -1, _id: -1 }` (cursor pagination for fan chat)
- `{ matchId: 1, 'moderation.state': 1, createdAt: -1 }` (admin moderation queue)
- `{ matchId: 1, userId: 1, clientMessageId: 1 }` — `unique: true, sparse: true` (idempotent retries)

---

### 3.10 `innings_summaries` (G2)
AI-generated end-of-innings summary containing **strictly three** validated highlights.

```js
{
  _id: ObjectId,
  matchId: ObjectId,
  inningsNumber: Number,     // 1 | 2
  summary: String,           // concise narrative (max ~150 words)
  highlights: [{             // schema validator enforces length === 3
    title: String,           // short headline (max 60 chars)
    detail: String,          // 1–2 grounded sentences
    category: String,        // 'WICKET' | 'PARTNERSHIP' | 'POWER_HITTING' | 'BOWLING' | 'TURNING_POINT' | 'MILESTONE'
    oversRef: String,        // e.g., '16.4' or '12.1-13.6'
    ballEventIds: [ObjectId] // verified refs into ball_events
  }],
  aiGenerated: Boolean,      // false if deterministic fallback used
  model: String,             // nullable
  promptVersion: String,     // e.g., 'innings-summary-v1'
  generatedBy: ObjectId,     // null (auto) or admin userId (regenerated)
  createdAt: Date,
  updatedAt: Date
}
```
**Indexes:**
- `{ matchId: 1, inningsNumber: 1 }` — `unique: true`

---

### 3.11 `ai_query_logs` (M6 + B3)
Optional bounded log for Ask the Match observability, quota accounting, and caching (no raw PII stored).

```js
{
  _id: ObjectId,
  matchId: ObjectId,
  userId: ObjectId,          // nullable for quota hashing if needed
  inputMode: String,         // 'TEXT' | 'VOICE'
  question: String,          // max 300 chars
  questionHash: String,      // normalized SHA-256 for cache lookup
  answer: String,
  citations: [{
    type: String,            // 'BALL' | 'OVER' | 'BATTER' | 'BOWLER' | 'SUMMARY' | 'SCOREBOARD'
    refId: String,
    label: String
  }],
  grounded: Boolean,
  insufficientData: Boolean,
  latencyMs: Number,
  aiGenerated: Boolean,
  model: String,
  matchSeqAtQuery: Number,   // cache validity key (invalidate on newer seq if live query)
  createdAt: Date
}
```
**Indexes:**
- `{ matchId: 1, questionHash: 1, matchSeqAtQuery: -1 }` (hot FAQ cache)
- `{ userId: 1, createdAt: -1 }` (quota auditing)
- `{ createdAt: 1 }` — `expireAfterSeconds: 2592000` (30-day TTL)

---

### 3.12 `audit_logs` (Security & Admin)
Immutable trail of privileged actions.

```js
{
  _id: ObjectId,
  actorId: ObjectId,
  actorRole: String,
  action: String,            // e.g., 'MATCH_CREATED', 'BALL_UNDONE', 'SIM_STARTED', 'CHAT_DELETED', 'SUMMARY_REGENERATED'
  targetType: String,        // 'MATCH' | 'BALL' | 'CHAT' | 'USER' | 'SUMMARY'
  targetId: String,
  metadata: Mixed,           // minimal redacted diff/reason
  requestId: String,
  ip: String,
  createdAt: Date
}
```
**Indexes:**
- `{ targetType: 1, targetId: 1, createdAt: -1 }`
- `{ actorId: 1, createdAt: -1 }`
- `{ createdAt: 1 }` — `expireAfterSeconds: 7776000` (90-day TTL)

---

## 4. Redis Key & Data Structure Design (G1)

When `REDIS_ENABLED=true`, Redis handles transient scaling state (never the sole durable copy):

| Key Pattern | Type | TTL | Purpose |
| :--- | :--- | :--- | :--- |
| `krikbuzz:match:{matchId}:events` | Pub/Sub channel | n/a | Cross-instance real-time match event broadcast |
| `krikbuzz:match:{matchId}:chat` | Pub/Sub channel | n/a | Cross-instance fan chat & moderation broadcast |
| `krikbuzz:match:{matchId}:stream` | Stream (`MAXLEN ~ 500`) | 24h | Fast hot replay buffer for reconnect catch-up |
| `krikbuzz:match:{matchId}:snapshot` | String (JSON) | 10s (invalidated on write) | Hot read cache for high-traffic GET snapshot |
| `krikbuzz:match:{matchId}:lock` | String (mutex token) | 10s | Single-writer scoring lock per match |
| `krikbuzz:sim:lock:{matchId}` | String (nodeId) | 30s (renewed 10s) | Ensures only one pod runs simulator timer |
| `krikbuzz:ws-ticket:{ticketId}` | String (`JSON {userId, role}`) | 30s (single-use `GETDEL`) | Short-lived WS authentication ticket |
| `krikbuzz:rl:{scope}:{key}` | Sorted Set / Hash | Window duration | Distributed sliding-window rate limiter |
| `krikbuzz:ai:cache:{matchId}:{hash}` | String (JSON) | 60s–300s | Cache for repeated Ask the Match questions |

---

## 5. Transaction & Consistency Strategy

- **MongoDB Replica Set (Staging/Prod/Atlas):** Wrap `recordDelivery` in a multi-document transaction updating `ball_events` (insert), `matches` (`$inc: lastSeq`, snapshot update), `match_events` (insert), and `over_windows` (lock transition on ball 1 / settle status on ball 6). Publish to Redis **after** transaction commit.
- **Standalone MongoDB Fallback (Local Dev/CI without RS):** Use per-match in-process mutex + write `ball_events` first + atomic `matches` update with `lastSeq` + `match_events` insert; startup reconciliation checks for any mismatch between `matches.lastSeq` and max `match_events.seq`. (Jest integration tests will use `mongodb-memory-server` or replica-set config when testing transactions.)
- **Over Settlement Idempotency:** Atomic `findOneAndUpdate({ matchId, inningsNumber, overNumber, status: 'LOCKED' }, { $set: { status: 'SETTLED', ... } })` guarantees exactly one worker awards points and increments `leaderboard_entries`.
