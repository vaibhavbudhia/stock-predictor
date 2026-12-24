"""Cost-aware backtesting engine for Month 3 (Blueprint §3.5 & §5.3).

Simulates realistic daily trading on out-of-sample walk-forward predictions:
  * Indian equity transaction costs (brokerage, STT, exchange fees, SEBI fee,
    stamp duty, GST, bid-ask half-spread, slippage).
  * Liquidity cap (max fraction of each stock's 20-day average daily traded value).
  * Long-only cash delivery default (`allow_short=False`), optional shorting.
  * Honest comparisons against:
      1. Gross (zero-cost) strategy  -> quantifies exact cost drag
      2. Buy-and-hold equal-weight universe
      3. No-trade baseline (cash = 0% return)
  * Performance across market regimes (calm / normal / volatile).

No look-ahead: positions for the next trading day are decided solely from the
calibrated probabilities produced at day t close (`oos` from Month 2 walk-forward),
and earn `fwd_ret` (day t close -> day t+1 close).
"""
from __future__ import annotations

import json
import math
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

from marketpulse.ml.evaluate import add_regime
from marketpulse.ml.walkforward import get_proba
from marketpulse.services.config import COST_PRESETS, BacktestConfig, CostModel, DISCLAIMER


def _max_drawdown(equity: np.ndarray) -> tuple[float, int]:
    """Return (max_drawdown_fraction <= 0, max_drawdown_duration_days)."""
    if len(equity) == 0:
        return 0.0, 0
    peaks = np.maximum.accumulate(equity)
    dd = equity / np.where(peaks > 0, peaks, 1.0) - 1.0
    max_dd = float(dd.min())
    max_dur, cur_dur = 0, 0
    for val in dd:
        if val < 0:
            cur_dur += 1
            if cur_dur > max_dur:
                max_dur = cur_dur
        else:
            cur_dur = 0
    return max_dd, max_dur


def compute_return_metrics(
    daily_returns: np.ndarray,
    initial_capital: float = 100_000.0,
    trading_days_per_year: int = 252,
) -> dict:
    """Standard risk-adjusted return scorecard for a daily return series."""
    r = np.asarray(daily_returns, dtype=float)
    r = np.where(np.isfinite(r), r, 0.0)
    n = len(r)
    if n == 0:
        return {
            "n_days": 0, "total_return": 0.0, "cagr": 0.0, "annualized_vol": 0.0,
            "sharpe": 0.0, "sortino": 0.0, "max_drawdown": 0.0,
            "max_drawdown_days": 0, "win_day_rate": 0.0, "ending_capital": initial_capital,
        }
    equity = initial_capital * np.cumprod(1.0 + r)
    total_ret = float(equity[-1] / initial_capital - 1.0)
    years = max(n / trading_days_per_year, 1e-6)
    cagr = float((equity[-1] / initial_capital) ** (1.0 / years) - 1.0) if equity[-1] > 0 else -1.0
    mean_r = float(r.mean())
    std_r = float(r.std(ddof=1)) if n > 1 else 0.0
    ann_vol = std_r * math.sqrt(trading_days_per_year)
    sharpe = (mean_r / std_r * math.sqrt(trading_days_per_year)) if std_r > 1e-12 else 0.0
    downside = r[r < 0]
    down_std = float(np.sqrt(np.mean(downside ** 2))) if len(downside) > 0 else 0.0
    sortino = (mean_r / down_std * math.sqrt(trading_days_per_year)) if down_std > 1e-12 else 0.0
    max_dd, max_dd_days = _max_drawdown(np.concatenate([[initial_capital], equity]))
    active = r[r != 0]
    win_rate = float((active > 0).mean()) if len(active) > 0 else 0.0
    return {
        "n_days": int(n),
        "total_return": round(total_ret, 6),
        "cagr": round(cagr, 6),
        "annualized_vol": round(ann_vol, 6),
        "sharpe": round(float(sharpe), 4),
        "sortino": round(float(sortino), 4),
        "max_drawdown": round(max_dd, 6),
        "max_drawdown_days": int(max_dd_days),
        "win_day_rate": round(win_rate, 4),
        "ending_capital": round(float(equity[-1]), 2),
    }


def _compute_adv_map(prices: pd.DataFrame | None, window: int = 20) -> dict[tuple[str, pd.Timestamp], float]:
    """Compute backward-looking 20-day average daily traded value (INR) per (symbol, date)."""
    if prices is None or prices.empty:
        return {}
    adv: dict[tuple[str, pd.Timestamp], float] = {}
    for sym, g in prices.sort_values(["symbol", "date"]).groupby("symbol", sort=True):
        val = (g["close"].astype(float) * g["volume"].astype(float)).rolling(window, min_periods=1).mean()
        for d, v in zip(pd.to_datetime(g["date"]).dt.normalize(), val):
            if np.isfinite(v) and v > 0:
                adv[(str(sym), d)] = float(v)
    return adv


def run_backtest(
    oos: pd.DataFrame,
    *,
    model_name: str = "unknown",
    cost_model: CostModel | None = None,
    cfg: BacktestConfig | None = None,
    prices: pd.DataFrame | None = None,
    proba_prefix: str = "cal",
) -> dict:
    """Run a realistic daily portfolio backtest on out-of-sample predictions.

    Required columns in `oos`:
      symbol, date, fwd_ret, and `<proba_prefix>_down`, `<proba_prefix>_sideways`,
      `<proba_prefix>_up`. Optional: `mkt_vol_20` (for regime breakdown).
    """
    cfg = cfg or BacktestConfig()
    cost_model = cost_model or COST_PRESETS["india_delivery"]

    df = oos.copy()
    df["date"] = pd.to_datetime(df["date"]).dt.normalize()
    df = df.sort_values(["date", "symbol"]).reset_index(drop=True)

    proba = get_proba(df, proba_prefix)
    df["_p_down"] = proba[:, 0]
    df["_p_sideways"] = proba[:, 1]
    df["_p_up"] = proba[:, 2]
    sorted_p = np.sort(proba, axis=1)
    df["_top_p"] = sorted_p[:, -1]
    df["_margin"] = sorted_p[:, -1] - sorted_p[:, -2]
    df["_best_cls"] = proba.argmax(axis=1)  # 0 down, 1 sideways, 2 up

    adv_map = _compute_adv_map(prices)
    buy_rate = cost_model.buy_cost_rate()
    sell_rate = cost_model.sell_cost_rate()

    dates = sorted(df["date"].unique())
    prev_weights: dict[str, float] = {}
    equity_net = cfg.initial_capital
    equity_gross = cfg.initial_capital

    daily_records: list[dict] = []
    trade_returns: list[float] = []
    total_turnover = 0.0
    total_cost_frac = 0.0
    n_trades = 0
    liquidity_capped_orders = 0

    for d in dates:
        day_df = df[df["date"] == d]
        # Candidate signals passing confidence & margin gates
        candidates = day_df[
            (day_df["_top_p"] >= cfg.abstain_threshold)
            & (day_df["_margin"] >= cfg.min_margin)
            & (
                (day_df["_best_cls"] == 2)
                | ((day_df["_best_cls"] == 0) & cfg.allow_short)
            )
        ].copy()

        # Rank strongest conviction first, cap at max_positions
        if not candidates.empty:
            candidates = candidates.sort_values("_top_p", ascending=False).head(cfg.max_positions)

        target_weights: dict[str, float] = {}
        slot_w = 1.0 / max(cfg.max_positions, 1)
        for _, row in candidates.iterrows():
            sym = str(row["symbol"])
            direction = 1.0 if int(row["_best_cls"]) == 2 else -1.0
            desired_w = direction * slot_w
            adv = adv_map.get((sym, d))
            if adv is not None and equity_net > 0 and cfg.max_adv_participation > 0:
                max_notional = adv * cfg.max_adv_participation
                max_w = max_notional / equity_net
                if abs(desired_w) > max_w:
                    desired_w = math.copysign(max_w, desired_w)
                    liquidity_capped_orders += 1
            target_weights[sym] = desired_w

        # Compute turnover & exact side-aware transaction cost (buys vs sells)
        all_syms = set(prev_weights) | set(target_weights)
        day_cost_frac = 0.0
        day_turnover = 0.0
        for sym in all_syms:
            delta = target_weights.get(sym, 0.0) - prev_weights.get(sym, 0.0)
            if abs(delta) > 1e-9:
                day_turnover += abs(delta)
                n_trades += 1
                day_cost_frac += abs(delta) * (buy_rate if delta > 0 else sell_rate)

        ret_map = dict(zip(day_df["symbol"].astype(str), day_df["fwd_ret"].astype(float)))
        gross_ret = sum(w * ret_map.get(sym, 0.0) for sym, w in target_weights.items())
        net_ret = gross_ret - day_cost_frac

        # Per-slot trade return tracking (after per-side turnover cost)
        for sym, w in target_weights.items():
            prev_w = prev_weights.get(sym, 0.0)
            delta = w - prev_w
            r_sym = ret_map.get(sym, 0.0)
            leg_cost = abs(delta) * (buy_rate if delta > 0 else sell_rate) if abs(delta) > 1e-9 else 0.0
            if abs(w) > 1e-9:
                trade_returns.append((w * r_sym - leg_cost) / abs(w))

        # Equal-weight buy-and-hold benchmark on the same date's universe
        bh_rets = day_df["fwd_ret"].astype(float).dropna()
        bh_ret = float(bh_rets.mean()) if not bh_rets.empty else 0.0

        equity_gross *= (1.0 + gross_ret)
        equity_net *= (1.0 + net_ret)
        total_turnover += day_turnover
        total_cost_frac += day_cost_frac
        prev_weights = target_weights

        daily_records.append({
            "date": str(d.date()),
            "n_positions": len(target_weights),
            "exposure": round(sum(abs(w) for w in target_weights.values()), 4),
            "gross_ret": round(gross_ret, 6),
            "cost_drag": round(day_cost_frac, 6),
            "net_ret": round(net_ret, 6),
            "bh_ret": round(bh_ret, 6),
            "equity_net": round(equity_net, 2),
            "equity_gross": round(equity_gross, 2),
            "mkt_vol_20": float(day_df["mkt_vol_20"].mean()) if "mkt_vol_20" in day_df.columns else np.nan,
        })

    daily_df = pd.DataFrame(daily_records)
    net_metrics = compute_return_metrics(
        daily_df["net_ret"].to_numpy(), cfg.initial_capital, cfg.trading_days_per_year
    )
    gross_metrics = compute_return_metrics(
        daily_df["gross_ret"].to_numpy(), cfg.initial_capital, cfg.trading_days_per_year
    )
    bh_metrics = compute_return_metrics(
        daily_df["bh_ret"].to_numpy(), cfg.initial_capital, cfg.trading_days_per_year
    )
    no_trade_metrics = compute_return_metrics(
        np.zeros(len(daily_df)), cfg.initial_capital, cfg.trading_days_per_year
    )

    wins = [t for t in trade_returns if t > 0]
    losses = [t for t in trade_returns if t < 0]
    gross_profit = sum(wins)
    gross_loss = abs(sum(losses))
    profit_factor = round(gross_profit / gross_loss, 4) if gross_loss > 1e-12 else (999.0 if gross_profit > 0 else 0.0)

    # Regime breakdown (only when mkt_vol_20 exists)
    regimes: list[dict] = []
    if "mkt_vol_20" in daily_df.columns and daily_df["mkt_vol_20"].notna().sum() >= 3:
        reg_labels = add_regime(daily_df.fillna({"mkt_vol_20": daily_df["mkt_vol_20"].median()}))
        for name in ("calm", "normal", "volatile"):
            m = (reg_labels == name).to_numpy()
            if m.any():
                sub = daily_df.loc[m]
                rm = compute_return_metrics(sub["net_ret"].to_numpy(), cfg.initial_capital, cfg.trading_days_per_year)
                bm = compute_return_metrics(sub["bh_ret"].to_numpy(), cfg.initial_capital, cfg.trading_days_per_year)
                regimes.append({
                    "regime": name,
                    "n_days": int(m.sum()),
                    "exposure_pct": round(float(sub["exposure"].mean() * 100), 2),
                    "net_total_return": rm["total_return"],
                    "net_sharpe": rm["sharpe"],
                    "bh_total_return": bm["total_return"],
                })

    active_days_pct = float((daily_df["n_positions"] > 0).mean() * 100) if not daily_df.empty else 0.0
    avg_exposure_pct = float(daily_df["exposure"].mean() * 100) if not daily_df.empty else 0.0

    # Honest verdict string
    if net_metrics["total_return"] > 0 and net_metrics["sharpe"] > bh_metrics["sharpe"]:
        verdict = "OUTPERFORMS_BENCHMARK_NET (check stability & slippage sensitivity)"
    elif net_metrics["total_return"] > 0:
        verdict = "POSITIVE_NET_BUT_LAGS_BUY_AND_HOLD"
    elif gross_metrics["total_return"] > 0 and net_metrics["total_return"] <= 0:
        verdict = "ERASED_BY_COSTS (gross positive, net negative)"
    else:
        verdict = "UNDERPERFORMS_NO_TRADE (cash beats net strategy)"

    # Build equity curve (compact daily points for API/UI charts)
    equity_curve = []
    bh_eq = cfg.initial_capital
    for rec in daily_records:
        bh_eq *= (1.0 + rec["bh_ret"])
        equity_curve.append({
            "date": rec["date"],
            "equity_net": rec["equity_net"],
            "equity_gross": rec["equity_gross"],
            "equity_bh": round(bh_eq, 2),
            "n_positions": rec["n_positions"],
        })

    return {
        "model_name": model_name,
        "proba_prefix": proba_prefix,
        "period_start": daily_records[0]["date"] if daily_records else None,
        "period_end": daily_records[-1]["date"] if daily_records else None,
        "config": cfg.to_dict(),
        "cost_model": cost_model.to_dict(),
        "summary": {
            "n_trades": int(n_trades),
            "total_turnover": round(total_turnover, 4),
            "total_cost_drag_pct": round(total_cost_frac * 100.0, 4),
            "cost_drag_return_gap_pct": round((gross_metrics["total_return"] - net_metrics["total_return"]) * 100.0, 4),
            "active_days_pct": round(active_days_pct, 2),
            "avg_exposure_pct": round(avg_exposure_pct, 2),
            "liquidity_capped_orders": int(liquidity_capped_orders),
            "position_day_win_rate": round(len(wins) / max(len(trade_returns), 1), 4),
            "profit_factor": profit_factor,
            "avg_position_day_net_return": round(float(np.mean(trade_returns)), 6) if trade_returns else 0.0,
        },
        "strategies": {
            "net": net_metrics,
            "gross": gross_metrics,
            "buy_and_hold_eq_weight": bh_metrics,
            "no_trade_cash": no_trade_metrics,
        },
        "regimes": regimes,
        "verdict": verdict,
        "equity_curve": equity_curve,
        "disclaimer": DISCLAIMER,
    }


def format_backtest_markdown(report: dict) -> str:
    """Human-readable Markdown summary for a Month 3 backtest run."""
    s = report["strategies"]
    sm = report["summary"]
    cm = report["cost_model"]
    pct = lambda x: f"{x * 100:.2f}%"
    lines = [
        f"# MarketPulse AI - Month 3 Backtest Report ({report['run_id']})",
        "",
        f"- Model: **{report['model_name']}** (`{report['proba_prefix']}` probabilities)",
        f"- Period: {report['period_start']} to {report['period_end']} ({s['net']['n_days']} trading days)",
        f"- Cost preset: `{cm['name']}` ({cm['round_trip_bps']:.2f} bps round-trip; buy {cm['buy_cost_bps']:.2f} bps, sell {cm['sell_cost_bps']:.2f} bps)",
        f"- Rules: `{report['config']}`",
        f"- **Verdict: {report['verdict']}**",
        "",
        "## Strategy Comparison",
        "",
        "| Strategy | Total Return | CAGR | Ann. Vol | Sharpe | Sortino | Max DD | DD Days | Ending Capital |",
        "|---|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for label, key in (
        ("Net (after costs)", "net"),
        ("Gross (zero cost)", "gross"),
        ("Buy & Hold (eq. wt)", "buy_and_hold_eq_weight"),
        ("No-Trade (cash)", "no_trade_cash"),
    ):
        m = s[key]
        lines.append(
            f"| {label} | {pct(m['total_return'])} | {pct(m['cagr'])} | {pct(m['annualized_vol'])} | "
            f"{m['sharpe']:.2f} | {m['sortino']:.2f} | {pct(m['max_drawdown'])} | {m['max_drawdown_days']} | "
            f"{m['ending_capital']:,.2f} |"
        )
    lines.extend([
        "",
        "## Trading & Cost Diagnostics",
        "",
        f"- Order adjustments (trades): **{sm['n_trades']}**",
        f"- Cumulative turnover: **{sm['total_turnover']:.2f}x**",
        f"- Total direct cost drag: **{sm['total_cost_drag_pct']:.2f}%** (gross-to-net gap: **{sm['cost_drag_return_gap_pct']:.2f} pp**)",
        f"- Active days: **{sm['active_days_pct']:.1f}%** | Avg gross exposure: **{sm['avg_exposure_pct']:.1f}%**",
        f"- Position-day win rate: **{pct(sm['position_day_win_rate'])}** | Profit factor: **{sm['profit_factor']:.2f}**",
        f"- Liquidity-capped orders: **{sm['liquidity_capped_orders']}**",
    ])
    if report["regimes"]:
        lines.extend([
            "",
            "## By Market Regime",
            "",
            "| Regime | Days | Avg Exposure | Net Return | Net Sharpe | Buy & Hold Return |",
            "|---|---:|---:|---:|---:|---:|",
        ])
        for r in report["regimes"]:
            lines.append(
                f"| {r['regime']} | {r['n_days']} | {r['exposure_pct']:.1f}% | "
                f"{pct(r['net_total_return'])} | {r['net_sharpe']:.2f} | {pct(r['bh_total_return'])} |"
            )
    lines.extend(["", "---", f"*{report['disclaimer']}*", ""])
    return "\n".join(lines)


def write_backtest_report(report: dict, out_dir: Path | str = "reports/month3") -> tuple[Path, Path]:
    """Save backtest JSON and Markdown reports with a UTC run id."""
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    run_id = report.get("run_id") or datetime.now(timezone.utc).strftime("bt_%Y%m%dT%H%M%SZ")
    report = dict(report, run_id=run_id, created_utc=datetime.now(timezone.utc).isoformat())
    json_path = out / f"{run_id}.json"
    md_path = out / f"{run_id}.md"
    json_path.write_text(json.dumps(report, indent=2, default=str), encoding="utf-8")
    md_path.write_text(format_backtest_markdown(report), encoding="utf-8")
    return json_path, md_path
