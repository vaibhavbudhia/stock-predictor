# MarketPulse AI — Month 4 Architecture, Integration & Review Guide

Month 4 delivers **Product Development** from the *Market-Ready Stock Market Prediction Product Plan*:
a React 19 + TypeScript + Tailwind CSS v4 dashboard paired with a segregated Explainable AI (XAI)
FastAPI layer (`explain.py` + `m4_app.py`).

**Zero functional edits** were made to Month 1, Month 2, or Month 3 source files.
*(Note: `src/marketpulse/db.py` already had a pre-existing 1-line trailing-newline diff before Month 4 work; it was left untouched.)*

---

## 1. Segregation Map (Review File-by-File)

| Layer | Location | Modified in M4? | Purpose |
|---|---|---|---|
| Month 1 — Data infrastructure | `src/marketpulse/*.py` | **No** | Ingestion, validation, quarantine, candles, calendar |
| Month 2 — ML research | `src/marketpulse/ml/*.py` | **No** | Labels, 22 features, walk-forward, calibration, registry |
| Month 3 — Services & API | `src/marketpulse/services/*.py` (except `explain.py`), `src/marketpulse/api/{deps,schemas,app}.py` | **No** | Freshness, signals, immutable log, resolver, backtester, 11 API routes |
| Month 4 — XAI engine | `src/marketpulse/services/explain.py` (230 lines) | **New** | Exact TreeSHAP (`pred_contribs=True`), optional `shap`, RF perturbation fallback |
| Month 4 — FastAPI wrapper | `src/marketpulse/api/m4_app.py` (78 lines) | **New** | Mounts Month 3 `create_app()`, adds CORS + `GET /api/v1/explanations/{symbol}` |
| Month 4 — Backend tests | `tests/test_m4_explain_api.py` (66 lines) | **New** | TreeSHAP, RF fallback, CORS preflight, 404/400 error paths |
| Month 4 — Frontend app | `frontend/` (22 source/config files) | **New** | React 19 + TS 5.8 + Tailwind v4 + Vite 6 dashboard (5 pages) |
| Month 4 — Documentation | `docs/month4_architecture.md`, `docs/MarketPulse_Month4_Guide.pdf` | **New** | Detailed engineering guide & runbook |

### Frontend File Breakdown (`frontend/`)

| File | Lines | Responsibility |
|---|---:|---|
| `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html` | 77 | Build config, strict TS, Tailwind v4 plugin, Vite dev proxy (`/api`, `/health` -> `:8000`) |
| `src/vite-env.d.ts` | 1 | Vite `ImportMetaEnv` types (fixes `TS2339: Property 'env' does not exist`) |
| `src/index.css`, `src/main.tsx` | 20 | Tailwind v4 entry, font stacks, React 19 root mount |
| `src/App.tsx` | 56 | Tab state, selected ticker, 30 s `/health` polling, watchlist hook wiring |
| `src/types/api.ts` | 244 | Strict TypeScript mirrors of Month 3 & Month 4 OpenAPI JSON contracts |
| `src/api/client.ts` | 125 | Typed `fetch` wrapper, `ApiError`, `VITE_API_BASE_URL` override |
| `src/hooks/useWatchlist.ts` | 32 | Browser `localStorage` persistence (`marketpulse.watchlist.v1`) |
| `src/components/Layout.tsx` | 100 | Sticky header, live DB/model pill, 5-tab nav, persistent AI/research disclosure banner |
| `src/components/SignalBadge.tsx` | 38 | `SignalBadge` (`Bullish`/`Bearish`/`Neutral`/`No-signal`) & `DataStatusBadge` |
| `src/components/ProbabilityBar.tsx` | 28 | Proportional Down / Sideways / Up stacked probability bar |
| `src/components/StatusBanner.tsx` | 38 | Reusable `LoadingCard`, `ErrorCard` (with startup tip), `EmptyCard` |
| `src/components/ExplanationChart.tsx` | 51 | Zero-centered diverging bar chart for feature attributions |
| `src/components/EquityCurveChart.tsx` | 86 | Dependency-free SVG chart: Net vs Gross vs Buy & Hold equity curves |
| `src/pages/ScannerPage.tsx` | 348 | Dynamic model selector, sorting, confidence/margin sliders, watchlist, log snapshot |
| `src/pages/StockDetailPage.tsx` | 280 | Controlled ticker jump, 4-timeframe bar, Blueprint §5.4 contract, key inputs, single-stock log, XAI panel |
| `src/pages/PredictionLogPage.tsx` | 177 | Immutable append-only log table, filters, `Resolve Pending` trigger |
| `src/pages/PerformancePage.tsx` | 297 | Live KPIs + signal/symbol/model breakdowns + backtest curves, strategies, regime table |
| `src/pages/DataStatusPage.tsx` | 132 | Per-symbol freshness/quarantine table + expandable model registry cards with holdout metrics |

---

## 2. End-to-End Integration Architecture

```text
Browser (http://localhost:5173)
  │  Dev: Vite proxy forwards /api & /health -> http://127.0.0.1:8000 (same-origin)
  │  Prod/Split-host: VITE_API_BASE_URL + FastAPI CORSMiddleware (MARKETPULSE_CORS_ORIGINS)
  ▼
Month 4 FastAPI wrapper: marketpulse.api.m4_app:app (v0.4.0)
  ├── Mounts Month 3 create_app() untouched:
  │     GET  /health
  │     GET  /api/v1/models
  │     GET  /api/v1/data-status
  │     GET  /api/v1/scanner
  │     POST /api/v1/predictions/generate
  │     POST /api/v1/predictions/resolve
  │     GET  /api/v1/predictions
  │     GET  /api/v1/predictions/{symbol}
  │     GET  /api/v1/performance
  │     GET  /api/v1/backtests
  │     GET  /api/v1/backtests/{run_id}
  └── Adds Month 4 route:
        GET  /api/v1/explanations/{symbol}?model=&version=&target_class=&top_k=10
               └── services/explain.py
                     1. XGBoost native pred_contribs=True (exact TreeSHAP, log-odds)
                     2. Optional shap.TreeExplainer (if `shap` installed)
                     3. Local cross-sectional perturbation (RF fallback, ΔP)
  ▼
Month 3 services (predictor, freshness, signals, store, resolver, performance, backtest)
  ├── Reads Month 2 model bundles (`models/<name>/<version>/`) + calibrators
  ├── Reads Month 3 backtest artifacts (`reports/month3/bt_*.json`)
  └── Reads/appends Month 1 Postgres + TimescaleDB (`daily_prices`, `quarantine`, `predictions`, `prediction_outcomes`)
```

---

## 3. Verified Results (2026-12-24)

- **Backend pytest suite**: `63 passed, 170 warnings` in `43.18s` (covers Months 1–4).
- **Frontend production build** (`tsc -b && vite build`): **0 errors**, built in `27.03s`:
  - `dist/index.html` — `0.48 kB` (`gzip: 0.33 kB`)
  - `dist/assets/index-DUfBVA80.css` — `28.46 kB` (`gzip: 5.80 kB`)
  - `dist/assets/index-vVWbWlma.js` — `283.46 kB` (`gzip: 83.22 kB`)
- **Live read-only API smoke test (`m4_app:app` vs Docker Postgres)**:
  - `GET /health` → `status: ok`, `database_status: ok`, `models_available: 22`
  - `GET /api/v1/backtests` → `count: 1` (`bt_20261224T124830Z`)
  - `GET /api/v1/scanner` → `HTTP 200`, `count: 10`
  - `GET /api/v1/explanations/RELIANCE.NS?top_k=5` → `HTTP 200`, `xgboost:20261222T141405Z`, `as_of_date: 2026-12-22`, `method: xgboost_treeshap`, `unit: log-odds`, `explained_class: sideways` (`down: 0.2866`, `sideways: 0.4113`, `up: 0.3021`)
- **Honest model & backtest status surfaced in UI**:
  - Latest Month 2 `xgboost` & `random_forest` bundles (`20261222T141405Z`): **`NO EDGE (does not beat the simple baseline)`** (calibrated test accuracy `43.32%`, macro F1 `0.206` / `0.204`).
  - Latest Month 3 backtest (`bt_20261224T124830Z`, `india_delivery`, `32.23 bps` RT): **`UNDERPERFORMS_NO_TRADE`** (`-3.40%` net vs `-1.96%` gross vs `+10.82%` buy & hold vs `0.00%` cash; `46` trades, `1.48%` cost drag).

---

## 4. How to Execute & Run (Windows PowerShell)

```powershell
# 1. Start PostgreSQL + TimescaleDB container
docker start marketpulse-db
docker ps

# 2. Terminal A — Start Month 4 FastAPI backend (port 8000)
cd F:\marketpulse
.venv\Scripts\Activate.ps1
$env:PYTHONPATH = "src"
uvicorn marketpulse.api.m4_app:app --reload --port 8000
# Swagger docs: http://127.0.0.1:8000/docs

# 3. Terminal B — Start React/Vite frontend (port 5173)
cd F:\marketpulse\frontend
npm run dev
# Dashboard: http://localhost:5173

# 4. Run tests & production build
cd F:\marketpulse
.venv\Scripts\python.exe -m pytest
cd F:\marketpulse\frontend
npm run build
```

See [MarketPulse_Month4_Guide.pdf](./MarketPulse_Month4_Guide.pdf) for the complete detailed handbook.
