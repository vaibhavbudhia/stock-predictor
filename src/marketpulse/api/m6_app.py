"""Month 6 FastAPI Production Candidate wrapper — extends Month 5 WITHOUT editing Months 1–5.

Inherits untouched:
  * All Month 3 prediction/log/resolve/performance/backtest routes
  * Month 4 CORS middleware & XAI explanation route
  * Month 5 universe, auth, DB watchlist, feeds, alerts, scheduler & WebSocket stream

Adds Month 6 Production Candidate deliverables (Blueprint §8 & §9):
  * Security headers middleware & sliding-window IP rate limiter
  * Observability timing middleware + Prometheus `/metrics` + drift monitor
  * Authenticated Paper-Trading Portfolio Engine (`/api/v1/paper/*`)
  * Automated Security Audit (`/api/v1/security/audit`)
  * Blueprint §9 Compliance & Limited-Beta Readiness (`/api/v1/compliance/readiness`)

Run locally (Windows PowerShell):
    $env:PYTHONPATH = "src"
    uvicorn marketpulse.api.m6_app:app --reload --port 8000
"""
from __future__ import annotations

import os
import time

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.responses import JSONResponse, PlainTextResponse
from pydantic import BaseModel, Field

from marketpulse.api.app import _translate_error
from marketpulse.api.m5_app import _db_symbols_safe, _require_user, create_app as create_m5_app
from marketpulse.services.alerts import AlertStore
from marketpulse.services.auth import AuthStore
from marketpulse.services.compliance import evaluate_beta_readiness
from marketpulse.services.config import DISCLAIMER
from marketpulse.services.feeds import MarketFeedProvider
from marketpulse.services.observability import MetricsRegistry, compute_drift_report
from marketpulse.services.paper_trading import (
    DEFAULT_INITIAL_CASH,
    InMemoryPaperTradingStore,
    PaperTradingStore,
    PostgresPaperTradingStore,
)
from marketpulse.services.predictor import MarketPulseService
from marketpulse.services.security import (
    SECURITY_HEADERS,
    SlidingWindowRateLimiter,
    security_readiness_audit,
)

_EXEMPT_RATE_PATHS = {"/health", "/metrics"}


class PaperOrderRequest(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=32)
    side: str = Field(..., description="BUY | SELL")
    quantity: int = Field(..., ge=1, le=1_000_000)
    price: float | None = Field(default=None, gt=0, description="Optional override; otherwise uses active feed quote")
    cost_preset: str = Field(default="india_delivery", description="india_delivery | india_intraday | zero")
    note: str = Field(default="", max_length=200)


class PaperResetRequest(BaseModel):
    initial_cash: float = Field(default=DEFAULT_INITIAL_CASH, gt=0, le=100_000_000)


def _get_paper_store(request: Request) -> PaperTradingStore:
    return request.app.state.paper_store


def _get_metrics(request: Request) -> MetricsRegistry:
    return request.app.state.metrics


def create_app(
    service: MarketPulseService | None = None,
    *,
    auth_store: AuthStore | None = None,
    alert_store: AlertStore | None = None,
    feed_provider: MarketFeedProvider | None = None,
    paper_store: PaperTradingStore | None = None,
    enable_scheduler: bool | None = None,
    rate_limit_rpm: int | None = None,
) -> FastAPI:
    app = create_m5_app(
        service,
        auth_store=auth_store,
        alert_store=alert_store,
        feed_provider=feed_provider,
        enable_scheduler=enable_scheduler,
    )
    app.title = "MarketPulse AI — Production Candidate API (Month 6)"
    app.version = "0.6.0"

    svc: MarketPulseService = app.state.service
    app.state.paper_store = paper_store or (
        PostgresPaperTradingStore(svc.dsn) if svc.dsn else InMemoryPaperTradingStore()
    )
    app.state.metrics = MetricsRegistry()
    rpm = rate_limit_rpm if rate_limit_rpm is not None else int(os.environ.get("MARKETPULSE_RATE_LIMIT_RPM", "120"))
    app.state.rate_limiter = SlidingWindowRateLimiter(max_requests=rpm, window_seconds=60)

    # ------------------------------------------------------------ middleware
    @app.middleware("http")
    async def observability_and_security_mw(request: Request, call_next):
        path = request.url.path
        client_ip = request.client.host if request.client else "unknown"
        t0 = time.perf_counter()

        # Sliding-window rate limit (exempt health & metrics scrapes)
        if path not in _EXEMPT_RATE_PATHS and request.method != "OPTIONS":
            allowed, retry_after = request.app.state.rate_limiter.allow(client_ip)
            if not allowed:
                dur_ms = (time.perf_counter() - t0) * 1000.0
                request.app.state.metrics.record_request(request.method, path, 429, dur_ms)
                resp = JSONResponse(
                    status_code=429,
                    content={"detail": f"Rate limit exceeded ({rpm}/min). Retry in {retry_after}s."},
                    headers={"Retry-After": str(retry_after)},
                )
                for k, v in SECURITY_HEADERS.items():
                    resp.headers[k] = v
                return resp

        response = await call_next(request)
        dur_ms = (time.perf_counter() - t0) * 1000.0
        request.app.state.metrics.record_request(request.method, path, response.status_code, dur_ms)

        for k, v in SECURITY_HEADERS.items():
            response.headers[k] = v
        if path.startswith("/api/v1/auth") or path.startswith("/api/v1/paper"):
            response.headers["Cache-Control"] = "no-store"
        return response

    # --------------------------------------------------------- paper trading
    @app.get("/api/v1/paper/portfolio", tags=["paper-trading"])
    def paper_portfolio(
        request: Request,
        user: dict = Depends(_require_user),
        store: PaperTradingStore = Depends(_get_paper_store),
    ):
        try:
            raw_pf = store.get_portfolio(user["user_id"])
            syms = [p["symbol"] for p in raw_pf["positions"]]
            if syms:
                qs = request.app.state.feed_provider.get_quotes(syms)
                px_map = {q.symbol: q.price for q in qs if q.price > 0}
                raw_pf = store.get_portfolio(user["user_id"], market_prices=px_map)
        except Exception as exc:
            raise _translate_error(exc)
        return {**raw_pf, "disclaimer": DISCLAIMER}

    @app.post("/api/v1/paper/orders", status_code=201, tags=["paper-trading"])
    def paper_place_order(
        body: PaperOrderRequest,
        request: Request,
        user: dict = Depends(_require_user),
        store: PaperTradingStore = Depends(_get_paper_store),
    ):
        price = body.price
        price_source = "explicit_limit_price"
        if price is None:
            try:
                quotes = request.app.state.feed_provider.get_quotes([body.symbol.upper()])
            except Exception as exc:
                raise _translate_error(exc)
            if not quotes or quotes[0].price <= 0:
                raise HTTPException(
                    status_code=400,
                    detail=f"No live/simulated quote available for {body.symbol.upper()}; supply explicit 'price'.",
                )
            price = quotes[0].price
            price_source = quotes[0].source

        try:
            order = store.place_order(
                user_id=user["user_id"],
                symbol=body.symbol,
                side=body.side,
                quantity=body.quantity,
                price=price,
                cost_preset=body.cost_preset,
                note=body.note,
            )
            request.app.state.metrics.record_paper_order()
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        except Exception as exc:
            raise _translate_error(exc)

        pf = store.get_portfolio(user["user_id"], market_prices={order.symbol: order.fill_price})
        return {
            "mode": "paper_simulation",
            "real_orders_enabled": False,
            "price_source": price_source,
            "order": order.to_dict(),
            "portfolio": pf,
            "disclaimer": DISCLAIMER,
        }

    @app.get("/api/v1/paper/orders", tags=["paper-trading"])
    def paper_orders(
        limit: int = Query(default=100, ge=1, le=500),
        user: dict = Depends(_require_user),
        store: PaperTradingStore = Depends(_get_paper_store),
    ):
        try:
            orders = [o.to_dict() for o in store.list_orders(user["user_id"], limit=limit)]
        except Exception as exc:
            raise _translate_error(exc)
        return {"count": len(orders), "mode": "paper_simulation", "items": orders}

    @app.post("/api/v1/paper/reset", tags=["paper-trading"])
    def paper_reset(
        body: PaperResetRequest,
        user: dict = Depends(_require_user),
        store: PaperTradingStore = Depends(_get_paper_store),
    ):
        try:
            pf = store.reset_account(user["user_id"], initial_cash=body.initial_cash)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        except Exception as exc:
            raise _translate_error(exc)
        return {**pf, "disclaimer": DISCLAIMER}

    # --------------------------------------------------------- observability
    @app.get("/metrics", response_class=PlainTextResponse, tags=["monitoring"])
    async def prometheus_metrics(request: Request, metrics: MetricsRegistry = Depends(_get_metrics)):
        ws_n = await request.app.state.ws_hub.connection_count()
        body = metrics.render_prometheus(ws_connections=ws_n)
        return PlainTextResponse(content=body, media_type="text/plain; version=0.0.4; charset=utf-8")

    @app.get("/api/v1/monitoring/drift", tags=["monitoring"])
    def monitoring_drift(
        request: Request,
        min_resolved: int = Query(default=20, ge=4, le=500),
    ):
        return compute_drift_report(request.app.state.service.store, min_resolved=min_resolved)

    @app.get("/api/v1/monitoring/summary", tags=["monitoring"])
    async def monitoring_summary(request: Request, metrics: MetricsRegistry = Depends(_get_metrics)):
        ws_n = await request.app.state.ws_hub.connection_count()
        snap = metrics.snapshot(ws_connections=ws_n)
        drift = compute_drift_report(request.app.state.service.store)
        return {
            "service": "marketpulse-api",
            "version": app.version,
            "metrics": snap,
            "drift": drift,
            "scheduler": request.app.state.scheduler.status(),
            "feed": request.app.state.feed_provider.status(),
        }

    # --------------------------------------------------- security & beta gate
    @app.get("/api/v1/security/audit", tags=["compliance"])
    def security_audit():
        return security_readiness_audit()

    @app.get("/api/v1/compliance/readiness", tags=["compliance"])
    def compliance_readiness(request: Request, metrics: MetricsRegistry = Depends(_get_metrics)):
        s: MarketPulseService = request.app.state.service
        db_syms = _db_symbols_safe(s)
        models = s.list_models()
        latest_verdict = models[0].verdict if models else "UNKNOWN"
        bts = s.list_backtests()
        latest_bt_verdict = str(bts[0].get("verdict") or "UNKNOWN") if bts else "NONE"
        drift = compute_drift_report(s.store)
        snap = metrics.snapshot()
        return evaluate_beta_readiness(
            in_db_symbols=db_syms,
            models_count=len(models),
            latest_verdict=latest_verdict,
            backtest_count=len(bts),
            latest_bt_verdict=latest_bt_verdict,
            feed_licensed=bool(request.app.state.feed_provider.is_licensed_commercial),
            drift_status=drift["status"],
            uptime_seconds=snap["uptime_seconds"],
        )

    return app


app = create_app()
