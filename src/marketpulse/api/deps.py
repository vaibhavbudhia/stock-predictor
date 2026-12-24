"""Dependency wiring for the FastAPI application.

Uses `ServiceSettings.from_env()` so deployment environments supply
`MARKETPULSE_DSN` instead of relying on hardcoded credentials.
"""
from __future__ import annotations

from marketpulse.services.config import ServiceSettings
from marketpulse.services.predictor import MarketPulseService
from marketpulse.services.store import PostgresPredictionStore


def build_default_service(settings: ServiceSettings | None = None) -> MarketPulseService:
    settings = settings or ServiceSettings.from_env()
    return MarketPulseService(
        models_dir=settings.models_dir,
        reports_dir=settings.reports_dir,
        store=PostgresPredictionStore(settings.dsn),
        dsn=settings.dsn,
        default_model=settings.default_model,
    )
