"""Signal rules, uncertainty metrics, abstention gates, and Opportunity Score.

Blueprint principles enforced here:
- Probabilities are NOT trade orders; weak or ambiguous outputs become 'No-signal'.
- Stale, incomplete, or unavailable data blocks actionable signals.
- Opportunity Score (0-100) is a transparent prioritisation heuristic, NOT a
  probability of profit.
"""
from __future__ import annotations

import math
from typing import Tuple

import numpy as np

from marketpulse.ml.config import CLASS_NAMES
from marketpulse.ml.inference import SIGNAL_NAMES
from marketpulse.services.config import SignalConfig
from marketpulse.services.contracts import (
    DataStatus,
    OpportunityBreakdown,
    PredictedClass,
    SignalValue,
    UncertaintyInfo,
)

_EPS = 1e-12
_LOG3 = math.log(3.0)


def normalize_proba(proba: np.ndarray) -> np.ndarray:
    """Ensure a 3-class probability vector is finite, non-negative, and sums to 1."""
    p = np.asarray(proba, dtype=float).reshape(3)
    p = np.where(np.isfinite(p) & (p > 0.0), p, 0.0)
    total = p.sum()
    if total <= 0.0:
        return np.array([1.0 / 3.0, 1.0 / 3.0, 1.0 / 3.0], dtype=float)
    return p / total


def compute_uncertainty(proba: np.ndarray) -> UncertaintyInfo:
    """Compute normalized Shannon entropy, top-1 vs top-2 margin, and qualitative level."""
    p = normalize_proba(proba)
    p_safe = np.clip(p, _EPS, 1.0)
    entropy = float(-np.sum(p * np.log(p_safe)) / _LOG3)
    entropy = max(0.0, min(1.0, entropy))
    sorted_p = np.sort(p)
    top_prob = float(sorted_p[-1])
    margin = float(sorted_p[-1] - sorted_p[-2])

    if top_prob >= 0.55 and margin >= 0.15:
        level = "low"
    elif top_prob >= 0.45 and margin >= 0.05:
        level = "medium"
    else:
        level = "high"

    return UncertaintyInfo(
        entropy_normalized=round(entropy, 6),
        margin=round(margin, 6),
        top_probability=round(top_prob, 6),
        level=level,
    )


def estimate_expected_return(
    proba: np.ndarray,
    vol_20: float | None,
    horizon_days: int = 1,
    scale: float = 0.8,
) -> float | None:
    """Directional volatility-scaled return heuristic (clearly labelled as an estimate).

    Returns None when recent volatility is unavailable or non-finite.
    """
    if vol_20 is None or not math.isfinite(vol_20) or vol_20 <= 0.0:
        return None
    p = normalize_proba(proba)
    directional_tilt = float(p[2] - p[0])  # p_up - p_down
    est = directional_tilt * scale * float(vol_20) * math.sqrt(max(horizon_days, 1))
    return round(est, 6)


def decide_signal(
    proba: np.ndarray,
    data_status: DataStatus,
    cfg: SignalConfig | None = None,
    *,
    avg_daily_value_inr: float | None = None,
    model_verdict: str = "",
) -> Tuple[SignalValue, str, PredictedClass, UncertaintyInfo]:
    """Apply all blueprint safety gates in strict order.

    Returns (signal, reason, predicted_class, uncertainty).
    """
    cfg = cfg or SignalConfig()
    p = normalize_proba(proba)
    best_idx = int(np.argmax(p))
    predicted_class: PredictedClass = CLASS_NAMES[best_idx]  # type: ignore[assignment]
    uncertainty = compute_uncertainty(p)

    # Gate 1: Data freshness & completeness (mandatory blueprint §9.1)
    if data_status != "fresh":
        if not (cfg.allow_delayed and data_status == "delayed"):
            return "No-signal", f"data_{data_status}", predicted_class, uncertainty

    # Gate 2: Optional liquidity gate
    if cfg.min_avg_daily_value_inr > 0.0:
        if avg_daily_value_inr is None or avg_daily_value_inr < cfg.min_avg_daily_value_inr:
            return "No-signal", "low_liquidity", predicted_class, uncertainty

    # Gate 3: Optional model-edge gate (strict mode)
    if cfg.require_edge_verdict and not model_verdict.startswith("EDGE"):
        return "No-signal", "model_no_edge_gate", predicted_class, uncertainty

    # Gate 4: Minimum confidence abstention threshold
    if uncertainty.top_probability < cfg.abstain_threshold:
        return "No-signal", "low_confidence", predicted_class, uncertainty

    # Gate 5: Ambiguity margin between top-1 and top-2 classes
    if uncertainty.margin < cfg.min_margin:
        return "No-signal", "ambiguous_signal", predicted_class, uncertainty

    signal: SignalValue = SIGNAL_NAMES[predicted_class]  # type: ignore[assignment]
    return signal, "signal_accepted", predicted_class, uncertainty


def compute_opportunity_score(
    proba: np.ndarray,
    data_status: DataStatus,
    signal: SignalValue,
) -> Tuple[float, OpportunityBreakdown]:
    """Transparent 0-100 prioritisation score (NOT a probability of profit).

    Weights:
      - Confidence above random (0-40)
      - Top-1 minus top-2 margin (0-25)
      - Directional conviction |p_up - p_down| (0-20)
      - Data quality bonus (0-15)
    """
    p = normalize_proba(proba)
    sorted_p = np.sort(p)
    top_prob = float(sorted_p[-1])
    margin = float(sorted_p[-1] - sorted_p[-2])

    confidence_pts = max(0.0, min(1.0, (top_prob - 1.0 / 3.0) / (2.0 / 3.0))) * 40.0
    margin_pts = max(0.0, min(1.0, margin / 0.50)) * 25.0
    directional_pts = max(0.0, min(1.0, abs(float(p[2] - p[0])) / 0.50)) * 20.0
    if data_status == "fresh":
        data_pts = 15.0
    elif data_status == "delayed":
        data_pts = 5.0
    else:
        data_pts = 0.0

    total = confidence_pts + margin_pts + directional_pts + data_pts
    # Unusable data caps score so broken symbols never float to the top of the scanner
    if data_status in ("unavailable", "incomplete", "stale"):
        total = min(total, 15.0)
    elif signal == "No-signal":
        total = min(total, 49.9)

    breakdown = OpportunityBreakdown(
        confidence=round(confidence_pts, 2),
        margin=round(margin_pts, 2),
        directional=round(directional_pts, 2),
        data_quality=round(data_pts, 2),
    )
    return round(total, 1), breakdown
