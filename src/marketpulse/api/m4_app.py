"""Month 4 FastAPI wrapper — extends Month 3's API WITHOUT editing Month 3 files.

Adds:
  1. CORS middleware so the React/Vite dashboard (`http://localhost:5173`) can call the API.
  2. `GET /api/v1/explanations/{symbol}` for Explainable AI feature attributions.

Run locally:
    $env:PYTHONPATH = "src"
    uvicorn marketpulse.api.m4_app:app --reload --port 8000
"""
from __future__ import annotations

import os

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware

from marketpulse.api.app import _translate_error, create_app as create_m3_app
from marketpulse.services.explain import explain_symbol
from marketpulse.services.predictor import MarketPulseService

DEFAULT_CORS_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
]


def _cors_origins() -> list[str]:
    env = os.environ.get("MARKETPULSE_CORS_ORIGINS", "").strip()
    if not env:
        return DEFAULT_CORS_ORIGINS
    return [o.strip() for o in env.split(",") if o.strip()]


def _get_service(request: Request) -> MarketPulseService:
    return request.app.state.service


def create_app(service: MarketPulseService | None = None) -> FastAPI:
    app = create_m3_app(service)
    app.title = "MarketPulse AI — Prediction & Explanation API (Month 4)"
    app.version = "0.4.0"

    app.add_middleware(
        CORSMiddleware,
        allow_origins=_cors_origins(),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/api/v1/explanations/{symbol}", tags=["explanations"])
    def get_explanation(
        symbol: str,
        timeframe: str = Query(default="1d"),
        model: str | None = Query(default=None),
        version: str | None = Query(default=None),
        target_class: str | None = Query(default=None, description="down | sideways | up"),
        top_k: int = Query(default=10, ge=1, le=22),
        svc: MarketPulseService = Depends(_get_service),
    ):
        try:
            return explain_symbol(
                svc,
                symbol,
                model_name=model,
                version=version,
                target_class=target_class,
                top_k=top_k,
                timeframe=timeframe,
            )
        except Exception as exc:
            raise _translate_error(exc)

    return app


app = create_app()
