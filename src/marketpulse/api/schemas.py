"""HTTP request and response schemas (OpenAPI contracts) for Month 3."""
from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field

from marketpulse.services.contracts import (
    ModelBundleSummary,
    PredictionContract,
    PredictionLogEntry,
    SymbolDataStatus,
)


class HealthResponse(BaseModel):
    status: str
    service: str = "marketpulse-api"
    month: str = "Month 3 - Prediction Services"
    database_status: str
    models_available: int
    timestamp_ist: datetime
    disclaimer: str


class ModelsResponse(BaseModel):
    models: list[ModelBundleSummary]
    disclaimer: str


class DataStatusResponse(BaseModel):
    items: list[SymbolDataStatus]
    fresh_count: int
    non_fresh_count: int
    disclaimer: str


class ScannerResponse(BaseModel):
    timeframe: str
    model_version: str
    count: int
    actionable_count: int
    abstained_count: int
    logged: bool
    items: list[PredictionContract]
    disclaimer: str


class PredictionResponse(BaseModel):
    prediction: PredictionContract
    logged: bool
    disclaimer: str


class GeneratePredictionsRequest(BaseModel):
    symbols: list[str] | None = Field(default=None, description="Null = full loaded universe.")
    model: str | None = Field(default=None, description="Model name (e.g. xgboost, random_forest).")
    version: str | None = Field(default=None, description="Specific saved version id, or latest.")
    timeframe: str = Field(default="1d")
    abstain_threshold: float = Field(default=0.45, ge=0.0, le=1.0)
    min_margin: float = Field(default=0.05, ge=0.0, le=1.0)
    allow_delayed: bool = Field(default=False)


class GeneratePredictionsResponse(BaseModel):
    count: int
    inserted_into_log: int
    items: list[PredictionContract]
    disclaimer: str


class PredictionHistoryResponse(BaseModel):
    count: int
    limit: int
    offset: int
    items: list[PredictionLogEntry]
    disclaimer: str


class ResolveResponse(BaseModel):
    checked: int
    resolved: int
    skipped_pending: int
    disclaimer: str


class PerformanceResponse(BaseModel):
    total_logged: int
    total_resolved: int
    total_pending: int
    coverage: float
    metrics: dict[str, Any] | None
    majority_baseline_accuracy: float | None
    signal_hit_rate: float | None
    by_signal: dict[str, Any]
    by_symbol: dict[str, Any]
    by_model_version: dict[str, Any]
    disclaimer: str


class BacktestListResponse(BaseModel):
    count: int
    items: list[dict[str, Any]]
    disclaimer: str
