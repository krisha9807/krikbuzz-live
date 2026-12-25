# Krikbuzz Live — Real-Time Cricket Match Centre

A full-stack real-time cricket match centre featuring persisted ball-by-ball scoring, an automatic `demo` match simulator, native WebSocket (`ws`) broadcasting with race-free sequence replay, next-over predictions, a live database-backed leaderboard, AI-moderated fan chat, Google Gemini commentary, database-grounded **Ask the Match**, and a secure role-protected Admin Dashboard.

---

## Features

- **Authentication & RBAC:** MongoDB `User` model, `bcryptjs` password hashing, signed JWT (`HS256`), public signup locked to `fan`, secure `npm run create-admin` bootstrap CLI, and server-side role checks.
- **Cricket Scoring Engine & Demo Simulator:** Pure base-6 scoring engine handling legal deliveries, wides, no-balls, byes, leg-byes, wickets, strike rotation, 6 legal balls/over, and CRR. Persistent `demo` match simulator generates 1 ball every 3s with monotonic `seq`, MongoDB lease locking (no duplicate instances), and restart recovery from persisted balls.
- **Native WebSocket (`ws`) + Sequence Replay:** Endpoint `/ws?matchId=demo&since=0` with single-serialization broadcast, bounded 500-ball ring buffer, MongoDB deep replay fallback, race-free live buffering during replay, `30s` ping/pong heartbeat cleanup, `1 MB` backpressure cap, and CSWSH `Origin` validation.
- **Next-Over Predictions & Leaderboard:** Fan-only buckets (`0-5`, `6-10`, `11+`), pre-over auto-locking on first delivery (including extras), idempotent settlement ledger (`10` exact / `3` adjacent / `0` miss incl. extras), deterministic tie-breaking, and real-time WS `leaderboard_updated` pushes.
- **Real-Time Fan Chat & AI Moderation:** Match-specific chat with cursor pagination, `5 messages / 10 seconds` per-user sliding-window rate limiting, and fail-closed Gemini moderation (`422` rejected / `503` unavailable — never silently accepts).
- **Google Gemini AI Suite:** Shared backend-only Gemini client (`gemini-3.5-flash-lite`), asynchronous non-blocking ball commentary with retries & deterministic fallback, and database-grounded `POST /api/matches/:id/ask` with numeric hallucination guardrail.
- **Complete Responsive Frontend:** 9 dedicated React pages (`/`, `/login`, `/signup`, `/match`, `/commentary`, `/predictions`, `/leaderboard`, `/chat`, `/ask`) plus `/admin`, `/profile`, and `/status` — dark sports-tech theme (`#0B1220`, `#111C2E`, `#16A34A`, `#22C55E`), shared WS stream preserving `lastSeq`, skeletons, toasts, error boundary, and accessible keyboard navigation.
- **Secure Admin Dashboard:** Live DB metrics, WS connection count, user directory (zero password exposure), match monitoring, simulator Start/Stop/Step controls (`POST /api/matches/:id/simulate`), Gemini service status, and redacted recent errors.
- **Bonus Features (PWA, Offline, Alerts, Voice, Redis, Summary):** Deduplicated wicket push notifications, installable PWA (`manifest.webmanifest` + `sw.js`), offline cached scorecard with last-synced banner, voice-based Ask the Match (Web Speech API + Read Aloud), optional Redis Pub/Sub for multi-instance WS scaling (`REDIS_ENABLED=true`), and AI innings summary with strictly **3 verified highlights**. See [BONUS_FEATURES.md](docs/BONUS_FEATURES.md).

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, Vite 6, React Router 6, Tailwind CSS 3, Axios, native WebSocket API |
| **Backend** | Node.js (>=20), Express 4, Mongoose 8, `ws` 8, `jsonwebtoken`, `bcryptjs`, `cors`, `dotenv` |
| **Database** | MongoDB / MongoDB Atlas |
| **AI** | Google Gemini REST API (`gemini-3.5-flash-lite`, backend-only) |
| **Testing** | Jest 29, Supertest 7, `mongodb-memory-server` 10 |

---

## Installation & Local Setup

### Prerequisites
- Node.js `>= 20` and npm `>= 10`
- MongoDB (local instance or MongoDB Atlas cluster)
- Google AI Studio Gemini API key

### 1. Backend Setup

```bash
cd backend
cp .env.example .env
# Generate a strong JWT secret and add it to backend/.env:
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
# Set MONGODB_URI and GEMINI_API_KEY in backend/.env
npm install
npm run dev
```

Backend runs at `http://localhost:5000`.

### 2. Create Admin Account (Secure Bootstrap)

```bash
cd backend
# Set ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD in backend/.env (or pass CLI flags)
npm run create-admin
```

### 3. Frontend Setup

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

Frontend runs at `http://localhost:5173`.

---

## Environment Variables

### Backend (`backend/.env.example` / `backend/.env.production.example`)
| Variable | Purpose |
| :--- | :--- |
| `NODE_ENV` | `development` / `production` / `test` |
| `PORT` | Server port (default `5000`) |
| `MONGODB_URI` | Local MongoDB or MongoDB Atlas SRV URI |
| `MONGODB_REQUIRED` | Set `true` in production to fail fast if DB is unreachable |
| `CLIENT_ORIGIN` | Comma-separated allowed CORS & WebSocket `Origin` URLs |
| `JWT_SECRET` | Strong random secret (min 16 chars; 32+ recommended) |
| `JWT_EXPIRES_IN` | Token TTL (default `1d`) |
| `BCRYPT_ROUNDS` | Password hash cost factor (default `12`) |
| `SIMULATOR_AUTO_START` | `true` / `false` (default `true`) |
| `SIMULATOR_INTERVAL_MS` | Delivery interval in ms (default `3000`) |
| `GEMINI_API_KEY` | Backend-only Google Gemini API key (never commit) |
| `GEMINI_MODEL` | Active Gemini model ID (default `gemini-3.5-flash-lite`) |
| `GEMINI_TIMEOUT_MS` | Request timeout in ms (default `15000`) |
| `CHAT_RATE_LIMIT_MAX` | Max messages per user per window (default `5`) |
| `CHAT_RATE_LIMIT_WINDOW_MS` | Sliding window duration in ms (default `10000`) |
| `REDIS_ENABLED` | Enable Redis Pub/Sub for multi-instance WS scaling (`true` / `false`, default `false`) |
| `REDIS_URL` | Redis connection URL (default `redis://127.0.0.1:6379`) |

### Frontend (`frontend/.env.example` / `frontend/.env.production.example`)
| Variable | Purpose |
| :--- | :--- |
| `VITE_API_BASE_URL` | Backend REST base URL (`https://<api-host>/api` in prod) |
| `VITE_WS_URL` | Backend WebSocket URL (`wss://<api-host>/ws` in prod) |

---

## REST API Reference

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Liveness check (`{ "status": "ok" }`) |
| `GET` | `/api/health/ready` | Public | Readiness check (MongoDB status, WS clients, AI config) |
| `POST` | `/api/auth/signup` | Public | Register fan (`201` `{ token, user }`, role forced to `fan`) |
| `POST` | `/api/auth/login` | Public | Sign in (`200` `{ token, user }`) |
| `GET` | `/api/auth/me` | Bearer JWT | Authenticated user profile |
| `GET` | `/api/auth/admin-check` | Admin JWT | Verify admin RBAC (`403` for fans) |
| `GET` | `/api/matches` | Public | List matches with scoreboards computed from persisted balls |
| `GET` | `/api/matches/:id/balls?since=0` | Public | All balls with `seq > since` in ascending order |
| `POST` | `/api/matches/:id/predictions` | Fan JWT | Submit `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`) |
| `GET` | `/api/matches/:id/predictions/window` | Public (opt. Auth) | Active prediction window & fan picks |
| `GET` | `/api/matches/:id/predictions/me` | Fan JWT | Fan prediction history & points |
| `GET` | `/api/matches/:id/leaderboard` | Public (opt. Auth) | Ranked standings + `currentUserPosition` |
| `GET` | `/api/matches/:id/chat?limit=20&before=...` | Public | Paginated approved chat history |
| `POST` | `/api/matches/:id/chat` | Fan JWT | Rate-limited, Gemini-moderated chat (`422` / `429` / `503`) |
| `POST` | `/api/matches/:id/ask` | Public | DB-grounded `{ question }` → `{ answer }` |
| `GET` | `/api/matches/:id/summary` | Public | Persisted innings summaries with 3 verified highlights |
| `POST` | `/api/matches/:id/summary/generate` | Admin JWT | Generate/regenerate innings summary (`summary_ready` WS push) |
| `POST` | `/api/matches/:id/simulate` | Admin JWT | Control simulator (`start`, `stop`, `step`) |
| `GET` | `/api/admin/overview` | Admin JWT | Dashboard stats, simulator, AI status, recent errors |
| `GET` | `/api/admin/users` | Admin JWT | User directory (no password hashes) |
| `GET` | `/api/admin/matches` | Admin JWT | Match monitoring with counts |

---

## Native WebSocket Protocol

Endpoint: `ws://<host>:<PORT>/ws?matchId=demo&since=0` (`wss://` in production)

- **Server → Client Events:**
  - `ball` (`{ type: "ball", matchId, seq, replayed, ball, timestamp }`)
  - `replay_complete` (`{ type: "replay_complete", matchId, lastSeq, replayedCount }`)
  - `commentary_updated` (`{ type: "commentary_updated", seq, commentary, commentaryStatus }`)
  - `prediction_locked` / `prediction_settled`
  - `leaderboard_updated`
  - `chat_message`
  - `error`
- Full protocol & synchronization algorithm: [docs/WEBSOCKET_PROTOCOL.md](docs/WEBSOCKET_PROTOCOL.md).

---

## Testing

```bash
# Run all 11 backend Jest + Supertest + WS suites (59 tests)
cd backend
npm test

# Verify live Google Gemini API integration (requires GEMINI_API_KEY in backend/.env)
npm run verify-ai

# Build frontend production bundle
cd ../frontend
npm run build
```

---

## Deployment

- **Backend (Render / Docker):** Configured via [render.yaml](render.yaml) and [backend/Dockerfile](backend/Dockerfile). Set `MONGODB_URI` (MongoDB Atlas), `CLIENT_ORIGIN` (HTTPS frontend URL), `JWT_SECRET`, and `GEMINI_API_KEY` in the platform dashboard. Health check path: `/api/health` (readiness: `/api/health/ready`).
- **Frontend (Vercel / Netlify):** Configured via [frontend/vercel.json](frontend/vercel.json) with SPA rewrites and security headers. Set `VITE_API_BASE_URL=https://<backend>/api` and `VITE_WS_URL=wss://<backend>/ws`.
- See full checklist & audit results:
  - [Bonus Features Guide](docs/BONUS_FEATURES.md)
  - [Final Test Report](docs/FINAL_TEST_REPORT.md)
  - [Deployment Readiness Report](docs/DEPLOYMENT_READINESS.md)
