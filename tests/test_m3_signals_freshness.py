import datetime as dt

import numpy as np
import pandas as pd

from marketpulse.services.config import FreshnessConfig, SignalConfig
from marketpulse.services.freshness import (
    assess_symbol_freshness,
    compute_expiry,
    last_expected_trading_day,
    next_trading_day,
)
from marketpulse.services.signals import (
    compute_opportunity_score,
    compute_uncertainty,
    decide_signal,
    estimate_expected_return,
)


def test_last_expected_trading_day_uses_1800_ist_cutoff():
    # Wednesday 2026-12-09 at 17:59 IST -> previous trading day (2026-12-08)
    before = pd.Timestamp("2026-12-09 17:59", tz="Asia/Kolkata")
    assert last_expected_trading_day(before) == dt.date(2026, 12, 8)
    # Wednesday 2026-12-09 at 18:00 IST -> today (2026-12-09)
    after = pd.Timestamp("2026-12-09 18:00", tz="Asia/Kolkata")
    assert last_expected_trading_day(after) == dt.date(2026, 12, 9)


def test_last_expected_trading_day_skips_weekend_and_holiday():
    # 2026-01-15 (Thursday) is in nse_calendar.HOLIDAYS
    holiday_evening = pd.Timestamp("2026-01-15 19:00", tz="Asia/Kolkata")
    assert last_expected_trading_day(holiday_evening) == dt.date(2026, 1, 14)
    # Sunday -> Friday
    sunday = pd.Timestamp("2026-12-13 20:00", tz="Asia/Kolkata")
    assert last_expected_trading_day(sunday) == dt.date(2026, 12, 11)


def test_next_trading_day_and_expiry():
    # Day before 2026-01-15 holiday -> skips to Friday 2026-01-16
    assert next_trading_day(dt.date(2026, 1, 14), steps=1) == dt.date(2026, 1, 16)
    exp = compute_expiry(dt.date(2026, 1, 16), timeframe="1d")
    assert exp.hour == 15 and exp.minute == 30 and str(exp.tzinfo) == "Asia/Kolkata"


def test_assess_symbol_freshness_states():
    now = pd.Timestamp("2026-12-14 19:00", tz="Asia/Kolkata")
    cfg = FreshnessConfig(max_delayed_trading_days=2, min_history_rows=65)

    assert assess_symbol_freshness("A.NS", None, 0, now=now, cfg=cfg).data_status == "unavailable"
    assert assess_symbol_freshness("A.NS", dt.date(2026, 12, 14), 30, now=now, cfg=cfg).data_status == "incomplete"
    assert assess_symbol_freshness("A.NS", dt.date(2026, 12, 14), 200, now=now, cfg=cfg).data_status == "fresh"
    # Dec 11 (Fri) is 1 trading day behind Dec 14 (Mon)
    delayed = assess_symbol_freshness("A.NS", dt.date(2026, 12, 11), 200, now=now, cfg=cfg)
    assert delayed.data_status == "delayed" and delayed.stale_trading_days == 1
    # Dec 8 (Tue) is 4 trading days behind Dec 14 (Mon)
    stale = assess_symbol_freshness("A.NS", dt.date(2026, 12, 8), 200, now=now, cfg=cfg)
    assert stale.data_status == "stale" and stale.stale_trading_days == 4


def test_uncertainty_and_expected_return():
    u_flat = compute_uncertainty(np.array([1 / 3, 1 / 3, 1 / 3]))
    assert u_flat.entropy_normalized > 0.999 and u_flat.margin == 0.0 and u_flat.level == "high"

    u_strong = compute_uncertainty(np.array([0.1, 0.2, 0.7]))
    assert u_strong.level == "low" and abs(u_strong.margin - 0.5) < 1e-6

    assert estimate_expected_return(np.array([0.1, 0.2, 0.7]), vol_20=0.02, horizon_days=1, scale=0.8) > 0
    assert estimate_expected_return(np.array([0.1, 0.2, 0.7]), vol_20=None) is None


def test_signal_gates_in_priority_order():
    cfg = SignalConfig(abstain_threshold=0.45, min_margin=0.05)

    # Stale data always blocks even with 90% confidence
    sig, reason, _, _ = decide_signal(np.array([0.05, 0.05, 0.90]), "stale", cfg)
    assert sig == "No-signal" and reason == "data_stale"

    # Low liquidity blocks
    liq_cfg = SignalConfig(min_avg_daily_value_inr=1e8)
    sig, reason, _, _ = decide_signal(
        np.array([0.05, 0.05, 0.90]), "fresh", liq_cfg, avg_daily_value_inr=1e6
    )
    assert sig == "No-signal" and reason == "low_liquidity"

    # Model edge gate blocks NO EDGE models when enabled
    edge_cfg = SignalConfig(require_edge_verdict=True)
    sig, reason, _, _ = decide_signal(
        np.array([0.05, 0.05, 0.90]), "fresh", edge_cfg, model_verdict="NO EDGE"
    )
    assert sig == "No-signal" and reason == "model_no_edge_gate"

    # Low confidence abstains
    sig, reason, _, _ = decide_signal(np.array([0.30, 0.35, 0.35]), "fresh", cfg)
    assert sig == "No-signal" and reason == "low_confidence"

    # High confidence but tiny margin abstains
    sig, reason, _, _ = decide_signal(np.array([0.06, 0.46, 0.48]), "fresh", cfg)
    assert sig == "No-signal" and reason == "ambiguous_signal"

    # Clean bullish signal passes
    sig, reason, pred_cls, _ = decide_signal(np.array([0.15, 0.25, 0.60]), "fresh", cfg)
    assert sig == "Bullish" and reason == "signal_accepted" and pred_cls == "up"


def test_opportunity_score_caps():
    s_stale, _ = compute_opportunity_score(np.array([0.05, 0.05, 0.90]), "stale", "No-signal")
    assert s_stale <= 15.0

    s_abstain, _ = compute_opportunity_score(np.array([0.25, 0.35, 0.40]), "fresh", "No-signal")
    assert s_abstain <= 49.9

    s_strong, brk = compute_opportunity_score(np.array([0.05, 0.15, 0.80]), "fresh", "Bullish")
    assert s_strong > 75.0 and brk.data_quality == 15.0
