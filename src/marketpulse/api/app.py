"""FastAPI application for MarketPulse AI — Month 3 Prediction Services.

Run locally:
    $env:PYTHONPATH = "src"
    uvicorn marketpulse.api.app:app --reload --port 8000

Interactive OpenAPI docs: http://127.0.0.1:8000/docs
"""
from __future__ import annotations

from fastapi import Depends, FastAPI, HTTPException, Query, Request

from marketpulse.api.deps import build_default_service
from marketpulse.api.schemas import (
    BacktestListResponse,
    DataStatusResponse,
    GeneratePredictionsRequest,
    GeneratePredictionsResponse,
    HealthResponse,
    ModelsResponse,
    PerformanceResponse,
    PredictionHistoryResponse,
    PredictionResponse,
    ResolveResponse,
    ScannerResponse,
)
from marketpulse.services.config import DISCLAIMER, SignalConfig
from marketpulse.services.freshness import ensure_ist
from marketpulse.services.predictor import MarketPulseService


def _get_service(request: Request) -> MarketPulseService:
    return request.app.state.service


def _translate_error(exc: Exception) -> HTTPException:
    if isinstance(exc, FileNotFoundError):
        return HTTPException(status_code=404, detail=str(exc))
    if isinstance(exc, ValueError):
        return HTTPException(status_code=400, detail=str(exc))
    # Database unavailable / operational errors degrade explicitly with HTTP 503
    mod = type(exc).__module__
    if "psycopg" in mod or isinstance(exc, (ConnectionError, RuntimeError)):
        return HTTPException(
            status_code=503,
            detail=f"Market data store unavailable: {exc}. Start Docker container 'marketpulse-db' and verify MARKETPULSE_DSN.",
        )
    return HTTPException(status_code=500, detail=str(exc))


def create_app(service: MarketPulseService | None = None) -> FastAPI:
    app = FastAPI(
        title="MarketPulse AI — Prediction Services API",
        version="0.3.0",
        description=(
            "Month 3 modular inference, abstention, immutable prediction logging, "
            "outcome resolution, live performance tracking, and cost-aware backtest API. "
            "Research & decision-support only — not investment advice."
        ),
    )
    app.state.service = service or build_default_service()

    @app.get("/health", response_model=HealthResponse, tags=["system"])
    def health(svc: MarketPulseService = Depends(_get_service)):
        db_status = "ok"
        try:
            statuses = svc.get_data_status()
            if not statuses:
                db_status = "empty"
        except Exception:
            db_status = "unavailable"
        return HealthResponse(
            status="ok" if db_status in ("ok", "empty") else "degraded",
            database_status=db_status,
            models_available=len(svc.list_models()),
            timestamp_ist=ensure_ist(),
            disclaimer=DISCLAIMER,
        )

    @app.get("/api/v1/models", response_model=ModelsResponse, tags=["models"])
    def list_models(svc: MarketPulseService = Depends(_get_service)):
        return ModelsResponse(models=svc.list_models(), disclaimer=DISCLAIMER)

    @app.get("/api/v1/data-status", response_model=DataStatusResponse, tags=["data"])
    def data_status(svc: MarketPulseService = Depends(_get_service)):
        try:
            items = svc.get_data_status()
        except Exception as exc:
            raise _translate_error(exc)
        fresh = sum(1 for i in items if i.data_status == "fresh")
        return DataStatusResponse(
            items=items,
            fresh_count=fresh,
            non_fresh_count=len(items) - fresh,
            disclaimer=DISCLAIMER,
        )

    @app.get("/api/v1/scanner", response_model=ScannerResponse, tags=["predictions"])
    def scanner(
        model: str | None = Query(default=None),
        version: str | None = Query(default=None),
        timeframe: str = Query(default="1d"),
        abstain_threshold: float = Query(default=0.45, ge=0.0, le=1.0),
        min_margin: float = Query(default=0.05, ge=0.0, le=1.0),
        allow_delayed: bool = Query(default=False),
        signal_filter: str | None = Query(default=None, description="Bullish | Bearish | Neutral | No-signal"),
        log: bool = Query(default=False, description="If true, append results to immutable prediction log."),
        svc: MarketPulseService = Depends(_get_service),
    ):
        sig_cfg = SignalConfig(
            abstain_threshold=abstain_threshold,
            min_margin=min_margin,
            allow_delayed=allow_delayed,
        )
        try:
            items = svc.predict(
                model_name=model,
                version=version,
                timeframe=timeframe,
                signal_cfg=sig_cfg,
                log=log,
            )
        except Exception as exc:
            raise _translate_error(exc)
        if signal_filter:
            items = [i for i in items if i.signal.lower() == signal_filter.lower()]
        abstained = sum(1 for i in items if i.signal == "No-signal")
        mv = items[0].model_version if items else f"{model or svc.default_model}:{version or 'latest'}"
        return ScannerResponse(
            timeframe=timeframe,
            model_version=mv,
            count=len(items),
            actionable_count=len(items) - abstained,
            abstained_count=abstained,
            logged=log,
            items=items,
            disclaimer=DISCLAIMER,
        )

    @app.post(
        "/api/v1/predictions/generate",
        response_model=GeneratePredictionsResponse,
        tags=["predictions"],
    )
    def generate_predictions(
        body: GeneratePredictionsRequest,
        svc: MarketPulseService = Depends(_get_service),
    ):
        sig_cfg = SignalConfig(
            abstain_threshold=body.abstain_threshold,
            min_margin=body.min_margin,
            allow_delayed=body.allow_delayed,
        )
        try:
            items = svc.predict(
                symbols=body.symbols,
                model_name=body.model,
                version=body.version,
                timeframe=body.timeframe,
                signal_cfg=sig_cfg,
                log=False,
            )
            if svc.store is None:
                raise RuntimeError("No prediction store configured")
            inserted = svc.store.append_predictions(items)
        except Exception as exc:
            raise _translate_error(exc)
        return GeneratePredictionsResponse(
            count=len(items),
            inserted_into_log=inserted,
            items=items,
            disclaimer=DISCLAIMER,
        )

    @app.post(
        "/api/v1/predictions/resolve",
        response_model=ResolveResponse,
        tags=["predictions"],
    )
    def resolve_predictions(svc: MarketPulseService = Depends(_get_service)):
        try:
            res = svc.resolve_pending()
        except Exception as exc:
            raise _translate_error(exc)
        return ResolveResponse(**res, disclaimer=DISCLAIMER)

    @app.get(
        "/api/v1/predictions",
        response_model=PredictionHistoryResponse,
        tags=["predictions"],
    )
    def list_prediction_history(
        symbol: str | None = Query(default=None),
        model_version: str | None = Query(default=None),
        signal: str | None = Query(default=None),
        timeframe: str | None = Query(default=None),
        limit: int = Query(default=100, ge=1, le=1000),
        offset: int = Query(default=0, ge=0),
        svc: MarketPulseService = Depends(_get_service),
    ):
        try:
            if svc.store is None:
                raise RuntimeError("No prediction store configured")
            items = svc.store.list_predictions(
                symbol=symbol,
                model_version=model_version,
                signal=signal,
                timeframe=timeframe,
                limit=limit,
                offset=offset,
            )
        except Exception as exc:
            raise _translate_error(exc)
        return PredictionHistoryResponse(
            count=len(items),
            limit=limit,
            offset=offset,
            items=items,
            disclaimer=DISCLAIMER,
        )

    @app.get(
        "/api/v1/predictions/{symbol}",
        response_model=PredictionResponse,
        tags=["predictions"],
    )
    def predict_symbol(
        symbol: str,
        model: str | None = Query(default=None),
        version: str | None = Query(default=None),
        timeframe: str = Query(default="1d"),
        abstain_threshold: float = Query(default=0.45, ge=0.0, le=1.0),
        min_margin: float = Query(default=0.05, ge=0.0, le=1.0),
        allow_delayed: bool = Query(default=False),
        log: bool = Query(default=False),
        svc: MarketPulseService = Depends(_get_service),
    ):
        sig_cfg = SignalConfig(
            abstain_threshold=abstain_threshold,
            min_margin=min_margin,
            allow_delayed=allow_delayed,
        )
        try:
            preds = svc.predict(
                symbols=[symbol.upper()],
                model_name=model,
                version=version,
                timeframe=timeframe,
                signal_cfg=sig_cfg,
                log=log,
            )
        except Exception as exc:
            raise _translate_error(exc)
        if not preds:
            raise HTTPException(status_code=404, detail=f"No prediction produced for {symbol}")
        return PredictionResponse(prediction=preds[0], logged=log, disclaimer=DISCLAIMER)

    @app.get("/api/v1/performance", response_model=PerformanceResponse, tags=["evaluation"])
    def performance(
        symbol: str | None = Query(default=None),
        model_version: str | None = Query(default=None),
        timeframe: str | None = Query(default=None),
        svc: MarketPulseService = Depends(_get_service),
    ):
        try:
            rep = svc.performance(symbol=symbol, model_version=model_version, timeframe=timeframe)
        except Exception as exc:
            raise _translate_error(exc)
        return PerformanceResponse(**rep, disclaimer=DISCLAIMER)

    @app.get("/api/v1/backtests", response_model=BacktestListResponse, tags=["backtests"])
    def list_backtests(svc: MarketPulseService = Depends(_get_service)):
        items = svc.list_backtests()
        return BacktestListResponse(count=len(items), items=items, disclaimer=DISCLAIMER)

    @app.get("/api/v1/backtests/{run_id}", tags=["backtests"])
    def get_backtest(run_id: str, svc: MarketPulseService = Depends(_get_service)):
        try:
            return svc.get_backtest(run_id)
        except Exception as exc:
            raise _translate_error(exc)

    return app


app = create_app()
