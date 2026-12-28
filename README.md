# MarketPulse AI

MarketPulse AI is a research dashboard that estimates whether Nifty 500 stocks may go **Down, Sideways or Up** over the next 5 minutes, 15 minutes, hour and day.

**Live app:** https://stock-predictor-eosin-chi.vercel.app/

> Research and learning project. Not investment advice and not SEBI-registered research. Current tests show **no reliable edge in predicting direction**.

## Problem and solution

Checking candlestick charts and indicators for 500 stocks on four timeframes by hand is impractical. MarketPulse does the scan automatically and shows, for each stock, probabilities, a signal or “No signal”, and how well the model did in testing.

**How it works:** Yahoo Finance candles (delayed; Zerodha Kite optional) → validation → 22 features → XGBoost model per timeframe → probability calibration → FastAPI → React dashboard. During market hours the signals refresh about every 5 minutes while the server is running. The daily research pipeline also includes Random Forest.

**Stack:** Python, pandas, XGBoost, scikit-learn, FastAPI, PostgreSQL, React, TypeScript, Vite, Tailwind CSS; frontend on Vercel.

**[Read the detailed report](docs/REPORT.md)**

## Contents
[Tabs](#interface-and-tabs) · [Build](#how-we-built-it) · [Software tests](#software-tests) · [Model results](#model-test-results) · [Improvements](#how-to-improve-accuracy) · [Run it](#run-locally) · [Limitations](#limitations)

## Interface and tabs

Screenshots were taken from a local run on 28 December using saved signals, with no market-data connection and an empty price database. Empty panels, “N/A” quotes and the “DB empty” badge come from that setup.

### Nifty 500 Live

Down / Sideways / Up chances for each stock on 5m, 15m, 1h and 1d, with search, bar toggle, refresh and each model’s test score beside its baseline.

![Nifty 500 Live](docs/screenshots/tabs/01_nifty500.png)

### Scanner

Ranks the demo stocks by an Opportunity Score, with filters for timeframe, confidence, margin, signal and watchlist. The score orders the list; it is not a profit probability.

![Scanner](docs/screenshots/tabs/02_scanner.png)

### Stock & XAI

One stock in detail: probabilities, uncertainty, data status and which features pushed the model’s answer.

![Stock & XAI](docs/screenshots/tabs/03_stock.png)

### Live & Alerts

Recent quotes and alerts for signal changes and data problems.

![Live & Alerts](docs/screenshots/tabs/04_live.png)

### Universe

Browse and star the 50-stock registry, filtered by tier or sector.

![Universe](docs/screenshots/tabs/05_universe.png)

### Paper Trade

Sign in and practise with pretend money, including Indian trading costs. No real orders.

![Paper Trade](docs/screenshots/tabs/06_paper.png)

### Prediction Log

Saved daily predictions, later compared with what happened.

![Prediction Log](docs/screenshots/tabs/07_log.png)

### Performance & Backtests

Live track record and cost-aware historical simulations.

![Performance & Backtests](docs/screenshots/tabs/08_performance.png)

### Data & Models

Data freshness, quarantined rows and saved model versions.

![Data & Models](docs/screenshots/tabs/09_data.png)

### Ops & Beta

Speed, errors, drift, security audit and launch readiness.

![Ops & Beta](docs/screenshots/tabs/10_ops.png)


## How we built it

| Stage | Commit dates (2026) | What was built | Tests reported then | Guide |
|---|---|---|---|---|
| Month 1: data | 4–16 Dec | Yahoo download, validation and quarantine, PostgreSQL loading, holiday calendar, freshness and candles | not recorded | — |
| Month 2: research | 22 Dec | 22 features, labels, baselines, XGBoost and Random Forest, calibration, walk-forward | not recorded | — |
| Month 3: services | 24 Dec | Prediction API, abstention rules, immutable log, cost-aware backtests | 17 Month 3 and 40 earlier | [PDF](docs/MarketPulse_Month3_Guide.pdf) |
| Month 4: dashboard | 24 Dec | React dashboard, scanner, stock page, explanations | 63 | [PDF](docs/MarketPulse_Month4_Guide.pdf) |
| Month 5: live | 24 Dec | Feeds, WebSockets, alerts, login, watchlists, scheduler | 70 | [PDF](docs/MarketPulse_Month5_Guide.pdf) |
| Month 6: production candidate | 26 Dec | Paper trading, monitoring, security, Docker stack | 72 | [PDF](docs/MarketPulse_Month6_Guide.pdf) |
| Nifty 500 and redesign | 26–28 Dec | Four-timeframe models, refresh, big-move warning, new interface | 75 now | — |

“Month” names a build stage; the commit dates show the stages were completed within December.

## Software tests

- **pytest:** 75 passed, 0 failed (Python 3.12, PostgreSQL 16 without TimescaleDB, 28 December 2026).
- **Frontend type check and production build:** passed.
- **Security audit (local):** 5 pass, 3 warnings (development secret, database password and CORS defaults), 1 blocked (Yahoo data is not commercially licensed). The warnings depend on environment settings and need checking on the deployed server.
- **Launch readiness (local):** internal research beta only; commercial launch not allowed.
- **Model experiments:** run by the author on 28 December; screenshots below.
- **Not run for this document:** `multi/experiment.py`, and no functional test of the deployed site.

Passing software tests shows the code behaves as intended. It does not show the predictions are accurate.


### `test_candles.py` (1 passed)

| Test | What a pass shows | Result |
|---|---|---|
| `first_15m_candle` | 15 one-minute bars combine into correct open, high, low, close and volume | Passed |

### `test_db.py` (2 passed)

| Test | What a pass shows | Result |
|---|---|---|
| `first_load` | Good rows are stored and the bad row is quarantined | Passed |
| `second_load_adds_nothing` | Loading the same data twice adds no duplicates | Passed |

### `test_m3_api.py` (3 passed)

| Test | What a pass shows | Result |
|---|---|---|
| `health_models_data_status` | Health, model list and data status endpoints respond | Passed |
| `scanner_generate_history_resolve_performance_and_backtests` | The full predict, log, resolve and report flow works, and repeat logging adds nothing | Passed |
| `unavailable_db_degrades_gracefully` | A database outage gives a clear degraded status | Passed |

### `test_m3_backtest.py` (5 passed)

| Test | What a pass shows | Result |
|---|---|---|
| `indian_cost_presets_ordering` | Intraday costs are below delivery costs | Passed |
| `zero_cost_gross_equals_net_and_costs_reduce_net` | Costs always reduce backtest returns | Passed |
| `liquidity_cap_limits_position_weight` | Thinly traded stocks get smaller positions | Passed |
| `short_selling_toggle` | Short trades happen only when allowed | Passed |
| `return_metrics_and_report_writer` | Drawdown figures and report files are produced | Passed |

### `test_m3_signals_freshness.py` (7 passed)

| Test | What a pass shows | Result |
|---|---|---|
| `last_expected_trading_day_uses_1800_ist_cutoff` | Daily data is expected from 18:00 IST | Passed |
| `last_expected_trading_day_skips_weekend_and_holiday` | Weekends and holidays are skipped | Passed |
| `next_trading_day_and_expiry` | Prediction target and expiry dates are correct | Passed |
| `assess_symbol_freshness_states` | Data is labelled fresh, delayed, stale, incomplete or unavailable | Passed |
| `uncertainty_and_expected_return` | Uncertainty and expected return are calculated correctly | Passed |
| `signal_gates_in_priority_order` | Stale, illiquid, low-confidence or ambiguous cases give no signal | Passed |
| `opportunity_score_caps` | Weak or stale predictions cannot score highly | Passed |

### `test_m3_store_resolver.py` (2 passed)

| Test | What a pass shows | Result |
|---|---|---|
| `store_is_idempotent_and_immutable` | Logged predictions cannot be duplicated or altered (in-memory store) | Passed |
| `resolve_and_performance_scorecard` | Predictions are scored once the real price is known | Passed |

### `test_m4_explain_api.py` (3 passed)

| Test | What a pass shows | Result |
|---|---|---|
| `explanation_xgboost_native_treeshap` | XGBoost predictions come with TreeSHAP explanations | Passed |
| `explanation_random_forest_fallback` | Random Forest predictions are explained too | Passed |
| `cors_and_error_handling` | The dashboard origin is allowed and bad requests get clear errors | Passed |

### `test_m5_live.py` (7 passed)

| Test | What a pass shows | Result |
|---|---|---|
| `password_hashing_and_jwt_roundtrip` | Passwords are hashed and forged tokens rejected | Passed |
| `universe_expanded_nifty50` | The registry lists 50 stocks and filters by sector | Passed |
| `auth_and_watchlist_crud` | Register, login and watchlist actions work | Passed |
| `feeds_quotes_and_intraday` | Quote and candle endpoints work on a simulated feed | Passed |
| `alert_evaluator_transitions_and_dedup` | Alerts fire on changes without repeating | Passed |
| `scheduler_manual_run_and_error_capture` | Background jobs run and record errors | Passed |
| `jobs_alerts_and_websocket_stream` | Job status and the WebSocket stream work | Passed |

### `test_m6_prod.py` (5 passed)

| Test | What a pass shows | Result |
|---|---|---|
| `paper_trading_lifecycle_and_guards` | Practice buys and sells include costs; overselling and overspending are rejected | Passed |
| `security_headers_and_rate_limiter` | Security headers are set and excess requests blocked | Passed |
| `drift_monitor_states` | A drop in model quality is detected | Passed |
| `metrics_security_audit_and_compliance_readiness` | Metrics, security audit and readiness reports respond | Passed |
| `concurrent_load_smoke_and_regression` | A small burst of parallel requests succeeds | Passed |

### `test_ml_db_route.py` (1 passed)

| Test | What a pass shows | Result |
|---|---|---|
| `round_trip_through_postgres` | Prices saved to PostgreSQL read back unchanged | Passed |

### `test_ml_features.py` (5 passed)

| Test | What a pass shows | Result |
|---|---|---|
| `features_have_no_lookahead` | Features never use future data | Passed |
| `known_values` | Feature formulas match hand calculations | Passed |
| `rsi_bounds_and_direction` | RSI stays in 0 to 100 and follows the trend | Passed |
| `all_features_exist_and_no_inf` | Every feature is present with no infinite values | Passed |
| `market_context_is_cross_sectional_mean` | Market features are the average across stocks | Passed |

### `test_ml_labels_splits.py` (9 passed)

| Test | What a pass shows | Result |
|---|---|---|
| `fixed_threshold_labels_known_answer` | Down, Sideways and Up labels are correct | Passed |
| `last_horizon_rows_have_no_label` | Unknown future rows are not labelled | Passed |
| `threshold_uses_only_past_data` | Label thresholds use only past data | Passed |
| `vol_scaled_threshold_has_floor` | Thresholds never fall below the minimum | Passed |
| `class_balance_sums_to_one` | Class shares add up to 100% | Passed |
| `chronological_split_order_and_purge` | Train, validation and test are in time order with gaps | Passed |
| `split_rows_never_overlap` | No row is in two splits | Passed |
| `split_too_small_raises` | Too little data raises an error | Passed |
| `walk_forward_folds_expand_and_never_leak` | Walk-forward always trains on the past only | Passed |

### `test_ml_models_eval.py` (15 passed)

| Test | What a pass shows | Result |
|---|---|---|
| `majority_baseline` | The majority-class baseline is correct | Passed |
| `last_move_baseline_learns_reversal` | The last-move baseline learns a simple pattern | Passed |
| `calibrator_improves_overconfident_probabilities` | Calibration reduces overconfidence | Passed |
| `calibrator_is_identity_when_data_too_small` | Calibration is skipped on too little data | Passed |
| `isotonic_calibrator_runs` | Isotonic calibration gives valid probabilities | Passed |
| `perfect_predictions_score_perfectly` | Metrics give full marks to perfect answers | Passed |
| `log_loss_of_uniform_guess` | Log loss of a blind guess is ln 3 | Passed |
| `abstention_coverage_shrinks_with_threshold` | A higher confidence bar means fewer signals | Passed |
| `reliability_and_signal_tables` | Reliability and signal tables are well formed | Passed |
| `regimes_split_into_terciles` | Days split into calm, normal and volatile | Passed |
| `bootstrap_detects_real_gain_and_rarely_fires_on_noise` | The significance test detects real gains and rarely noise | Passed |
| `models_fit_and_return_aligned_probabilities` | Models return three valid probabilities | Passed |
| `fit_model_rejects_missing_class` | Training fails if a class is missing | Passed |
| `signal_rules` | Probabilities map to the right signal | Passed |
| `registry_roundtrip_and_inference` | Saved models reload and predict | Passed |

### `test_ml_pipeline.py` (8 passed)

| Test | What a pass shows | Result |
|---|---|---|
| `pipeline_finds_no_edge_in_pure_noise` | No edge is claimed on random data | Passed |
| `pipeline_finds_a_planted_edge` | A deliberately planted pattern is found | Passed |
| `features_do_not_contain_the_answer` | The target has not leaked into features | Passed |
| `dataset_is_sorted_and_clean` | The dataset is sorted with no missing values | Passed |
| `inference_frame_is_latest_day_per_stock` | Live predictions use each stock’s latest day | Passed |
| `report_files_and_model_bundles` | Reports and model files are saved and usable | Passed |
| `real_reliance_csv_end_to_end_features` | A real Reliance file passes through to features | Passed |
| `db_loader_builds_expected_sql` | The loader sends the expected query | Passed |

### `test_validate.py` (2 passed)

| Test | What a pass shows | Result |
|---|---|---|
| `zero_volume_row_is_quarantined` | A zero-volume row is set aside | Passed |
| `good_rows_are_untouched` | Valid rows are not changed | Passed |

## Model test results

### Test accuracy of the four live models

| Timeframe | Model | Simple guess | Difference |
|---|---|---|---|
| 5m | 57.9% | 57.7% | +0.2 |
| 15m | 57.5% | 57.2% | +0.3 |
| 1h | 60.0% | 60.0% | -0.1 |
| 1d | 44.9% | 44.7% | +0.2 |

The simple guess always picks the most common class. A difference this small is not a useful edge.

### Big-move warning (`multi/bigmove.py`)

Of 100 stocks flagged, how many then moved more than 3% the next day:

| Period | Any stock | Simple rule | Model |
|---|---|---|---|
| Jan–Jul 2025 | 17 | 27 | 31 |
| Jul 2025–Jan 2026 | 9 | 20 | 24 |
| Jan–Jul 2026 | 18 | 29 | 33 |
| Jul–Dec 2026 | 12 | 24 | 27 |

The model beats the simple rule (recent volatility) in all four periods. It does not say which direction, and most flagged stocks do not move that much. The saved model’s own held-out slice gives 29% against 13% for any stock.

![bigmove test output](docs/screenshots/tests/bigmove.png)

### Are confident calls better? (`multi/sure.py`)

Money per trade is after an assumed cost of 0.10% intraday and 0.32% daily.

| Timeframe | Confidence | Calls | Right | Guess | Money per trade |
|---|---|---|---|---|---|
| 5m | 45–55% | 1672 | 34.3% | 21.8% | -0.107% |
| 5m | 55–65% | 219 | 55.7% | 21.9% | +0.038% |
| 15m | 45–55% | 640 | 23.3% | 22.5% | -0.126% |
| 15m | 55–65% | 29 | 37.9% | 22.7% | -0.043% |
| 1h | 45–55% | 18 | 27.8% | 20.0% | -0.190% |
| 1d | 45–55% | 139 | 17.3% | 28.5% | -1.190% |

![sure 5m](docs/screenshots/tests/sure_5m.png)

![sure 15m](docs/screenshots/tests/sure_15m.png)

![sure 1h](docs/screenshots/tests/sure_1h.png)

![sure 1d](docs/screenshots/tests/sure_1d.png)

**The 5m result is not yet trustworthy.** In the breakdown run (215 calls), 212 were Down calls in the 9 o’clock hour and 213 came from 21 and 22 December. Without the three busiest days, one call remains.

![5m breakdown](docs/screenshots/tests/sure_5m_breakdown_top.png)

![5m breakdown continued](docs/screenshots/tests/sure_5m_breakdown_bottom.png)

### Do new clues help? (`multi/clues.py`)

Score: 50 is guessing. It measures telling rises from falls on days that did move.

| Features | P1 | P2 | P3 | P4 | Top picks vs average, after costs |
|---|---|---|---|---|---|
| Current | 53.0 | 53.8 | 57.0 | 53.8 | -0.279% |
| + similar companies | 53.0 | 54.3 | 57.2 | 54.2 | -0.286% |
| + India VIX | 59.3 | 55.1 | 55.1 | 53.0 | -0.290% |

The current features score above 50 in all four periods, a weak ranking signal. It is too small to cover costs, and neither addition helped consistently.

![clues test output](docs/screenshots/tests/clues.png)

### Backtests

| Run | Model | Period | Trades | Strategy | Buy and hold |
|---|---|---|---|---|---|
| bt_20261224T124830Z | XGBoost, demo stocks | Apr 2024–Dec 2026 | 46 | -3.40% | +10.82% |
| bt_20261227T185423Z | nifty500-1d | Apr–Dec 2026 | 0 | 0.00% | +6.16% |
| bt_20261227T185542Z | nifty500-1d | Apr–Dec 2026 | 0 | 0.00% | +6.16% |

A 0.00% result means no trade was made, so it is not evidence of safety or skill.

### Earlier research on 10 stocks (report of 26 December)

Random Forest walk-forward accuracy was 35.9% against 33.3% for the majority baseline. The project’s own verdict was **weak / unproven**.

## How to improve accuracy

| # | Improvement | Test | Evidence |
|---|---|---|---|
| 1 | Make big-move warnings the main feature | `bigmove.py` | [Beat the simple rule in 4 of 4 periods](docs/screenshots/tests/bigmove.png) |
| 2 | Predict relative ranking over longer horizons, not the next candle | `clues.py`, four live models | [Weak ranking signal, but next-day picks do not cover costs. Untested idea; try it with `multi/experiment.py`](docs/screenshots/tests/clues.png) |
| 3 | Require confirmation across many days before showing confident calls | `sure.py` breakdown | [The 5m success came almost entirely from two mornings](docs/screenshots/tests/sure_5m_breakdown_top.png) |
| 4 | Treat the market open separately and add time-of-day features | `sure.py` breakdown | [212 of 215 sure calls were in the 9 o’clock hour](docs/screenshots/tests/sure_5m_breakdown_top.png) |
| 5 | Hide or label daily Up/Down calls as experimental | `sure.py` 1d | [17.3% right against a 28.5% guess](docs/screenshots/tests/sure_1d.png) |
| 6 | Collect longer intraday history | `sure.py` 15m and 1h | [Very few confident calls; free 5m and 15m history is about 60 days](docs/screenshots/tests/sure_1h.png) |
| 7 | Add genuinely new data (results dates, delivery %, opening gap) and test one at a time | `clues.py` | [Sector and VIX features did not help consistently](docs/screenshots/tests/clues.png) |

Judge every change by walk-forward results after costs, keeping one final period untouched. These are proposals; none has been shown to raise accuracy yet.

## Run locally

```powershell
python -m venv .venv; .venv\Scripts\Activate.ps1
pip install -r requirements-month1.txt -r requirements-month2.txt -r requirements-month3.txt
$env:PYTHONPATH="src"
python -m marketpulse.multi.engine train
uvicorn marketpulse.multi.app:app --port 8000
# second terminal
cd frontend; npm install; npm run dev
```

Open http://localhost:5173. The database tests and some tabs need PostgreSQL (see `deploy/docker-compose.yml`). Run the tests with `python -m pytest -v`.

```powershell
python -m marketpulse.multi.bigmove
python -m marketpulse.multi.sure 5m
python -m marketpulse.multi.clues
```

## Limitations

- Yahoo data is delayed, can miss symbols and is not licensed for commercial use.
- Intraday history is short, and using today’s index members on old data favours survivors.
- The saved snapshot used for the screenshots did not include big-move warnings yet.
- The Universe, login-based and demo features cover fewer stocks than the Nifty 500 tab.
