# MarketPulse AI: Detailed Report

28 December 2026 · [Back to README](../README.md)

## 1. Summary

The software works: 75 of 75 tests pass and the frontend builds. Direction prediction does not yet work well enough: the four live models are within 0.3 points of a simple guess. The most promising result is warning of moves larger than 3%, where the model beat a volatility rule in four periods out of four.

## 2. Objective



Checking candlestick charts and indicators for 500 stocks on four timeframes by hand is impractical. MarketPulse does the scan automatically and shows, for each stock, probabilities, a signal or “No signal”, and how well the model did in testing.

**How it works:** Yahoo Finance candles (delayed; Zerodha Kite optional) → validation → 22 features → XGBoost model per timeframe → probability calibration → FastAPI → React dashboard. During market hours the signals refresh about every 5 minutes while the server is running. The daily research pipeline also includes Random Forest.

**Stack:** Python, pandas, XGBoost, scikit-learn, FastAPI, PostgreSQL, React, TypeScript, Vite, Tailwind CSS; frontend on Vercel.

## 3. Method

- **Target:** the next candle’s move, labelled Down, Sideways or Up with a volatility-based threshold. Intraday labels do not cross overnight.
- **Order of time:** models are tested on data later than their training data; walk-forward repeats this over several periods.
- **Calibration and abstention:** probabilities are calibrated, and weak or stale cases show no signal.
- **Baselines:** every accuracy figure should be read against the majority class.
- **Costs:** backtests and confidence tests subtract trading costs.

## 4. Development

| Stage | Commit dates (2026) | What was built | Tests reported then | Guide |
|---|---|---|---|---|
| Month 1: data | 4–16 Dec | Yahoo download, validation and quarantine, PostgreSQL loading, holiday calendar, freshness and candles | not recorded | — |
| Month 2: research | 22 Dec | 22 features, labels, baselines, XGBoost and Random Forest, calibration, walk-forward | not recorded | — |
| Month 3: services | 24 Dec | Prediction API, abstention rules, immutable log, cost-aware backtests | 17 Month 3 and 40 earlier | [PDF](MarketPulse_Month3_Guide.pdf) |
| Month 4: dashboard | 24 Dec | React dashboard, scanner, stock page, explanations | 63 | [PDF](MarketPulse_Month4_Guide.pdf) |
| Month 5: live | 24 Dec | Feeds, WebSockets, alerts, login, watchlists, scheduler | 70 | [PDF](MarketPulse_Month5_Guide.pdf) |
| Month 6: production candidate | 26 Dec | Paper trading, monitoring, security, Docker stack | 72 | [PDF](MarketPulse_Month6_Guide.pdf) |
| Nifty 500 and redesign | 26–28 Dec | Four-timeframe models, refresh, big-move warning, new interface | 75 now | — |

“Month” names a build stage; the commit dates show the stages were completed within December.

## 5. Verification

- **pytest:** 75 passed, 0 failed (Python 3.12, PostgreSQL 16 without TimescaleDB, 28 December 2026).
- **Frontend type check and production build:** passed.
- **Security audit (local):** 5 pass, 3 warnings (development secret, database password and CORS defaults), 1 blocked (Yahoo data is not commercially licensed). The warnings depend on environment settings and need checking on the deployed server.
- **Launch readiness (local):** internal research beta only; commercial launch not allowed.
- **Model experiments:** run by the author on 28 December; screenshots below.
- **Not run for this document:** `multi/experiment.py`, and no functional test of the deployed site.

Passing software tests shows the code behaves as intended. It does not show the predictions are accurate.

The individual tests are listed in the [README](../README.md#software-tests).

## 6. Results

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

![bigmove test output](screenshots/tests/bigmove.png)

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

![sure 5m](screenshots/tests/sure_5m.png)

![sure 15m](screenshots/tests/sure_15m.png)

![sure 1h](screenshots/tests/sure_1h.png)

![sure 1d](screenshots/tests/sure_1d.png)

**The 5m result is not yet trustworthy.** In the breakdown run (215 calls), 212 were Down calls in the 9 o’clock hour and 213 came from 21 and 22 December. Without the three busiest days, one call remains.

![5m breakdown](screenshots/tests/sure_5m_breakdown_top.png)

![5m breakdown continued](screenshots/tests/sure_5m_breakdown_bottom.png)

### Do new clues help? (`multi/clues.py`)

Score: 50 is guessing. It measures telling rises from falls on days that did move.

| Features | P1 | P2 | P3 | P4 | Top picks vs average, after costs |
|---|---|---|---|---|---|
| Current | 53.0 | 53.8 | 57.0 | 53.8 | -0.279% |
| + similar companies | 53.0 | 54.3 | 57.2 | 54.2 | -0.286% |
| + India VIX | 59.3 | 55.1 | 55.1 | 53.0 | -0.290% |

The current features score above 50 in all four periods, a weak ranking signal. It is too small to cover costs, and neither addition helped consistently.

![clues test output](screenshots/tests/clues.png)

### Backtests

| Run | Model | Period | Trades | Strategy | Buy and hold |
|---|---|---|---|---|---|
| bt_20261224T124830Z | XGBoost, demo stocks | Apr 2024–Dec 2026 | 46 | -3.40% | +10.82% |
| bt_20261227T185423Z | nifty500-1d | Apr–Dec 2026 | 0 | 0.00% | +6.16% |
| bt_20261227T185542Z | nifty500-1d | Apr–Dec 2026 | 0 | 0.00% | +6.16% |

A 0.00% result means no trade was made, so it is not evidence of safety or skill.

### Earlier research on 10 stocks (report of 26 December)

Random Forest walk-forward accuracy was 35.9% against 33.3% for the majority baseline. The project’s own verdict was **weak / unproven**.

## 7. Conclusions

1. Accuracy alone is misleading because Sideways is often the most common intraday outcome.
2. Confidence has not yet proved a reliable filter.
3. Movement size looks more predictable than direction in these tests.
4. The app should present itself as a research and alerting tool, not a source of buy or sell calls.

## 8. Improvement plan

| # | Improvement | Test | Evidence |
|---|---|---|---|
| 1 | Make big-move warnings the main feature | `bigmove.py` | [Beat the simple rule in 4 of 4 periods](screenshots/tests/bigmove.png) |
| 2 | Predict relative ranking over longer horizons, not the next candle | `clues.py`, four live models | [Weak ranking signal, but next-day picks do not cover costs. Untested idea; try it with `multi/experiment.py`](screenshots/tests/clues.png) |
| 3 | Require confirmation across many days before showing confident calls | `sure.py` breakdown | [The 5m success came almost entirely from two mornings](screenshots/tests/sure_5m_breakdown_top.png) |
| 4 | Treat the market open separately and add time-of-day features | `sure.py` breakdown | [212 of 215 sure calls were in the 9 o’clock hour](screenshots/tests/sure_5m_breakdown_top.png) |
| 5 | Hide or label daily Up/Down calls as experimental | `sure.py` 1d | [17.3% right against a 28.5% guess](screenshots/tests/sure_1d.png) |
| 6 | Collect longer intraday history | `sure.py` 15m and 1h | [Very few confident calls; free 5m and 15m history is about 60 days](screenshots/tests/sure_1h.png) |
| 7 | Add genuinely new data (results dates, delivery %, opening gap) and test one at a time | `clues.py` | [Sector and VIX features did not help consistently](screenshots/tests/clues.png) |

Judge every change by walk-forward results after costs, keeping one final period untouched. These are proposals; none has been shown to raise accuracy yet.

## 9. Limitations

- Yahoo data is delayed, can miss symbols and is not licensed for commercial use.
- Intraday history is short, and using today’s index members on old data favours survivors.
- The saved snapshot used for the screenshots did not include big-move warnings yet.
- The Universe, login-based and demo features cover fewer stocks than the Nifty 500 tab.
