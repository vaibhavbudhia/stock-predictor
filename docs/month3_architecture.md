# Month 3 Architecture & Review Guide — MarketPulse AI

Month 3 delivers the **Prediction Services** layer from the product roadmap:
calibrated inference, data-quality & abstention gates, immutable prediction logging,
outcome resolution, live performance tracking, a cost-aware backtesting engine, and
a FastAPI service ready for Month 4's React frontend.

## Segregation (Month 1 & Month 2 Untouched)

| Layer | Location | Modified in Month 3? |
|---|---|---|
| Month 1 — Data infrastructure | `src/marketpulse/*.py` | **No** (untouched) |
| Month 2 — ML research | `src/marketpulse/ml/*.py` | **No** (untouched; reused read-only) |
| Month 3 — Core services | `src/marketpulse/services/*.py` | **New** |
| Month 3 — HTTP API | `src/marketpulse/api/*.py` | **New** |
| Month 3 — Tests | `tests/test_m3_*.py` | **New** |
| Month 3 — Dependencies | `requirements-month3.txt` | **New** |

## End-to-End Integration Flow

```text
Month 1 Postgres (`daily_prices`, `quarantine`)
        │
        ▼  (read-only via `marketpulse.ml.data.load_prices_from_db` + `clean_prices`)
Month 3 `services/freshness.py`  ──►  data_status (`fresh`/`delayed`/`stale`/`incomplete`/`unavailable`)
        │
        ▼  (full-universe context via `marketpulse.ml.dataset.build_inference_frame`)
Month 2 Registry (`models/<name>/<version>/`)  ──►  raw -> calibrated probabilities
        │
        ▼
Month 3 `services/signals.py`  ──►  5-gate abstention + uncertainty + Opportunity Score (0-100)
        │
        ▼
Month 3 `services/contracts.py` (Blueprint §5.4 PredictionContract)
        │
        ├──► FastAPI (`api/app.py`)  ──►  Month 4 React UI
        └──► `services/store.py` (`predictions` table, append-only Postgres trigger)
                    │
                    ▼  (after target session closes)
             `services/resolver.py`  ──►  `prediction_outcomes` (append-only)
                    │
                    ▼
             `services/performance.py`  ──►  live accuracy, coverage, log loss, vs majority baseline
```

## Backtest Integration Flow

```text
Month 2 `run_walk_forward()` out-of-sample `oos` DataFrame
        │
        ▼
Month 3 `services/backtest.py`
  - Indian equity costs (`india_delivery`, `india_intraday`, `zero`)
  - Liquidity cap (% of 20-day ADV)
  - Long-only default (`allow_short=False`), optional shorting
  - Benchmarks: Gross (zero cost), Buy & Hold (equal weight), No-Trade (cash)
  - Regime breakdown (calm / normal / volatile via `ml.evaluate.add_regime`)
        │
        ▼
`reports/month3/bt_<timestamp>.{json,md}`  ──►  served by `GET /api/v1/backtests`
```

## Known Month 1/2 Findings Noted

1. **`src/marketpulse/db.py` line 69**: *(Fixed)* previously had `18 * 6` (1:48 AM); now uses `18 * 60` (6:00 PM IST). Month 3's `services/freshness.py` also implements the 18:00 IST cutoff independently.
2. **`src/marketpulse/fresh_check.py`**: executes SQL on import. Month 3 does not import it; instead it reuses `nse_calendar.HOLIDAYS`.
3. **Hardcoded `devpassword`**: *(Fixed)* `db.py` now reads `MARKETPULSE_DSN` (with local dev fallback), matching Month 3's `ServiceSettings.from_env()`.
4. **Month 2 verdict**: Latest saved `xgboost` and `random_forest` bundles (`20261222T141405Z`) have verdict `NO EDGE`. Month 3 surfaces `model_verdict`, sets `research_only: true`, and supports an optional strict `require_edge_verdict=True` gate.
5. **Holiday calendar coverage**: *(Updated)* `nse_calendar.HOLIDAYS` now covers Dec 2025 – Dec 2027 NSE equity weekday holidays.
