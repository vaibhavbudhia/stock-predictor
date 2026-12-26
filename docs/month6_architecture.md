# MarketPulse AI — Month 6 Architecture, Integration & Study Guide

Month 6 completes **Production Readiness & Beta Candidate** from Blueprint §8 & §9 of *Market-Ready Stock Market Prediction Product Plan*:
authenticated paper-trading portfolio simulation using realistic Indian equity transaction costs,
sliding-window IP rate limiting & HTTP security headers, Prometheus `/metrics` exposition & latency tracking,
model-drift monitoring, automated security readiness auditing, Blueprint §9 compliance/limited-beta gating,
and a Docker Compose + Nginx + optional Prometheus/Grafana deployment stack.

**Zero functional edits** were made to Month 1, Month 2, Month 3, Month 4, or Month 5 backend source files.

---

## 1. Segregation Map (Review File-by-File)

| Layer | Location | Status in M6 | Responsibility |
|---|---|---|---|
| Month 1 — Data infra | `src/marketpulse/*.py` | Untouched | Ingestion, validation, quarantine, candles, calendar |
| Month 2 — ML research | `src/marketpulse/ml/*.py` | Untouched | Labels, 22 features, walk-forward, calibration, registry |
| Month 3 — Services & API | `src/marketpulse/services/{config,contracts,freshness,signals,store,resolver,performance,backtest,predictor,cli_*}.py`, `api/{deps,schemas,app}.py` | Untouched | Prediction engine, immutable log, backtester, 11 API routes |
| Month 4 — XAI & wrapper | `src/marketpulse/services/explain.py`, `api/m4_app.py` | Untouched | TreeSHAP explanations + CORS wrapper |
| Month 5 — Live integration | `src/marketpulse/services/{universe_registry,auth,feeds,alerts,scheduler,ws_hub}.py`, `api/m5_app.py` | Untouched | Nifty 50 universe, JWT auth, feeds, alerts, scheduler, WS |
| Month 6 — Paper trading | `src/marketpulse/services/paper_trading.py` (508 L) | New | Cash-equity simulator with M3 `COST_PRESETS`, `InMemory` & `Postgres` stores |
| Month 6 — Observability | `src/marketpulse/services/observability.py` (189 L) | New | `MetricsRegistry`, Prometheus `/metrics`, `compute_drift_report` |
| Month 6 — Security | `src/marketpulse/services/security.py` (136 L) | New | `SlidingWindowRateLimiter`, `SECURITY_HEADERS`, 9-check security audit |
| Month 6 — Compliance | `src/marketpulse/services/compliance.py` (113 L) | New | Honest 11-criteria Blueprint §9 beta readiness evaluator |
| Month 6 — FastAPI wrapper | `src/marketpulse/api/m6_app.py` (282 L) | New | Mounts M5 untouched; adds middleware + 9 routes (37 total) |
| Month 6 — Dependencies | `requirements-month1.txt` (6 L), `requirements-month6.txt` (9 L) | New | Base M1 deps for Docker builds; zero mandatory M6 packages |
| Month 6 — Deploy stack | `deploy/{Dockerfile.api,Dockerfile.web,docker-compose.yml,nginx.conf,prometheus.yml,.env.example}` | New | Containerized TimescaleDB + API + Nginx web + optional `obs` profile |
| Month 6 — Backend tests | `tests/test_m6_prod.py` (267 L) | New | 5 test suites covering paper trading, security, drift, metrics/compliance, load |
| Month 6 — Frontend new | `frontend/src/{types/m6.ts,api/m6Client.ts,pages/PaperTradingPage.tsx,pages/ReadinessPage.tsx}` | New | Paper Trade & Ops/Beta tabs + typed client & contracts |
| Month 6 — Frontend wiring | `frontend/src/{App.tsx,components/Layout.tsx}`, `frontend/package.json` | Additive | 2 new nav tabs (`paper`, `ops`), header badge, version `0.6.0` |
| Month 6 — Docs | `docs/month6_architecture.md`, `docs/MarketPulse_Month6_Guide.pdf` | New | Architecture doc & deep-dive file/function study handbook |

---

## 2. Month 6 Fixes Completed

1. **`requirements-month1.txt` + `deploy/Dockerfile.api`**: Added missing Month 1 base packages (`pandas`, `numpy`, `psycopg[binary]`, `yfinance`, `pytest`) so clean container builds succeed.
2. **`deploy/.env.example`**: Documented all required and optional environment variables for `deploy/docker-compose.yml`.
3. **`src/marketpulse/services/compliance.py`**: Replaced stale `db.py:69 (18*6 -> 18*60)` reminder (already fixed in `db.py`) with accurate remaining items (`nse_calendar.py` 2027 holidays & hardcoded DSN in `db.py:4`).
4. **`src/marketpulse/services/observability.py`**: Sorted `store.list_resolved()` chronologically by `(target_date, instrument_id)` inside `compute_drift_report()` so baseline vs recent windows are guaranteed chronological across all store implementations.
5. **`src/marketpulse/api/m6_app.py`**: Fixed `request: Request` parameter ordering in `paper_portfolio` and `monitoring_drift`, and wrapped feed quote lookup in `paper_place_order` with `_translate_error(exc)`.
6. **`frontend/src/pages/ReadinessPage.tsx` & `frontend/package.json`**: Rendered `/metrics` as a `<code>` tag instead of literal backticks; bumped frontend package version to `0.6.0`.

---

## 3. New API Surface (`marketpulse.api.m6_app:app`, v0.6.0 — 37 Total Routes)

| Method & Path | Auth | Purpose |
|---|---|---|
| `GET /api/v1/paper/portfolio` | Bearer JWT | Current cash, positions marked to active feed quote, P&L, costs |
| `POST /api/v1/paper/orders` | Bearer JWT | Place simulated BUY/SELL order with Indian cost preset (`201 Created`) |
| `GET /api/v1/paper/orders?limit=100` | Bearer JWT | Order ledger history (newest first) |
| `POST /api/v1/paper/reset` | Bearer JWT | Reset account cash/positions/orders (default ₹1,00,000) |
| `GET /metrics` | Public | Prometheus exposition text (`text/plain; version=0.0.4`) |
| `GET /api/v1/monitoring/drift?min_resolved=20` | Public | Chronological baseline vs recent drift check |
| `GET /api/v1/monitoring/summary` | Public | Combined metrics snapshot, drift report, scheduler & feed status |
| `GET /api/v1/security/audit` | Public | 9-check automated security posture report (never leaks secret values) |
| `GET /api/v1/compliance/readiness` | Public | 11-criteria Blueprint §9 limited-beta acceptance matrix |

*Plus all 28 inherited routes from Months 3, 4, and 5 (including `WS /ws/stream`).*

---

## 4. Verified Results (2026-12-26)

- **Frontend production build** (`tsc -b && vite build`): **0 errors**, built in `9.57s`
  - `dist/index.html` — `0.48 kB` (`gzip: 0.33 kB`)
  - `dist/assets/index-CC3Yi487.css` — `35.07 kB` (`gzip: 6.63 kB`)
  - `dist/assets/index-vHGGE-Hj.js` — `334.42 kB` (`gzip: 94.43 kB`)
- **Backend pytest suite (Months 1–6)**: **`72 passed, 0 failed, 1 skipped, 2 errors`** in `94.69s`
  - All 5 Month 6 test suites (`tests/test_m6_prod.py`) and all Month 2–5 suites passed.
  - The 2 errors (`tests/test_db.py::test_first_load`, `test_second_load_adds_nothing`) are Postgres connection-refused errors because Docker Desktop was not running during the check.
- **Route verification**: `marketpulse.api.m6_app:app` (`v0.6.0`) exposes **37 verified routes** (9 new Month 6 + 28 inherited M3/M4/M5).
- **Honest production status**: `beta_gate_status = internal_research_beta_only`, `commercial_launch_allowed = false`.

---

## 5. How to Run (Windows PowerShell)

```powershell
# Local dev (Month 6 API + Vite UI)
docker start marketpulse-db
$env:PYTHONPATH = "src"
$env:MARKETPULSE_FEED_PROVIDER = "simulated"   # or "yfinance"
uvicorn marketpulse.api.m6_app:app --reload --port 8000

cd F:\marketpulse\frontend
npm run dev

# Full Docker Compose beta stack
Copy-Item deploy\.env.example deploy\.env   # edit secrets first
docker compose -f deploy/docker-compose.yml --env-file deploy\.env up --build

# With optional Prometheus (:9090) & Grafana (:3000)
docker compose -f deploy/docker-compose.yml --env-file deploy\.env --profile obs up --build
```

See [MarketPulse_Month6_Guide.pdf](./MarketPulse_Month6_Guide.pdf) for the complete file-by-file, function-by-function study handbook.
