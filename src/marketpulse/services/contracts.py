"""Data contracts for Month 3 matching Blueprint §5.4 (Prediction Output Contract).

Every prediction returned by the service/API or stored in the immutable log uses
these canonical field names so Month 4's React frontend can consume them unchanged.
"""
from __future__ import annotations

from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

DataStatus = Literal["fresh", "delayed", "incomplete", "stale", "unavailable"]
SignalValue = Literal["Bullish", "Bearish", "Neutral", "No-signal"]
PredictedClass = Literal["down", "sideways", "up"]


class DirectionProbabilities(BaseModel):
    down: float = Field(ge=0.0, le=1.0)
    sideways: float = Field(ge=0.0, le=1.0)
    up: float = Field(ge=0.0, le=1.0)


class UncertaintyInfo(BaseModel):
    entropy_normalized: float = Field(
        ge=0.0, le=1.0,
        description="Shannon entropy / log(3): 0 = certain, 1 = completely uniform (max uncertainty).",
    )
    margin: float = Field(
        ge=0.0, le=1.0,
        description="Gap between the top-1 and top-2 class probabilities.",
    )
    top_probability: float = Field(ge=0.0, le=1.0)
    level: Literal["low", "medium", "high"]


class OpportunityBreakdown(BaseModel):
    confidence: float
    margin: float
    directional: float
    data_quality: float


class PredictionContract(BaseModel):
    """Canonical Blueprint §5.4 prediction record."""
    prediction_id: str
    instrument_id: str
    timeframe: str
    prediction_timestamp: datetime
    as_of_date: date
    target_date: date
    target_horizon: str
    horizon_days: int
    direction_probabilities: DirectionProbabilities
    predicted_class: PredictedClass
    expected_return: float | None = Field(
        default=None,
        description="Heuristic volatility-scaled directional return estimate (fraction, e.g. 0.005 = 0.5%).",
    )
    uncertainty: UncertaintyInfo
    signal: SignalValue
    signal_reason: str
    opportunity_score: float = Field(
        ge=0.0, le=100.0,
        description="Transparent prioritisation score (0-100). NOT a probability of profit.",
    )
    opportunity_breakdown: OpportunityBreakdown | None = None
    model_name: str
    model_version: str
    model_verdict: str
    feature_version: str
    label_version: str
    dataset_fingerprint: str | None = None
    data_status: DataStatus
    data_status_reason: str
    expiry: datetime
    research_only: bool = True
    key_features: dict[str, float] = Field(default_factory=dict)


class PredictionOutcome(BaseModel):
    """Append-only resolution record created after the target trading session closes."""
    prediction_id: str
    instrument_id: str
    target_date: date
    base_close: float
    actual_close: float
    realized_return: float
    threshold_used: float
    actual_class: PredictedClass
    is_class_correct: bool
    is_signal_hit: bool | None = Field(
        default=None,
        description="True/False for actionable Bullish/Bearish/Neutral calls; None for No-signal.",
    )
    log_loss: float
    resolved_at: datetime


class PredictionLogEntry(BaseModel):
    """A prediction joined with its resolved outcome (if already settled)."""
    prediction: PredictionContract
    outcome: PredictionOutcome | None = None


class SymbolDataStatus(BaseModel):
    symbol: str
    data_status: DataStatus
    reason: str
    expected_date: date
    latest_date: date | None = None
    stale_trading_days: int | None = None
    row_count: int = 0
    quarantined_count: int = 0


class ModelBundleSummary(BaseModel):
    model_name: str
    version: str
    model_version: str
    status: str
    verdict: str
    feature_version: str | None = None
    label_version: str | None = None
    dataset_fingerprint: str | None = None
    calibration: str | None = None
    created_utc: str | None = None
    holdout_test_metrics_calibrated: dict[str, Any] = Field(default_factory=dict)
    label_config: dict[str, Any] = Field(default_factory=dict)
