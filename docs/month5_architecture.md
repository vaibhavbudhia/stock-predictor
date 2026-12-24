# MarketPulse AI — Month 5 Architecture, Integration & Review Guide

Month 5 delivers **Live Integration** from Blueprint §8 of *Market-Ready Stock Market Prediction Product Plan*:
expanded Nifty 50 universe coverage, live/intraday feed abstraction, real-time WebSocket streaming,
signal-change & data-quality alerts, PBKDF2 + HS256 JWT authentication with Postgres-backed watchlists,
and a lightweight Celery-ready background job scheduler.

**Zero functional edits** were made to Month 1, Month 2, Month 3, or Month 4 backend source files.

---

## 1. Segregation Map (Review File-by-File)

| Layer | Location | Modified in M5? | Responsibility |
|---|---|---|---|
| Month 1 — Data infra | `src/marketpulse/*.py` | **No** | Ingestion, validation, quarantine, candles, calendar |
| Month 2 — ML research | `src/marketpulse/ml/*.py` | **No** | Labels, 22 features, walk-forward, calibration, registry |
| Month 3 — Services & API | `src/marketpulse/services/{config,contracts,freshness,signals,store,resolver,performance,backtest,predictor,cli_*}.py`, `api/{deps,schemas,app}.py` | **No** | Prediction engine, immutable log, backtester, 11 API routes |
| Month 4 — XAI & wrapper | `src/marketpulse/services/explain.py`, `src/marketpulse/api/m4_app.py` | **No** | TreeSHAP explanations + CORS wrapper |
| Month 5 — Universe | `src/marketpulse/services/universe_registry.py` | **New** | Expanded Nifty 50 registry (50 stocks, sectors, tier tags) |
| Month 5 — Auth & Watchlist | `src/marketpulse/services/auth.py` | **New** | PBKDF2-HMAC-SHA256, RFC 7519 HS256 JWT, `mp_users` & `mp_watchlists` |
| Month 5 — Feeds | `src/marketpulse/services/feeds.py` | **New** | `MarketFeedProvider` protocol, `yfinance` (delayed/non-commercial), `simulated`, TTL cache |
| Month 5 — Alerts | `src/marketpulse/services/alerts.py` | **New** | Transition detector (`signal_change`, `data_quality_drop`, `high_confidence`), `mp_alerts` |
| Month 5 — Scheduler | `src/marketpulse/services/scheduler.py` | **New** | In-process daemon scheduler (Celery-ready `JobSpec`), 3 jobs |
| Month 5 — WebSocket Hub | `src/marketpulse/services/ws_hub.py` | **New** | Channel/symbol pub-sub, dead-socket pruning, heartbeats |
| Month 5 — FastAPI Wrapper | `src/marketpulse/api/m5_app.py` | **New** | Mounts M4 `create_app()` untouched; adds 14 REST routes + `WS /ws/stream` |
| Month 5 — Dependencies | `requirements-month5.txt` | **New** | Zero mandatory new packages; optional `redis` / `celery` notes |
| Month 5 — Backend Tests | `tests/test_m5_live.py` | **New** | 7 test suites covering auth, universe, feeds, alerts, jobs, WS, M3/M4 regression |
| Month 5 — Frontend Additions | `frontend/src/{types/m5.ts, api/m5Client.ts, hooks/useAuth.ts, hooks/useLiveStream.ts, components/AuthModal.tsx, pages/LiveMonitorPage.tsx, pages/UniversePage.tsx}` | **New** | Live & Alerts tab, Nifty 50 tab, Auth modal, WS hook, typed client |
| Month 5 — Frontend Wiring | `frontend/vite.config.ts`, `frontend/src/components/Layout.tsx`, `frontend/src/App.tsx` | **Minimal additive** | `/ws` proxy, 2 tabs + badges + WS/Auth header controls |
| Month 5 — Docs | `docs/month5_architecture.md`, `docs/MarketPulse_Month5_Guide.pdf` | **New** | Engineering handbook matching M3/M4 `Segoe UI` + `Consolas` font |

---

## 2. New API Surface (`marketpulse.api.m5_app:app`, v0.5.0)

| Method & Path | Purpose |
|---|---|
| `GET /api/v1/universe?tier=&sector=&q=` | Expanded 50-stock Nifty 50 registry joined with live DB ingestion status |
| `POST /api/v1/auth/register` | Create user (`mp_users`), PBKDF2-SHA256 hash, return HS256 JWT |
| `POST /api/v1/auth/login` | Verify password (constant-time) and return Bearer JWT |
| `GET /api/v1/auth/me` | Return authenticated profile + DB-backed watchlist |
| `GET / POST /api/v1/watchlist`, `DELETE /api/v1/watchlist/{symbol}` | Authenticated CRUD on `mp_watchlists` |
| `GET /api/v1/feeds/status` | Active provider mode, TTL cache telemetry, licensing status |
| `GET /api/v1/feeds/quotes?symbols=` | Fetch quotes + broadcast live to `WS /ws/stream` (`quotes` channel) |
| `GET /api/v1/feeds/intraday/{symbol}?interval=5m|15m|1h` | Intraday candle preview (ML inference honestly gated) |
| `GET /api/v1/alerts`, `POST /api/v1/alerts/{id}/ack` | Alert inbox & acknowledgement (`mp_alerts`) |
| `POST /api/v1/alerts/evaluate` | Run inference, detect transitions, persist & WS-broadcast alerts |
| `GET /api/v1/jobs/status`, `POST /api/v1/jobs/{name}/run` | Scheduler telemetry & manual job trigger |
| `WS /ws/stream` | Real-time `health`, `quotes`, `alerts`, `signals` push stream (`ping`/`subscribe`) |

---

## 3. Verified Results (2026-12-24)

- **Backend pytest suite (Months 1–5)**: **`70 passed, 0 failed`** (`187 warnings`, `48.33s`)
- **Live read-only API smoke test (`m5_app:app` vs Docker Postgres)**:
  - `GET /health` → `database_status: ok`, `models_available: 22`
  - `GET /api/v1/universe` → `total_symbols: 50`, `in_db_count: 10`
  - `GET /api/v1/feeds/status` → `simulated` (`is_licensed_commercial: false`)
  - `GET /api/v1/feeds/quotes?symbols=RELIANCE.NS,TCS.NS` → `count: 2`
  - `GET /api/v1/alerts` → `HTTP 200`, `GET /api/v1/jobs/status` → `3 jobs`
  - `GET /api/v1/explanations/RELIANCE.NS?top_k=3` → `HTTP 200` (M4 untouched)
  - `WS /ws/stream` → initial frame channel: `health`

---

## 4. How to Run Locally (Windows PowerShell)

```powershell
# 1. Start PostgreSQL + TimescaleDB
docker start marketpulse-db

# 2. Terminal A — Month 5 FastAPI + WebSocket backend (port 8000)
cd F:\marketpulse
.venv\Scripts\Activate.ps1
$env:PYTHONPATH = "src"
# Optional env vars:
# $env:MARKETPULSE_JWT_SECRET = "change-me-to-a-long-random-secret"
# $env:MARKETPULSE_FEED_PROVIDER = "simulated"   # or "yfinance" (default)
# $env:MARKETPULSE_ENABLE_SCHEDULER = "1"        # enable background thread jobs
uvicorn marketpulse.api.m5_app:app --reload --port 8000

# 3. Terminal B — React + Vite dashboard (port 5173, proxies /api, /health, /ws)
cd F:\marketpulse\frontend
npm run dev
```

See [MarketPulse_Month5_Guide.pdf](./MarketPulse_Month5_Guide.pdf) for the complete handbook.
