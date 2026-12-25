# Krikbuzz Live — Native WebSocket Protocol & Test Report (Phase 4)

> **Transport:** Native RFC 6455 WebSocket via the `ws` package (`noServer: true` attached to Express `http.Server`)  
> **Socket.IO Used:** No  
> **Polling Used as Replacement:** No  
> **Endpoint:** `ws://<host>:<PORT>/ws?matchId=demo&since=0`

---

## 1. Connection & Query Validation

| Parameter | Required | Validation | Failure Behavior |
| :--- | :--- | :--- | :--- |
| `pathname` | Yes | Strictly `/ws` | HTTP `404 Not Found` + socket destroyed |
| `matchId` | Yes | `/^[a-zA-Z0-9_-]{1,64}$/` | HTTP `400 Invalid or missing matchId` + socket destroyed |
| `since` | No (default `0`) | Non-negative safe integer (`/^\d+$/`) | HTTP `400 Invalid since parameter` + socket destroyed |

If `matchId` passes syntax validation but does not exist in MongoDB, the server sends `{ "type": "error", "code": "MATCH_NOT_FOUND", ... }` and closes with code `1008`.

---

## 2. Server → Client Message Formats

### 2.1 Ball Delivery Envelope (`type: "ball"`)
```json
{
  "type": "ball",
  "matchId": "demo",
  "seq": 12,
  "replayed": false,
  "ball": {
    "id": "676c...",
    "matchId": "demo",
    "seq": 12,
    "cycleNumber": 1,
    "innings": 1,
    "overNumber": 2,
    "ballNumber": 5,
    "oversDisplay": "1.5",
    "batter": "R. Sharma",
    "bowler": "M. Starc",
    "batterRuns": 4,
    "extraRuns": 0,
    "extraType": "none",
    "totalRuns": 4,
    "wicket": false,
    "wicketType": null,
    "dismissedBatter": null,
    "isLegalDelivery": true,
    "label": "4",
    "commentaryStatus": "pending",
    "commentary": "",
    "scoreAfter": {
      "currentScore": 18,
      "wickets": 1,
      "legalBalls": 11,
      "overs": "1.5",
      "runRate": 9.82
    }
  },
  "timestamp": "2026-12-25T10:17:42.000Z"
}
```
- `replayed` is `true` for historical catch-up frames and `false` for real-time live broadcasts.
- Every client strictly tracks `lastSeq` and receives monotonically increasing `seq` values (`seq > since`).

### 2.2 Replay Completion (`type: "replay_complete"`)
Sent synchronously right after historical replay and buffered live events finish draining, marking the transition into `LIVE` delivery:
```json
{
  "type": "replay_complete",
  "matchId": "demo",
  "lastSeq": 12,
  "replayedCount": 12,
  "timestamp": "2026-12-25T10:17:42.010Z"
}
```

### 2.3 Error Frame (`type: "error"`)
```json
{
  "type": "error",
  "code": "MALFORMED_JSON",
  "message": "Inbound WebSocket messages must be valid JSON."
}
```

---

## 3. Replay / Live Synchronization Algorithm (Zero Loss, Zero Duplicates)

```text
1. Client connects to /ws?matchId=demo&since=S
2. SYNCHRONOUSLY register client in room Set with state = "REPLAYING",
   lastSentSeq = S, liveBuffer = [] (BEFORE any await!)
3. Load missed balls (seq > S) in ascending order:
   - Fast path: shared per-match bounded in-memory ring buffer (last 500 balls, zero DB query/client)
   - Fallback: single MongoDB query Ball.find({ matchId, seq: { $gt: S } }).sort({ seq: 1 })
4. While step 3 awaits, any newly persisted ball broadcast by simulatorService
   is appended to client.liveBuffer instead of being sent out of order.
5. Send historical replay balls in ascending seq order (skipping seq <= lastSentSeq).
6. SYNCHRONOUSLY (no await!):
   - Drain & sort client.liveBuffer by seq ascending
   - Send every buffered ball where seq > lastSentSeq (drops overlap duplicates!)
   - Set client.state = "LIVE"
   - Emit { type: "replay_complete", matchId, lastSeq, replayedCount }
7. Normal live broadcasts pre-serialize each ball JSON ONCE per broadcast and push
   directly to all LIVE sockets where seq > lastSentSeq.
```

---

## 4. Performance, Heartbeat & Memory Safety

- **Single Serialization per Ball:** `JSON.stringify()` runs once per persisted ball (not once per client).
- **Per-Match Ring Buffer:** Default capacity `500` recent balls; handles reconnect bursts without hitting MongoDB per client.
- **Heartbeat:** Native RFC 6455 `ping`/`pong` every `30s`; clients failing to respond are terminated and removed immediately.
- **Backpressure Guard:** Sockets with `bufferedAmount > 1 MB` are terminated to protect server RAM.
- **Inbound Limits:** `maxPayload: 16 KB`; `perMessageDeflate: false` for predictable CPU/RAM under fan-out.
- **Room Cleanup:** On `close`, `error`, or heartbeat termination, `liveBuffer` is cleared, client removed from room `Set`, and empty rooms deleted from the `Map`.

---

## 5. Automated Verification Results

Command: `npm --prefix krikbuzz-live/backend test` (Jest + Supertest + `mongodb-memory-server` + native `ws` clients)

| Test Suite | Test Case | Result | Duration |
| :--- | :--- | :--- | :--- |
| `tests/auth.test.js` | Health (`{ status: "ok" }`), signup/login, duplicate email, validation, fan `403` / admin `200`, invalid JWT `401` (9 tests) | **PASS** | `147 ms` |
| `tests/cricketEngine.test.js` | Overs base-6, legal/wides/no-balls/byes/leg-byes, 6-ball over completion, wickets, scoreboard fold (8 tests) | **PASS** | `10 ms` |
| `tests/matches.test.js` | Persistence, strictly increasing `seq`, `/balls?since=N`, MongoDB lease uniqueness, restart recovery, invalid `since` `400` (4 tests) | **PASS** | `141 ms` |
| `tests/websocket.test.js` | **50 simultaneous clients** receive all 5 balls in ascending `seq` order under 1s | **PASS** | **`237 ms`** |
| `tests/websocket.test.js` | Disconnect & reconnect replays exact missed balls (`3, 4, 5`) + live (`6`) with zero duplicates | **PASS** | `173 ms` |
| `tests/websocket.test.js` | Replay/live race condition (120ms replay delay + mid-replay live balls 4 & 5 + post-replay ball 6) → exact `[1,2,3,4,5,6]` | **PASS** | `220 ms` |
| `tests/websocket.test.js` | Malformed upgrade (`since=-1` → `400`), malformed JSON inbound frame, heartbeat dead-client cleanup | **PASS** | `78 ms` |

**Totals:** `4/4` suites passed, **`25/25` tests passed** in `3.741 s`.  
**Frontend Build:** `vite build` passed in `1.13 s` with zero errors.
