import datetime as dt

import pandas as pd
import pytest

from marketpulse.ml.config import LabelConfig
from marketpulse.services.contracts import (
    DirectionProbabilities,
    PredictionContract,
    UncertaintyInfo,
)
from marketpulse.services.performance import compute_performance_report
from marketpulse.services.resolver import resolve_predictions
from marketpulse.services.store import InMemoryPredictionStore


def _make_pred(
    pid: str,
    symbol: str,
    as_of: dt.date,
    target: dt.date,
    probs=(0.1, 0.2, 0.7),
    signal="Bullish",
    pred_cls="up",
    model_version="xgboost:v1",
) -> PredictionContract:
    return PredictionContract(
        prediction_id=pid,
        instrument_id=symbol,
        timeframe="1d",
        prediction_timestamp=dt.datetime(as_of.year, as_of.month, as_of.day, 18, 30, tzinfo=dt.timezone.utc),
        as_of_date=as_of,
        target_date=target,
        target_horizon="next_1_trading_day",
        horizon_days=1,
        direction_probabilities=DirectionProbabilities(down=probs[0], sideways=probs[1], up=probs[2]),
        predicted_class=pred_cls,
        expected_return=0.004,
        uncertainty=UncertaintyInfo(
            entropy_normalized=0.7, margin=0.5, top_probability=max(probs), level="low"
        ),
        signal=signal,
        signal_reason="signal_accepted" if signal != "No-signal" else "low_confidence",
        opportunity_score=72.0 if signal != "No-signal" else 28.0,
        model_name="xgboost",
        model_version=model_version,
        model_verdict="NO EDGE",
        feature_version="f1",
        label_version="l1",
        data_status="fresh",
        data_status_reason="up to date",
        expiry=dt.datetime(target.year, target.month, target.day, 10, 0, tzinfo=dt.timezone.utc),
    )


def _make_prices() -> pd.DataFrame:
    return pd.DataFrame({
        "symbol": ["RELIANCE.NS"] * 3,
        "date": pd.to_datetime(["2026-12-10", "2026-12-11", "2026-12-14"]),
        "open": [100.0, 102.0, 101.5],
        "high": [101.0, 103.0, 102.0],
        "low": [99.0, 100.0, 98.0],
        "close": [100.0, 102.0, 99.0],   # +2.0% on Dec 11 (up), -2.94% on Dec 14 (down)
        "volume": [1_000_000] * 3,
    })


def test_store_is_idempotent_and_immutable():
    store = InMemoryPredictionStore()
    p = _make_pred("p1", "RELIANCE.NS", dt.date(2026, 12, 10), dt.date(2026, 12, 11))
    assert store.append_predictions([p]) == 1
    assert store.append_predictions([p]) == 0  # idempotent duplicate skip

    # External mutation must not alter stored record
    p.signal = "Bearish"
    fetched = store.list_predictions()[0].prediction
    assert fetched.signal == "Bullish"


def test_resolve_and_performance_scorecard():
    store = InMemoryPredictionStore()
    # p1: Bullish on Dec 10 -> Dec 11 (+2% actual => HIT)
    p1 = _make_pred("p1", "RELIANCE.NS", dt.date(2026, 12, 10), dt.date(2026, 12, 11))
    # p2: No-signal on Dec 11 -> Dec 14 (-2.94% actual => is_signal_hit is None)
    p2 = _make_pred(
        "p2", "RELIANCE.NS", dt.date(2026, 12, 11), dt.date(2026, 12, 14),
        probs=(0.35, 0.35, 0.30), signal="No-signal", pred_cls="down",
    )
    # p3: Future target date not yet in prices => remains pending
    p3 = _make_pred("p3", "RELIANCE.NS", dt.date(2026, 12, 14), dt.date(2026, 12, 15))
    store.append_predictions([p1, p2, p3])

    cfg = LabelConfig(mode="fixed", fixed_threshold=0.005)
    res1 = resolve_predictions(store, _make_prices(), label_cfg=cfg)
    assert res1 == {"checked": 3, "resolved": 2, "skipped_pending": 1}

    # Second run resolves nothing new
    res2 = resolve_predictions(store, _make_prices(), label_cfg=cfg)
    assert res2 == {"checked": 1, "resolved": 0, "skipped_pending": 1}

    perf = compute_performance_report(store)
    assert perf["total_logged"] == 3
    assert perf["total_resolved"] == 2
    assert perf["total_pending"] == 1
    assert perf["coverage"] == 0.5
    assert perf["signal_hit_rate"] == 1.0
    assert "RELIANCE.NS" in perf["by_symbol"]
    assert "xgboost:v1" in perf["by_model_version"]
    assert perf["majority_baseline_accuracy"] == pytest.approx(0.5)
