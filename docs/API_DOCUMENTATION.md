# Krikbuzz Live — REST API & WebSocket Contract

> **API Base Path:** `/api/v1`  
> **WebSocket Endpoint:** `wss://<host>/ws` (local dev: `ws://localhost:<PORT>/ws`)  
> **Content-Type:** `application/json` (UTF-8)  
> **Companion Docs:** [PROJECT_PLAN.md](file:///c:/Users/Krisha%20Chaudhari/OneDrive/Desktop/Krikbuzz%20Live/krikbuzz-live/docs/PROJECT_PLAN.md) · [ARCHITECTURE.md](file:///c:/Users/Krisha%20Chaudhari/OneDrive/Desktop/Krikbuzz%20Live/krikbuzz-live/docs/ARCHITECTURE.md) · [DATABASE_SCHEMA.md](file:///c:/Users/Krisha%20Chaudhari/OneDrive/Desktop/Krikbuzz%20Live/krikbuzz-live/docs/DATABASE_SCHEMA.md)

---

## 1. Common Conventions

### 1.1 Standard Success Envelope
```json
{
  "success": true,
  "data": {},
  "meta": {
    "requestId": "req_9f2a1c4b",
    "timestamp": "2026-12-25T10:15:00.000Z"
  }
}
```
Paginated list endpoints add `meta.pagination`:
```json
{
  "nextCursor": "eyJjcmVhdGVkQXQiOi...",
  "hasMore": true,
  "limit": 30
}
```

### 1.2 Standard Error Envelope
```json
{
  "success": false,
  "error": {
    "code": "PREDICTION_LOCKED",
    "message": "Predictions for over 14 are already locked.",
    "details": []
  },
  "meta": {
    "requestId": "req_9f2a1c4b",
    "timestamp": "2026-12-25T10:15:00.000Z"
  }
}
```

### 1.3 Canonical Error Codes
| HTTP | Code | Meaning |
| :--- | :--- | :--- |
| `400` | `VALIDATION_ERROR` | Failed Zod input validation (`details` lists field issues) |
| `401` | `UNAUTHORIZED` | Missing, expired, or invalid JWT / session cookie |
| `401` | `INVALID_CREDENTIALS` | Wrong email or password |
| `403` | `FORBIDDEN` | Authenticated user lacks required server-side role (`admin`) |
| `403` | `USER_MUTED` | User is currently muted from fan chat |
| `404` | `NOT_FOUND` | Match, ball, summary, or resource does not exist |
| `409` | `CONFLICT` | Duplicate email/username or invalid concurrent state transition |
| `409` | `PREDICTION_LOCKED` | Prediction submitted/updated after over lock timestamp |
| `422` | `INVALID_DELIVERY` | Delivery violates cricket rules (e.g., LBW on free hit, consecutive overs by same bowler) |
| `429` | `RATE_LIMITED` | Too many requests (`Retry-After` header included) |
| `503` | `AI_UNAVAILABLE` | Gemini call failed/timed out when no fallback applies |
| `500` | `INTERNAL_ERROR` | Unexpected server error (stack trace never exposed) |

### 1.4 Authentication Headers & Cookies (M1)
- Protected endpoints accept: `Authorization: Bearer <accessToken>`
- Refresh & logout read HttpOnly cookie: `kb_refresh` (`HttpOnly; SameSite=Lax; Secure` in prod; `Path=/api/v1/auth`)
- Rate limit headers returned on limited routes: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`, and `Retry-After` on `429`.

---

## 2. REST API Endpoints

### 2.1 Health & Readiness
| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Public | Liveness probe (`{ status: "ok", uptime }`) |
| `GET` | `/api/v1/health/ready` | Public | Readiness probe: checks MongoDB, Redis (`connected \| disabled \| degraded`), AI config flag |

---

### 2.2 Authentication & Session (M1)
| Method | Path | Auth | Rate Limit | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/register` | Public | 10 / 15m / IP | Register new fan (`role` always forced to `'fan'`) |
| `POST` | `/api/v1/auth/login` | Public | 10 / 15m / IP | Authenticate; returns access token + sets refresh cookie |
| `POST` | `/api/v1/auth/refresh` | Cookie | 30 / 15m / IP | Rotate refresh token cookie; issue new short-lived access token |
| `POST` | `/api/v1/auth/logout` | Auth/Cookie | 30 / 15m / IP | Revoke current refresh token & clear cookie |
| `GET` | `/api/v1/auth/me` | Auth | Standard | Return authenticated user profile & preferences |
| `PATCH` | `/api/v1/auth/me/preferences` | Auth | Standard | Update notification preferences (`wickets: boolean`) |
| `POST` | `/api/v1/auth/ws-ticket` | Auth | 30 / min / User | Mint single-use 30s WebSocket auth ticket (`{ ticket, expiresIn: 30 }`) |

**Example — `POST /api/v1/auth/register` Request:**
```json
{
  "username": "rohit_fan_45",
  "displayName": "Rohit Fan",
  "email": "fan@example.com",
  "password": "StrongPassword123!"
}
```
**Response (`201 Created`):**
```json
{
  "success": true,
  "data": {
    "accessToken": "<jwt>",
    "expiresIn": 900,
    "user": {
      "id": "676b...",
      "username": "rohit_fan_45",
      "displayName": "Rohit Fan",
      "email": "fan@example.com",
      "role": "fan",
      "notificationPrefs": { "wickets": true }
    }
  }
}
```
*(No passwordHash, no tokenVersion exposed. Sending `"role": "admin"` is stripped or rejected with `400 VALIDATION_ERROR`.)*

---

### 2.3 Matches, Scoreboard & Ball-by-Ball Feed (M2)
| Method | Path | Auth | Caching | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/matches` | Public | `s-maxage=2` | List matches; query `?status=LIVE&limit=20&cursor=...` |
| `GET` | `/api/v1/matches/:matchId` | Public | `s-maxage=2` | Match metadata, teams, squads, toss, status, simulator badge |
| `GET` | `/api/v1/matches/:matchId/snapshot` | Public | `s-maxage=1` | Full current scoreboard + `lastSeq` + latest 12 balls + active prediction window + innings summaries (used for initial load, PWA offline cache, and WS snapshot resync) |
| `GET` | `/api/v1/matches/:matchId/balls` | Public | `s-maxage=1` | Paginated ball-by-ball feed; `?innings=1&over=14&limit=30&beforeIndex=...&includeReverted=false` |
| `GET` | `/api/v1/matches/:matchId/events` | Public | None | HTTP fallback for missed WS events; `?afterSeq=41&limit=200` |
| `GET` | `/api/v1/matches/:matchId/summaries` | Public | `s-maxage=10` | Fetch persisted AI innings summaries (G2) for innings 1 & 2 |

---

### 2.4 Predictions & Leaderboard (M4)
| Method | Path | Auth | Rate Limit | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/matches/:matchId/predictions/window` | Public (Auth adds `myPrediction`) | Standard | Current open/locked over prediction window(s) + server time (`serverNow`) |
| `POST` | `/api/v1/matches/:matchId/predictions` | Auth (`fan` or `admin`) | 20 / min / User | Create or update prediction for an `OPEN` over (rejected with `409 PREDICTION_LOCKED` after lock) |
| `GET` | `/api/v1/matches/:matchId/predictions/me` | Auth | Standard | Current user's prediction history & points breakdown for match |
| `GET` | `/api/v1/matches/:matchId/leaderboard` | Public | `s-maxage=2` | Match leaderboard (`?limit=50&cursor=...`); includes `myRank` if authenticated |
| `GET` | `/api/v1/leaderboard` | Public | `s-maxage=5` | Global cross-match leaderboard (`?limit=50&cursor=...`) |

**Example — `POST /api/v1/matches/:matchId/predictions` Request:**
```json
{
  "inningsNumber": 1,
  "overNumber": 15,
  "picks": {
    "runsBracket": "9-12",
    "wicketInOver": false,
    "sixInOver": true
  }
}
```
**Scoring Contract (`runsBracket` enum):** `"0-4" | "5-8" | "9-12" | "13-16" | "17+"`  
**Points:** Runs Bracket `40` + Wicket `30` + Six `20` + Perfect Over Bonus `20` (max `110` pts/over).

---

### 2.5 Fan Chat (M5)
| Method | Path | Auth | Rate Limit | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/matches/:matchId/chat` | Public | Standard | Paginated visible chat history (`?limit=50&before=<cursor>`) |
| `POST` | `/api/v1/matches/:matchId/chat` | Auth | 5 / 10s / User + 20 / min / IP | REST send fallback (same validation, moderation & WS broadcast as WS `chat.send`) |

*(Primary real-time chat submission uses WS `chat.send`; both paths invoke `chatService.postMessage()` identically.)*

---

### 2.6 AI Endpoints — Ask the Match & Innings Summary (M6 + G2 + B3)
| Method | Path | Auth | Rate Limit | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/matches/:matchId/ask` | Auth | 10 / min / User | Database-grounded Ask the Match (`inputMode: 'TEXT' \| 'VOICE'`) |
| `GET` | `/api/v1/matches/:matchId/summaries/:inningsNumber` | Public | `s-maxage=10` | Get innings summary with exactly 3 highlights (G2) |

**Example — `POST /api/v1/matches/:matchId/ask` Request:**
```json
{
  "question": "Who took the most wickets in the powerplay?",
  "inputMode": "VOICE"
}
```
**Example — Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "answer": "Jasprit Bumrah took 2 wickets in the powerplay (overs 1-6), dismissing both openers.",
    "citations": [
      { "type": "BALL", "refId": "676c1...", "label": "Over 1.4 — W" },
      { "type": "BALL", "refId": "676c2...", "label": "Over 5.2 — W" }
    ],
    "grounded": true,
    "insufficientData": false,
    "aiGenerated": true,
    "cached": false,
    "matchSeq": 84
  }
}
```
**Abstention Example (question outside DB):**
```json
{
  "success": true,
  "data": {
    "answer": "I cannot answer that from the persisted match records. Ask me about scores, players, overs, wickets, partnerships, or innings summaries from this match.",
    "citations": [],
    "grounded": true,
    "insufficientData": true,
    "aiGenerated": false,
    "cached": false,
    "matchSeq": 84
  }
}
```

**Example — `GET /api/v1/matches/:matchId/summaries/1` Data Shape (G2):**
```json
{
  "matchId": "676b...",
  "inningsNumber": 1,
  "summary": "...",
  "highlights": [
    { "title": "...", "detail": "...", "category": "POWER_HITTING", "oversRef": "3.1-5.6", "ballEventIds": ["..."] },
    { "title": "...", "detail": "...", "category": "WICKET", "oversRef": "12.4", "ballEventIds": ["..."] },
    { "title": "...", "detail": "...", "category": "TURNING_POINT", "oversRef": "19.2", "ballEventIds": ["..."] }
  ],
  "aiGenerated": true
}
```
*(Schema strictly guarantees `highlights.length === 3`.)*

---

### 2.7 Admin Endpoints (M1 RBAC: `requireRole('admin')`)
| Method | Path | Description |
| :--- | :--- | :--- |
| `POST` | `/api/v1/admin/matches` | Create a new match (`source: 'MANUAL' \| 'SIMULATOR'`, squads, `totalOvers`, `toss`) |
| `PATCH` | `/api/v1/admin/matches/:matchId` | Update match metadata / toss / start innings (`LIVE`, `INNINGS_BREAK`, `COMPLETED`, `ABANDONED`) |
| `POST` | `/api/v1/admin/matches/:matchId/innings/start` | Initialize innings 1 or 2 with `strikerId`, `nonStrikerId`, `bowlerId` |
| `POST` | `/api/v1/admin/matches/:matchId/balls` | Record a delivery via `ScoringService` (manual scoring path) |
| `POST` | `/api/v1/admin/matches/:matchId/balls/undo` | Revert latest delivery, rebuild scoreboard, emit `score.corrected` |
| `POST` | `/api/v1/admin/matches/:matchId/bowler` | Select next bowler (rejects same bowler consecutive overs) |
| `POST` | `/api/v1/admin/matches/:matchId/simulator/start` | Start Demo Match Simulator (`{ intervalMs? }`) |
| `POST` | `/api/v1/admin/matches/:matchId/simulator/pause` | Pause active simulator |
| `POST` | `/api/v1/admin/matches/:matchId/simulator/resume` | Resume paused simulator |
| `POST` | `/api/v1/admin/matches/:matchId/simulator/step` | Advance exactly one simulated delivery |
| `PATCH` | `/api/v1/admin/matches/:matchId/simulator/speed` | Update tick interval (`1000..15000` ms) |
| `POST` | `/api/v1/admin/matches/:matchId/simulator/reset` | Reset a simulator match back to initial pre-toss/0.0 state (auditable, only allowed if `isSimulated: true`) |
| `POST` | `/api/v1/admin/matches/:matchId/summaries/:inningsNumber/regenerate` | Regenerate AI innings summary (G2) |
| `GET` | `/api/v1/admin/matches/:matchId/chat/moderation` | List flagged/blocked/unverified chat messages |
| `PATCH` | `/api/v1/admin/chat/:messageId` | Approve or delete chat message (`{ action: 'APPROVE' \| 'DELETE', reason }`) |
| `PATCH` | `/api/v1/admin/users/:userId/mute` | Mute/unmute a user in chat (`{ mutedMinutes, reason }`) |
| `GET` | `/api/v1/admin/audit-logs` | View paginated admin audit logs |

**Example — `POST /api/v1/admin/matches/:matchId/balls` Request:**
```json
{
  "runsOffBat": 4,
  "extraType": "none",
  "extraRuns": 0,
  "wicket": { "isWicket": false },
  "incomingBatterId": null,
  "source": "MANUAL"
}
```

---

## 3. Native WebSocket Protocol (`ws`)

### 3.1 Connection & Authentication
- Endpoint: `ws(s)://<host>/ws`
- Optional query param for authenticated sockets: `?ticket=<singleUseTicket>` (obtained from `POST /api/v1/auth/ws-ticket`), **or** automatic verification of the `kb_refresh` HttpOnly cookie during HTTP upgrade.
- Unauthenticated connections are permitted strictly as **read-only spectators** (can `subscribe` / `resume` public match events; cannot send `chat.send`).
- Upgrade rejects disallowed `Origin` headers with HTTP `403`.
- Heartbeat: server sends RFC 6455 `ping` frame every `30s`; terminates sockets that miss `pong`.
- Max inbound payload: `16 KB`.

### 3.2 Standard Event Envelope (Server → Client)
All match-ordered events share this exact envelope:
```json
{
  "v": 1,
  "type": "ball.recorded",
  "matchId": "676b...",
  "seq": 42,
  "eventId": "evt_676b_42",
  "replayed": false,
  "timestamp": "2026-12-25T10:15:02.120Z",
  "payload": {}
}
```
Non-sequenced frames (`chat.message`, `pong`, `error`, `subscribed`, `resume.complete`, `snapshot.required`) omit `seq` or include `currentSeq` where helpful.

### 3.3 Client → Server Frames
| Type | Auth Required | Payload | Behavior |
| :--- | :--- | :--- | :--- |
| `subscribe` | No | `{ matchId }` | Join match room; server replies `subscribed` with `{ matchId, currentSeq }` |
| `unsubscribe` | No | `{ matchId }` | Leave match room |
| `resume` | No | `{ matchId, lastSeq }` | Join room + replay missed events `seq > lastSeq` up to `200`; else emit `snapshot.required` |
| `chat.send` | Yes | `{ matchId, text, clientMessageId }` | Validate, rate-limit, moderate, persist, broadcast `chat.message` (or reply `chat.rejected` / `error`) |
| `ping` | No | `{ clientTs }` | Application-level latency check; replies `pong` |

**Example — `resume`:**
```json
{
  "type": "resume",
  "matchId": "676b...",
  "lastSeq": 41
}
```

### 3.4 Server → Client Frames
| Type | Sequenced (`seq`)? | Key Payload Fields | Trigger / Purpose |
| :--- | :--- | :--- | :--- |
| `subscribed` | No | `{ matchId, currentSeq, role }` | Confirms room subscription |
| `resume.complete` | No | `{ matchId, replayedCount, currentSeq }` | Signals end of replay burst; client exits `Resyncing` state |
| `snapshot.required` | No | `{ matchId, currentSeq, reason }` | Sent when gap > 200 or `lastSeq` invalid; client fetches REST snapshot |
| `match.status` | **Yes** | `{ status, currentInningsNumber, target, result, simulatorState }` | Match state transitions |
| `ball.recorded` | **Yes** | `{ ball, scoreboard, isWicket, wicketEventId }` | New delivery recorded (triggers live scoreboard, feed & B1 wicket alert) |
| `commentary.updated` | **Yes** | `{ ballEventId, inningsNumber, oversDisplay, commentary }` | Async Gemini commentary finished |
| `score.corrected` | **Yes** | `{ revertedBallId, scoreboard, reason }` | Admin undo/correction rebuild |
| `over.completed` | **Yes** | `{ inningsNumber, overNumber, summary }` | End of over |
| `prediction.window` | **Yes** | `{ inningsNumber, overNumber, status, lockedAt, serverNow }` | Prediction window opened / locked / voided |
| `prediction.settled` | **Yes** | `{ inningsNumber, overNumber, actualOutcome, leaderboardTop10 }` | Over settled & top standings updated |
| `summary.ready` | **Yes** | `{ inningsNumber, summaryId, aiGenerated }` | G2 innings summary ready to fetch/display |
| `chat.message` | No | `{ id, userId, username, role, text, moderationState, createdAt }` | Approved/unverified chat message |
| `chat.moderated` | No | `{ messageId, action, reason }` | Removes/updates message in connected clients |
| `chat.ack` | No | `{ clientMessageId, messageId, status }` | Confirms sender's message outcome (`APPROVED \| FLAGGED \| BLOCKED`) |
| `error` | No | `{ code, message, retryAfterMs? }` | Validation, auth, rate-limit, or protocol error |

### 3.5 Versioning & Backward Compatibility
- Every envelope carries `"v": 1`.
- Additive optional fields do not bump `v`.
- Breaking payload changes require a new version (`v: 2`) or new event type name while keeping active clients operational.
