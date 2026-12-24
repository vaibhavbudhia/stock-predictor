"""Outcome resolver: scores logged predictions once their target session closes.

Reuses Month 2's exact label threshold logic (`marketpulse.ml.labels.label_threshold`)
so live tracking matches offline evaluation apples-to-apples.
"""
from __future__ import annotations

import datetime as dt
import math

import pandas as pd

from marketpulse.ml.config import CLASS_NAMES, LabelConfig
from marketpulse.ml.inference import SIGNAL_NAMES
from marketpulse.ml.labels import label_threshold
from marketpulse.services.contracts import PredictedClass, PredictionContract, PredictionOutcome
from marketpulse.services.freshness import ensure_ist
from marketpulse.services.store import PredictionStore

_EPS = 1e-12


def _classify_return(realized_ret: float, threshold: float) -> PredictedClass:
    if realized_ret > threshold:
        return "up"
    if realized_ret < -threshold:
        return "down"
    return "sideways"


def _row_log_loss(pred: PredictionContract, actual_class: PredictedClass) -> float:
    probs = pred.direction_probabilities
    p_true = getattr(probs, actual_class)
    return float(-math.log(max(p_true, _EPS)))


def resolve_predictions(
    store: PredictionStore,
    prices: pd.DataFrame,
    *,
    label_cfg: LabelConfig | None = None,
    now: dt.datetime | pd.Timestamp | None = None,
) -> dict:
    """Resolve every unresolved prediction whose as_of_date and target_date exist in `prices`.

    Original predictions are NEVER touched; outcomes are appended to `prediction_outcomes`.
    """
    label_cfg = label_cfg or LabelConfig()
    resolved_at = ensure_ist(now)
    unresolved = store.list_unresolved()
    if not unresolved:
        return {"checked": 0, "resolved": 0, "skipped_pending": 0}

    # Precompute close & historical threshold lookups per symbol
    price_map: dict[str, dict[dt.date, tuple[float, float | None]]] = {}
    for sym, g in prices.sort_values(["symbol", "date"]).groupby("symbol", sort=True):
        dates = pd.to_datetime(g["date"]).dt.date.tolist()
        closes = g["close"].astype(float).reset_index(drop=True)
        thrs = label_threshold(closes, label_cfg).tolist()
        sym_lookup: dict[dt.date, tuple[float, float | None]] = {}
        for d, c, t in zip(dates, closes.tolist(), thrs):
            sym_lookup[d] = (c, None if pd.isna(t) else float(t))
        price_map[str(sym)] = sym_lookup

    outcomes: list[PredictionOutcome] = []
    skipped = 0
    for pred in unresolved:
        sym_data = price_map.get(pred.instrument_id)
        if not sym_data:
            skipped += 1
            continue
        base_entry = sym_data.get(pred.as_of_date)
        target_entry = sym_data.get(pred.target_date)
        if base_entry is None or target_entry is None:
            skipped += 1
            continue
        base_close, thr = base_entry
        actual_close, _ = target_entry
        if base_close <= 0.0:
            skipped += 1
            continue
        threshold_used = thr if thr is not None else label_cfg.min_threshold
        realized_ret = actual_close / base_close - 1.0
        actual_class = _classify_return(realized_ret, threshold_used)
        is_class_correct = pred.predicted_class == actual_class

        if pred.signal == "No-signal":
            is_signal_hit = None
        else:
            is_signal_hit = SIGNAL_NAMES[actual_class] == pred.signal

        outcomes.append(
            PredictionOutcome(
                prediction_id=pred.prediction_id,
                instrument_id=pred.instrument_id,
                target_date=pred.target_date,
                base_close=round(base_close, 6),
                actual_close=round(actual_close, 6),
                realized_return=round(realized_ret, 6),
                threshold_used=round(threshold_used, 6),
                actual_class=actual_class,
                is_class_correct=is_class_correct,
                is_signal_hit=is_signal_hit,
                log_loss=round(_row_log_loss(pred, actual_class), 6),
                resolved_at=resolved_at,
            )
        )

    inserted = store.append_outcomes(outcomes)
    return {
        "checked": len(unresolved),
        "resolved": inserted,
        "skipped_pending": skipped,
    }
