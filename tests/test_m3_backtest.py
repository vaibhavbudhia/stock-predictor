import numpy as np
import pandas as pd

from marketpulse.services.backtest import (
    compute_return_metrics,
    run_backtest,
    write_backtest_report,
)
from marketpulse.services.config import COST_PRESETS, BacktestConfig


def _make_oos(n_days: int = 30, n_syms: int = 4, up_ret: float = 0.01) -> pd.DataFrame:
    dates = pd.bdate_range("2026-01-01", periods=n_days)
    rows = []
    for d in dates:
        for i in range(n_syms):
            is_bull = i == 0
            rows.append({
                "symbol": f"S{i}.NS",
                "date": d,
                "fwd_ret": up_ret if is_bull else 0.0,
                "mkt_vol_20": 0.01 + (d.day_of_year % 3) * 0.005,
                "cal_down": 0.1 if is_bull else 0.3,
                "cal_sideways": 0.2 if is_bull else 0.5,
                "cal_up": 0.7 if is_bull else 0.2,
            })
    return pd.DataFrame(rows)


def test_indian_cost_presets_ordering():
    delivery = COST_PRESETS["india_delivery"]
    intraday = COST_PRESETS["india_intraday"]
    zero = COST_PRESETS["zero"]
    assert zero.round_trip_bps() == 0.0
    assert 10.0 < intraday.round_trip_bps() < delivery.round_trip_bps() < 40.0


def test_zero_cost_gross_equals_net_and_costs_reduce_net():
    oos = _make_oos()
    cfg = BacktestConfig(max_positions=2, abstain_threshold=0.5, min_margin=0.1)

    r_zero = run_backtest(oos, model_name="test", cost_model=COST_PRESETS["zero"], cfg=cfg)
    assert r_zero["strategies"]["net"]["total_return"] == r_zero["strategies"]["gross"]["total_return"]
    assert r_zero["strategies"]["no_trade_cash"]["total_return"] == 0.0
    assert r_zero["strategies"]["net"]["total_return"] > 0.0

    r_del = run_backtest(oos, model_name="test", cost_model=COST_PRESETS["india_delivery"], cfg=cfg)
    assert r_del["strategies"]["net"]["total_return"] < r_del["strategies"]["gross"]["total_return"]
    assert r_del["summary"]["total_cost_drag_pct"] > 0.0
    assert len(r_del["regimes"]) == 3


def test_liquidity_cap_limits_position_weight():
    oos = _make_oos(n_days=10, n_syms=2, up_ret=0.01)
    # Very tiny ADV forces liquidity cap to kick in
    prices = pd.DataFrame({
        "symbol": np.repeat(["S0.NS", "S1.NS"], 10),
        "date": list(pd.bdate_range("2026-01-01", periods=10)) * 2,
        "close": [100.0] * 20,
        "volume": [100.0] * 20,  # ADV = Rs 10,000 -> 1% cap = Rs 100 << Rs 50,000 slot
    })
    cfg = BacktestConfig(initial_capital=100_000.0, max_positions=2, max_adv_participation=0.01)
    rep = run_backtest(oos, model_name="test", cost_model=COST_PRESETS["zero"], cfg=cfg, prices=prices)
    assert rep["summary"]["liquidity_capped_orders"] > 0
    assert rep["summary"]["avg_exposure_pct"] < 1.0


def test_short_selling_toggle():
    dates = pd.bdate_range("2026-01-01", periods=10)
    oos = pd.DataFrame({
        "symbol": ["S0.NS"] * 10,
        "date": dates,
        "fwd_ret": [-0.01] * 10,
        "cal_down": [0.75] * 10,
        "cal_sideways": [0.15] * 10,
        "cal_up": [0.10] * 10,
    })
    r_long_only = run_backtest(
        oos, cost_model=COST_PRESETS["zero"], cfg=BacktestConfig(allow_short=False)
    )
    assert r_long_only["strategies"]["net"]["total_return"] == 0.0

    r_short = run_backtest(
        oos, cost_model=COST_PRESETS["zero"], cfg=BacktestConfig(allow_short=True, max_positions=1)
    )
    assert r_short["strategies"]["net"]["total_return"] > 0.0


def test_return_metrics_and_report_writer(tmp_path):
    m = compute_return_metrics(np.array([0.01, -0.02, 0.015, 0.005]), initial_capital=100_000.0)
    assert m["max_drawdown"] < 0 and m["max_drawdown_days"] >= 1
    rep = run_backtest(_make_oos(n_days=10), model_name="xgb_test", cost_model=COST_PRESETS["india_delivery"])
    jp, mp = write_backtest_report(rep, tmp_path)
    assert jp.exists() and mp.exists()
    assert "Strategy Comparison" in mp.read_text(encoding="utf-8")
