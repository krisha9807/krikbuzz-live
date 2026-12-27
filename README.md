# Krikbuzz Live — Real Live Cricket Match Centre

A full-stack cricket match centre displaying **exclusively real, currently ongoing live cricket matches** from the SportScore live API. All demo/simulated match generators, hardcoded scores, random ball generation, and fake fallback data have been permanently removed.

---

## Features

- **Real Live Cricket Matches Only:** Fetches ongoing matches (`LIVE` / `IN PROGRESS`) from SportScore (`https://sportscore.com/api/v1/cricket/live/`). Upcoming, scheduled, completed, abandoned, and demo matches are never displayed.
- **Live Match Details:** Team names and logos (when provided), runs, wickets, overs, current innings, CRR, chase target/RRR (when derivable), batting & bowling scorecards, real ball-by-ball updates (only when supplied by the provider), match status, and provider update timestamp.
- **Native WebSocket Updates (`/ws`):** Broadcasts verified periodic provider updates (default every `60s`) to connected clients with bounded ring-buffer replay on reconnect (`?channel=live&since=N` or `?channel=<slug>&since=N`), duplicate `seq` suppression, 30s heartbeat, and optional Redis Pub/Sub scaling. Never fabricates fake ball events.
- **Verified Google Gemini AI:**
  - **AI Commentary (`POST /api/cricket/matches/:slug/commentary`)** & **Ask the Match (`POST /api/matches/:slug/ask`)** are grounded strictly in real SportScore match data with numeric hallucination guardrails.
  - Returns `"Not enough verified match data available."` when provider data is insufficient, and clear `503`/`502`/`504` errors when Gemini is unavailable.
- **Authentication, RBAC, Admin & Fan Chat:** Existing JWT/bcrypt auth, role-protected Admin Dashboard (live provider telemetry, users, WS clients, AI status, redacted errors — demo Start/Stop/Step controls removed), and Gemini-moderated rate-limited fan chat scoped to live matches.
- **Predictions & Leaderboard (Paused):** Kept as transparent disabled endpoints/pages (`503 PREDICTIONS_DISABLED`) because SportScore's free API provides periodic updates rather than verified ball-by-ball over settlement events. No fake results or points are generated.

---

## Configuration (`backend/.env`)

SportScore's free public API **does not require an API key**:

```env
SPORTSCORE_BASE_URL=https://sportscore.com/api/v1
SPORTSCORE_USER_AGENT=KrikbuzzLive/1.0
SPORTSCORE_CACHE_TTL_MS=60000
SPORTSCORE_POLL_INTERVAL_MS=60000
SPORTSCORE_TIMEOUT_MS=10000
```

See [backend/.env.example](backend/.env.example) for MongoDB, JWT, Gemini AI, and Redis settings.

> **Provider Limitation Note:** SportScore's free API delivers periodic live score updates and batting/bowling scorecards, and omits live ball-by-ball streams for most matches. If continuous ball-by-ball commentary and automated over-by-over predictions are needed, plug in a keyed ball-by-ball cricket provider (e.g., Sportmonks or CricAPI) inside `backend/src/services/sportscore.service.js`.

---

## Running Locally

```powershell
# Backend (http://localhost:5000)
cd backend
npm install
npm run dev

# Frontend (http://localhost:5173)
cd frontend
npm install
npm run dev
```

## Testing & Build

```powershell
# Backend test suite
cd backend
npm test

# Frontend production build
cd frontend
npm run build
```

---

## Active REST API Endpoints

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Liveness check (`{ "status": "ok" }`) |
| `GET` | `/api/health/ready` | Public | Readiness check (DB, provider config, stream, WS, AI) |
| `GET` | `/api/cricket/live` | Public | Currently ongoing live cricket matches only |
| `GET` | `/api/cricket/matches/:slug` | Public | Verified live match details & scorecard |
| `POST` | `/api/cricket/matches/:slug/commentary` | Public | Gemini commentary grounded in verified live data |
| `POST` | `/api/matches/:slug/ask` | Public | Verified Ask the Match Q&A |
| `GET` / `POST` | `/api/matches/:slug/chat` | Public / Fan JWT | Live-match fan chat with Gemini moderation |
| `GET` / `POST` | `/api/matches/:id/predictions*` | Public / Fan JWT | Disabled (`503 PREDICTIONS_DISABLED`) |
| `GET` | `/api/matches/:id/leaderboard` | Public | Paused (no fake points) |
| `POST` | `/api/auth/signup`, `/api/auth/login`, `GET /api/auth/me` | Public / JWT | Auth & RBAC |
| `GET` | `/api/admin/overview`, `/users`, `/matches` | Admin JWT | Admin telemetry (no demo simulator) |
