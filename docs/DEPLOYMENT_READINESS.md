# Krikbuzz Live — Deployment Readiness Report

> **Overall Verdict:** **CONDITIONAL GO** (Functional & automated tests pass `55/55`, live Gemini API verified, deployment configs prepared; **4 pre-launch actions** remain before public production traffic).

---

## 1. Readiness Checklist

| Area | Status | Details |
| :--- | :--- | :--- |
| Automated Backend & WS Tests | **READY** | `10/10` suites, `55/55` tests passed (`50` concurrent WS clients in `256 ms`). |
| Frontend Production Build | **READY** | `vite build` passes cleanly (`1.25 s`, `122` modules). |
| Backend Hosting Config | **READY** | [render.yaml](../render.yaml) & [backend/Dockerfile](../backend/Dockerfile) configured with `/api/health` probe. |
| Frontend Hosting Config | **READY** | [frontend/vercel.json](../frontend/vercel.json) configured with SPA rewrites & security headers. |
| Production Env Templates | **READY** | [backend/.env.production.example](../backend/.env.production.example) & [frontend/.env.production.example](../frontend/.env.production.example) (zero secrets). |
| CORS & Secure WebSocket (`wss://`) | **READY** | Allowlist enforced on both Express CORS and `ws` upgrade `Origin` header (`403` on mismatch). |
| Live Gemini Integration | **READY** | Verified live on `gemini-3.5-flash-lite` via `npm run verify-ai` (all 5 checks passed). |
| Secret Hygiene | **ACTION NEEDED** | `backend/.env` is ignored by Git and `.env.example` is sanitized; **rotate the Gemini key** that was briefly placed in `.env.example` if ever shared/pushed. |
| MongoDB Atlas Setup | **ACTION NEEDED** | Provision an Atlas cluster, configure IP allowlist + least-privilege DB user, set `MONGODB_URI` & `MONGODB_REQUIRED=true` in host dashboard. |
| Dependency Security Advisories | **ACTION NEEDED** | Plan & test major upgrades for `mongoose` (`8→9`) and `react-router-dom` (`6→7`) flagged by `npm audit --omit=dev` (see [FINAL_TEST_REPORT.md](FINAL_TEST_REPORT.md#3-dependency-security-audit-findings-unresolved--reported-honestly)). |
| Manual Browser / Device QA | **ACTION NEEDED** | Click through all 9 pages on the deployed HTTPS/WSS URLs (desktop + mobile + keyboard/screen reader) after Atlas is connected. |

---

## 2. Step-by-Step Production Deployment Guide

### Step 1: MongoDB Atlas
1. Create a MongoDB Atlas cluster (M0 works for demos/50 clients; M10+ recommended for production SLA).
2. Create a database user with `readWrite` access to `krikbuzz_live`.
3. Configure Network Access (allow hosting provider outbound IPs or temporary `0.0.0.0/0` only if required by dynamic egress).
4. Copy the `mongodb+srv://...` connection string.

### Step 2: Backend Hosting (Render / Railway / Docker)
1. Push repository to GitHub (confirm `git status` does **not** include `backend/.env`).
2. Create a Web Service from `krikbuzz-live` using [render.yaml](../render.yaml) (or deploy [backend/Dockerfile](../backend/Dockerfile)).
3. Set secrets in the hosting dashboard (never commit them):
   - `NODE_ENV=production`
   - `MONGODB_URI=<your-atlas-srv-uri>`
   - `MONGODB_REQUIRED=true`
   - `CLIENT_ORIGIN=https://<your-frontend-domain>`
   - `JWT_SECRET=<48-byte-random-hex>`
   - `GEMINI_API_KEY=<rotated-production-key>`
   - `GEMINI_MODEL=gemini-3.5-flash-lite`
   - `GEMINI_TIMEOUT_MS=15000`
4. Verify health & readiness endpoints:
   - `https://<your-backend-domain>/api/health` → `{ "status": "ok" }`
   - `https://<your-backend-domain>/api/health/ready` → `{ "status": "ready", "db": "connected", ... }`
5. Run the admin bootstrap **once** via host shell (do not leave admin password in persistent env):
   ```bash
   ADMIN_NAME="Admin" ADMIN_EMAIL="admin@yourdomain.com" ADMIN_PASSWORD="<strong-password>" npm run create-admin
   ```

### Step 3: Frontend Hosting (Vercel / Netlify)
1. Import `krikbuzz-live` with **Root Directory:** `frontend`.
2. Build command: `npm run build` · Output directory: `dist`.
3. Set environment variables (HTTPS + **WSS**):
   - `VITE_API_BASE_URL=https://<your-backend-domain>/api`
   - `VITE_WS_URL=wss://<your-backend-domain>/ws`
4. Deploy. Update backend `CLIENT_ORIGIN` to the final HTTPS frontend origin and redeploy/restart backend.

### Step 4: Post-Deploy Smoke Checks
- Signup fan account → Login → Verify `GET /api/auth/admin-check` returns `403`.
- Open `/match` on two browser tabs → verify live balls arrive with matching `#seq` over `wss://`.
- Disconnect network briefly → reconnect → verify missed balls replay with zero duplicates.
- Submit a prediction, wait for over completion, confirm live `/leaderboard` updates.
- Post normal chat message (`201`) and verify abusive message is blocked (`422`).
- Ask *"Who is the top scorer?"* on `/ask` and verify numbers match scoreboard.
- Login as admin → verify `/admin` telemetry & simulator controls.

---

## 3. Scaling Beyond Single Node (Future Phase)
The current deployment reliably supports **50+ simultaneous WebSocket clients** on a single Node instance (tested at `256 ms` for 50 concurrent clients). For multi-pod horizontal scaling toward 100,000 fans:
- Introduce Redis Pub/Sub for cross-instance `ws` fan-out (`G1`).
- Move chat rate limiting (`SlidingWindowRateLimiter`) and `errorTracker` from in-memory Maps to Redis.
- Place CDN micro-caching (`s-maxage=1–2s`) in front of public GET routes.
