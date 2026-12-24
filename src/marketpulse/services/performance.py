"""Live performance tracker built from the immutable prediction log & outcomes.

Reuses Month 2's `classification_metrics` so live metrics match offline evaluation.
Always reports a naive majority-class baseline alongside model accuracy and coverage.
"""
from __future__ import annotations

from collections import Counter

import numpy as np

from marketpulse.ml.config import CLASS_NAMES
from marketpulse.ml.evaluate import classification_metrics
from marketpulse.services.contracts import PredictionLogEntry
from marketpulse.services.store import PredictionStore

_CLASS_TO_IDX = {name: i for i, name in enumerate(CLASS_NAMES)}


def compute_performance_report(
    store: PredictionStore,
    *,
    symbol: str | None = None,
    model_version: str | None = None,
    timeframe: str | None = None,
) -> dict:
    """Compute scorecard over resolved predictions (plus total logged/pending counts)."""
    all_entries = store.list_predictions(
        symbol=symbol, model_version=model_version, timeframe=timeframe, limit=100_000
    )
    resolved: list[PredictionLogEntry] = [e for e in all_entries if e.outcome is not None]

    if not resolved:
        return {
            "total_logged": len(all_entries),
            "total_resolved": 0,
            "total_pending": len(all_entries),
            "coverage": 0.0,
            "metrics": None,
            "majority_baseline_accuracy": None,
            "signal_hit_rate": None,
            "by_signal": {},
            "by_symbol": {},
            "by_model_version": {},
        }

    y = np.array([_CLASS_TO_IDX[e.outcome.actual_class] for e in resolved], dtype=int)
    proba = np.array(
        [
            [
                e.prediction.direction_probabilities.down,
                e.prediction.direction_probabilities.sideways,
                e.prediction.direction_probabilities.up,
            ]
            for e in resolved
        ],
        dtype=float,
    )

    counts = Counter(y.tolist())
    majority_acc = max(counts.values()) / len(y)

    actionable = [e for e in resolved if e.outcome.is_signal_hit is not None]
    coverage = len(actionable) / len(resolved)
    signal_hit_rate = (
        sum(1 for e in actionable if e.outcome.is_signal_hit) / len(actionable)
        if actionable else None
    )

    # Breakdown by signal
    by_signal: dict[str, dict] = {}
    for sig in ("Bullish", "Bearish", "Neutral", "No-signal"):
        grp = [e for e in resolved if e.prediction.signal == sig]
        if not grp:
            continue
        rets = [e.outcome.realized_return for e in grp]
        hits = [e.outcome.is_signal_hit for e in grp if e.outcome.is_signal_hit is not None]
        by_signal[sig] = {
            "n": len(grp),
            "hit_rate": round(sum(1 for h in hits if h) / len(hits), 4) if hits else None,
            "mean_realized_return": round(float(np.mean(rets)), 6),
        }

    # Breakdown by symbol
    by_symbol: dict[str, dict] = {}
    for sym in sorted({e.prediction.instrument_id for e in resolved}):
        grp = [e for e in resolved if e.prediction.instrument_id == sym]
        hits = [e.outcome.is_signal_hit for e in grp if e.outcome.is_signal_hit is not None]
        by_symbol[sym] = {
            "n": len(grp),
            "class_accuracy": round(sum(1 for e in grp if e.outcome.is_class_correct) / len(grp), 4),
            "actionable_n": len(hits),
            "signal_hit_rate": round(sum(1 for h in hits if h) / len(hits), 4) if hits else None,
        }

    # Breakdown by model version
    by_model_version: dict[str, dict] = {}
    for mv in sorted({e.prediction.model_version for e in resolved}):
        grp = [e for e in resolved if e.prediction.model_version == mv]
        hits = [e.outcome.is_signal_hit for e in grp if e.outcome.is_signal_hit is not None]
        by_model_version[mv] = {
            "n": len(grp),
            "class_accuracy": round(sum(1 for e in grp if e.outcome.is_class_correct) / len(grp), 4),
            "mean_log_loss": round(float(np.mean([e.outcome.log_loss for e in grp])), 4),
            "actionable_n": len(hits),
            "signal_hit_rate": round(sum(1 for h in hits if h) / len(hits), 4) if hits else None,
        }

    return {
        "total_logged": len(all_entries),
        "total_resolved": len(resolved),
        "total_pending": len(all_entries) - len(resolved),
        "coverage": round(coverage, 4),
        "metrics": classification_metrics(y, proba),
        "majority_baseline_accuracy": round(float(majority_acc), 4),
        "signal_hit_rate": round(float(signal_hit_rate), 4) if signal_hit_rate is not None else None,
        "by_signal": by_signal,
        "by_symbol": by_symbol,
        "by_model_version": by_model_version,
    }
