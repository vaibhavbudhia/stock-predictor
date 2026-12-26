"""Month 5 FastAPI wrapper — extends Month 4 (and Month 3) WITHOUT editing them.

Inherits untouched:
  * All 11 Month 3 prediction/log/resolve/performance/backtest routes
  * Month 4 CORS middleware & `GET /api/v1/explanations/{symbol}`

Adds Month 5 Live Integration deliverables (Blueprint §8):
  * Expanded Universe (50 Nifty 50 constituents + sectors): `GET /api/v1/universe`
  * Live / Intraday Feed Abstraction: `/api/v1/feeds/{status,quotes,intraday/{symbol}}`
  * Auth (PBKDF2 + HS256 JWT) & DB-backed Watchlists: `/api/v1/auth/*`, `/api/v1/watchlist*`
  * Signal-Change & Data-Quality Alerts: `/api/v1/alerts*`
  * Background Scheduler Status & Manual Trigger: `/api/v1/jobs*`
  * Real-Time WebSocket Stream: `WS /ws/stream`

Run locally (Windows PowerShell):
    $env:PYTHONPATH = "src"
    uvicorn marketpulse.api.m5_app:app --reload --port 8000
"""
from __future__ import annotations

import asyncio
import datetime as dt
import os
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field

from marketpulse.api.app import _translate_error
from marketpulse.api.m4_app import create_app as create_m4_app
from marketpulse.services.alerts import (
    AlertEvaluator,
    AlertStore,
    InMemoryAlertStore,
    PostgresAlertStore,
)
from marketpulse.services.auth import (
    AuthStore,
    InMemoryAuthStore,
    PostgresAuthStore,
    create_access_token,
    decode_access_token,
    jwt_secret_configured,
    verify_password,
)
from marketpulse.services.config import DISCLAIMER
from marketpulse.services.feeds import MarketFeedProvider, build_default_feed_provider
from marketpulse.services.freshness import ensure_ist
from marketpulse.services.predictor import MarketPulseService
from marketpulse.services.scheduler import JobScheduler
from marketpulse.services.universe_registry import (
    STARTER_10_SYMBOLS,
    list_instruments,
    universe_summary,
)
from marketpulse.services.ws_hub import WebSocketHub


# ------------------------------------------------------------------ schemas
class RegisterRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=160)
    password: str = Field(..., min_length=8, max_length=128)
    display_name: str = Field(default="", max_length=80)


class LoginRequest(BaseModel):
    email: str
    password: str


class WatchlistItemRequest(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=32)


class EvaluateAlertsRequest(BaseModel):
    model: str | None = None
    allow_delayed: bool = False


# ------------------------------------------------------------------ helpers
def _get_service(request: Request) -> MarketPulseService:
    return request.app.state.service


def _get_auth_store(request: Request) -> AuthStore:
    return request.app.state.auth_store


def _get_alert_store(request: Request) -> AlertStore:
    return request.app.state.alert_store


def _get_feed(request: Request) -> MarketFeedProvider:
    return request.app.state.feed_provider


def _get_hub(request: Request) -> WebSocketHub:
    return request.app.state.ws_hub


def _get_scheduler(request: Request) -> JobScheduler:
    return request.app.state.scheduler


def _require_user(
    request: Request,
    authorization: str | None = Header(default=None),
) -> dict:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Missing Bearer access token")
    token = authorization.split(" ", 1)[1].strip()
    try:
        payload = decode_access_token(token)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail=str(exc))
    store: AuthStore = request.app.state.auth_store
    user = store.get_user_by_id(str(payload.get("sub", "")))
    if not user:
        raise HTTPException(status_code=401, detail="Account no longer exists")
    return user.public_dict()


def _db_symbols_safe(svc: MarketPulseService) -> set[str]:
    try:
        return {s.symbol for s in svc.get_data_status()}
    except Exception:
        return set(STARTER_10_SYMBOLS)


def create_app(
    service: MarketPulseService | None = None,
    *,
    auth_store: AuthStore | None = None,
    alert_store: AlertStore | None = None,
    feed_provider: MarketFeedProvider | None = None,
    enable_scheduler: bool | None = None,
) -> FastAPI:
    app = create_m4_app(service)
    app.title = "MarketPulse AI — Live Intelligence API (Month 5)"
    app.version = "0.5.0"

    svc: MarketPulseService = app.state.service
    use_pg = bool(svc.dsn)

    app.state.auth_store = auth_store or (
        PostgresAuthStore(svc.dsn) if use_pg and svc.dsn else InMemoryAuthStore()
    )
    app.state.alert_store = alert_store or (
        PostgresAlertStore(svc.dsn) if use_pg and svc.dsn else InMemoryAlertStore()
    )
    app.state.alert_evaluator = AlertEvaluator(app.state.alert_store)
    app.state.feed_provider = feed_provider or build_default_feed_provider()
    app.state.ws_hub = WebSocketHub()
    app.state.scheduler = JobScheduler()

    def _job_feed_heartbeat() -> dict:
        qs = app.state.feed_provider.get_quotes(sorted(STARTER_10_SYMBOLS)[:5])
        ok = sum(1 for q in qs if q.feed_status != "unavailable")
        return {"provider": app.state.feed_provider.name, "checked": len(qs), "available": ok}

    def _job_evaluate_alerts() -> dict:
        preds = svc.predict(model_name=svc.default_model)
        emitted = app.state.alert_evaluator.evaluate(preds)
        return {
            "symbols_checked": len(preds),
            "alerts_emitted": len(emitted),
            "unread_total": app.state.alert_store.unread_count(),
        }

    def _job_resolve_outcomes() -> dict:
        return svc.resolve_pending()

    app.state.scheduler.register(
        "feed_heartbeat",
        "Probe active market feed provider for starter symbols",
        interval_seconds=60,
        fn=_job_feed_heartbeat,
    )
    app.state.scheduler.register(
        "evaluate_signals_and_alerts",
        "Run calibrated inference and emit signal-change/data-drop alerts",
        interval_seconds=300,
        fn=_job_evaluate_alerts,
    )
    app.state.scheduler.register(
        "resolve_pending_outcomes",
        "Resolve pending immutable predictions whose target session has closed",
        interval_seconds=900,
        fn=_job_resolve_outcomes,
    )

    should_start_sched = (
        enable_scheduler
        if enable_scheduler is not None
        else os.environ.get("MARKETPULSE_ENABLE_SCHEDULER", "0") == "1"
    )

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        if should_start_sched:
            _app.state.scheduler.start()
        try:
            yield
        finally:
            _app.state.scheduler.stop()

    app.router.lifespan_context = lifespan

    # ------------------------------------------------------------ universe
    @app.get("/api/v1/universe", tags=["universe"])
    def get_universe(
        tier: str | None = Query(default=None, description="starter_10 | nifty_50 | all"),
        sector: str | None = Query(default=None),
        q: str | None = Query(default=None),
        s: MarketPulseService = Depends(_get_service),
    ):
        db_syms = _db_symbols_safe(s)
        items = list_instruments(tier=tier, sector=sector, query=q, in_db_symbols=db_syms)
        return {
            "summary": universe_summary(db_syms),
            "count": len(items),
            "items": items,
            "disclaimer": DISCLAIMER,
        }

    # ---------------------------------------------------------------- auth
    @app.post("/api/v1/auth/register", status_code=201, tags=["auth"])
    def register(body: RegisterRequest, store: AuthStore = Depends(_get_auth_store)):
        try:
            user = store.create_user(body.email, body.display_name, body.password)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        except Exception as exc:
            raise _translate_error(exc)
        token = create_access_token(
            user_id=user.user_id, email=user.email, display_name=user.display_name, role=user.role
        )
        return {
            "access_token": token,
            "token_type": "bearer",
            "user": user.public_dict(),
            "jwt_secret_from_env": jwt_secret_configured(),
        }

    @app.post("/api/v1/auth/login", tags=["auth"])
    def login(body: LoginRequest, store: AuthStore = Depends(_get_auth_store)):
        try:
            user = store.get_user_by_email(body.email)
        except Exception as exc:
            raise _translate_error(exc)
        if not user or not verify_password(body.password, user.password_hash):
            raise HTTPException(status_code=401, detail="Invalid email or password")
        token = create_access_token(
            user_id=user.user_id, email=user.email, display_name=user.display_name, role=user.role
        )
        return {
            "access_token": token,
            "token_type": "bearer",
            "user": user.public_dict(),
            "jwt_secret_from_env": jwt_secret_configured(),
        }

    @app.get("/api/v1/auth/me", tags=["auth"])
    def me(
        user: dict = Depends(_require_user),
        store: AuthStore = Depends(_get_auth_store),
    ):
        return {
            "user": user,
            "watchlist": store.get_watchlist(user["user_id"]),
            "jwt_secret_from_env": jwt_secret_configured(),
        }

    # ----------------------------------------------------------- watchlist
    @app.get("/api/v1/watchlist", tags=["watchlist"])
    def get_watchlist(
        user: dict = Depends(_require_user),
        store: AuthStore = Depends(_get_auth_store),
    ):
        syms = store.get_watchlist(user["user_id"])
        return {"user_id": user["user_id"], "count": len(syms), "symbols": syms}

    @app.post("/api/v1/watchlist", status_code=201, tags=["watchlist"])
    def add_watchlist(
        body: WatchlistItemRequest,
        user: dict = Depends(_require_user),
        store: AuthStore = Depends(_get_auth_store),
    ):
        try:
            syms = store.add_watchlist_symbol(user["user_id"], body.symbol)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        return {"user_id": user["user_id"], "count": len(syms), "symbols": syms}

    @app.delete("/api/v1/watchlist/{symbol}", tags=["watchlist"])
    def remove_watchlist(
        symbol: str,
        user: dict = Depends(_require_user),
        store: AuthStore = Depends(_get_auth_store),
    ):
        syms = store.remove_watchlist_symbol(user["user_id"], symbol)
        return {"user_id": user["user_id"], "count": len(syms), "symbols": syms}

    # --------------------------------------------------------------- feeds
    @app.get("/api/v1/feeds/status", tags=["feeds"])
    def feed_status(feed: MarketFeedProvider = Depends(_get_feed)):
        return {**feed.status(), "disclaimer": DISCLAIMER}

    @app.get("/api/v1/feeds/quotes", tags=["feeds"])
    async def feed_quotes(
        symbols: str = Query(
            default=",".join(sorted(STARTER_10_SYMBOLS)[:20]),
            description="Comma-separated ticker list",
        ),
        feed: MarketFeedProvider = Depends(_get_feed),
        hub: WebSocketHub = Depends(_get_hub),
    ):
        sym_list = [s.strip().upper() for s in symbols.split(",") if s.strip()][:50]
        if not sym_list:
            raise HTTPException(status_code=400, detail="Provide at least one symbol")
        quotes = [q.to_dict() for q in feed.get_quotes(sym_list)]
        await hub.broadcast("quotes", {"quotes": quotes})
        return {
            "provider": feed.name,
            "feed_mode": feed.feed_mode,
            "is_licensed_commercial": feed.is_licensed_commercial,
            "count": len(quotes),
            "items": quotes,
            "disclaimer": DISCLAIMER,
        }

    @app.get("/api/v1/feeds/intraday/{symbol}", tags=["feeds"])
    def feed_intraday(
        symbol: str,
        interval: str = Query(default="5m", description="5m | 15m | 1h"),
        limit: int = Query(default=60, ge=5, le=200),
        feed: MarketFeedProvider = Depends(_get_feed),
    ):
        try:
            data = feed.get_intraday_candles(symbol, interval=interval, limit=limit)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        except Exception as exc:
            raise _translate_error(exc)
        return {**data, "disclaimer": DISCLAIMER}

    # -------------------------------------------------------------- alerts
    @app.get("/api/v1/alerts", tags=["alerts"])
    def list_alerts(
        unread_only: bool = Query(default=False),
        symbol: str | None = Query(default=None),
        limit: int = Query(default=50, ge=1, le=200),
        store: AlertStore = Depends(_get_alert_store),
    ):
        items = [a.to_dict() for a in store.list_alerts(unacknowledged_only=unread_only, symbol=symbol, limit=limit)]
        return {
            "count": len(items),
            "unread_count": store.unread_count(),
            "items": items,
        }

    @app.post("/api/v1/alerts/{alert_id}/ack", tags=["alerts"])
    def ack_alert(alert_id: str, store: AlertStore = Depends(_get_alert_store)):
        if not store.acknowledge(alert_id):
            raise HTTPException(status_code=404, detail=f"Alert not found: {alert_id}")
        return {"alert_id": alert_id, "acknowledged": True, "unread_count": store.unread_count()}

    @app.post("/api/v1/alerts/evaluate", tags=["alerts"])
    async def evaluate_alerts(
        body: EvaluateAlertsRequest,
        request: Request,
        s: MarketPulseService = Depends(_get_service),
        hub: WebSocketHub = Depends(_get_hub),
    ):
        from marketpulse.services.config import SignalConfig
        try:
            preds = s.predict(
                model_name=body.model,
                signal_cfg=SignalConfig(allow_delayed=body.allow_delayed),
            )
            emitted = request.app.state.alert_evaluator.evaluate(preds)
        except Exception as exc:
            raise _translate_error(exc)
        emitted_dicts = [a.to_dict() for a in emitted]
        if emitted_dicts:
            await hub.broadcast("alerts", {"alerts": emitted_dicts, "unread_count": request.app.state.alert_store.unread_count()})
        await hub.broadcast("signals", {"count": len(preds), "as_of_utc": dt.datetime.now(dt.timezone.utc).isoformat()})
        return {
            "symbols_checked": len(preds),
            "emitted_count": len(emitted_dicts),
            "unread_count": request.app.state.alert_store.unread_count(),
            "emitted": emitted_dicts,
        }

    # ----------------------------------------------------------- scheduler
    @app.get("/api/v1/jobs/status", tags=["jobs"])
    def jobs_status(sched: JobScheduler = Depends(_get_scheduler)):
        return sched.status()

    @app.post("/api/v1/jobs/{job_name}/run", tags=["jobs"])
    def jobs_run_now(job_name: str, sched: JobScheduler = Depends(_get_scheduler)):
        try:
            return sched.run_now(job_name)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc))

    # ----------------------------------------------------------- websocket
    @app.websocket("/ws/stream")
    async def ws_stream(websocket: WebSocket):
        hub: WebSocketHub = websocket.app.state.ws_hub
        s: MarketPulseService = websocket.app.state.service
        a_store: AlertStore = websocket.app.state.alert_store
        feed: MarketFeedProvider = websocket.app.state.feed_provider

        await hub.connect(websocket)
        try:
            # Initial snapshot immediately on connect
            db_ok = "ok"
            try:
                if not s.get_data_status():
                    db_ok = "empty"
            except Exception:
                db_ok = "unavailable"
            await websocket.send_json({
                "channel": "health",
                "timestamp_utc": dt.datetime.now(dt.timezone.utc).isoformat(),
                "data": {
                    "status": "ok" if db_ok in ("ok", "empty") else "degraded",
                    "database_status": db_ok,
                    "models_available": len(s.list_models()),
                    "unread_alerts": a_store.unread_count(),
                    "feed_provider": feed.name,
                    "feed_mode": feed.feed_mode,
                    "connections": await hub.connection_count(),
                    "timestamp_ist": ensure_ist().isoformat(),
                },
            })

            while True:
                try:
                    msg = await asyncio.wait_for(websocket.receive_json(), timeout=15.0)
                except asyncio.TimeoutError:
                    # Periodic server heartbeat pushes health + unread alert count
                    db_ok = "ok"
                    try:
                        if not s.get_data_status():
                            db_ok = "empty"
                    except Exception:
                        db_ok = "unavailable"
                    await websocket.send_json({
                        "channel": "health",
                        "timestamp_utc": dt.datetime.now(dt.timezone.utc).isoformat(),
                        "data": {
                            "status": "ok" if db_ok in ("ok", "empty") else "degraded",
                            "database_status": db_ok,
                            "models_available": len(s.list_models()),
                            "unread_alerts": a_store.unread_count(),
                            "feed_provider": feed.name,
                            "feed_mode": feed.feed_mode,
                            "connections": await hub.connection_count(),
                            "timestamp_ist": ensure_ist().isoformat(),
                        },
                    })
                    continue

                action = str(msg.get("action", "")).lower()
                if action == "ping":
                    await websocket.send_json({
                        "channel": "pong",
                        "timestamp_utc": dt.datetime.now(dt.timezone.utc).isoformat(),
                        "data": {"ok": True},
                    })
                elif action == "subscribe":
                    await hub.update_subscription(
                        websocket,
                        channels=msg.get("channels"),
                        symbols=msg.get("symbols"),
                    )
                    await websocket.send_json({
                        "channel": "subscribed",
                        "timestamp_utc": dt.datetime.now(dt.timezone.utc).isoformat(),
                        "data": {
                            "channels": msg.get("channels"),
                            "symbols": msg.get("symbols"),
                        },
                    })
        except WebSocketDisconnect:
            pass
        finally:
            await hub.disconnect(websocket)

    return app


app = create_app()
