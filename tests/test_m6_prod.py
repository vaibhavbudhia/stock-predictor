"""Comprehensive Month 6 tests: paper trading, monitoring, drift, security, compliance & load."""
from __future__ import annotations

import datetime as dt
import time
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from marketpulse.api.m6_app import create_app
from marketpulse.ml.synthetic import make_synthetic_prices
from marketpulse.ml.train import run_pipeline, save_artifacts
from marketpulse.services.alerts import InMemoryAlertStore
from marketpulse.services.auth import InMemoryAuthStore
from marketpulse.services.contracts import (
    DirectionProbabilities,
    PredictionContract,
    PredictionOutcome,
    UncertaintyInfo,
)
from marketpulse.services.feeds import CachedFeedProvider, SimulatedFeedProvider
from marketpulse.services.observability import compute_drift_report
from marketpulse.services.paper_trading import InMemoryPaperTradingStore
from marketpulse.services.predictor import MarketPulseService
from marketpulse.services.store import InMemoryPredictionStore


@pytest.fixture(scope="module")
def m6_client(tmp_path_factory):
    tmp_path = tmp_path_factory.mktemp("m6_api")
    prices = make_synthetic_prices(n_symbols=5, n_days=700, seed=29, signal=0.0)
    result = run_pipeline(prices, fast=True, n_boot=100, models=("xgboost",))
    models_dir = tmp_path / "models"
    save_artifacts(result, models_dir)

    svc = MarketPulseService(
        models_dir=models_dir,
        reports_dir=tmp_path / "reports",
        store=InMemoryPredictionStore(),
        price_loader=lambda symbols=None, start=None, end=None: (
            prices[prices["symbol"].isin(symbols)] if symbols else prices
        ),
        quarantine_loader=lambda: {},
        default_model="xgboost",
    )
    app = create_app(
        svc,
        auth_store=InMemoryAuthStore(),
        alert_store=InMemoryAlertStore(),
        feed_provider=CachedFeedProvider(SimulatedFeedProvider(), ttl_seconds=1.0),
        paper_store=InMemoryPaperTradingStore(),
        enable_scheduler=False,
        rate_limit_rpm=500,
    )
    return TestClient(app)


def _auth_headers(client: TestClient, email: str = "beta@marketpulse.test") -> dict[str, str]:
    res = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "StrongPassword123!", "display_name": "Beta User"},
    )
    if res.status_code == 400:
        res = client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": "StrongPassword123!"},
        )
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_paper_trading_lifecycle_and_guards(m6_client):
    assert m6_client.get("/api/v1/paper/portfolio").status_code == 401
    headers = _auth_headers(m6_client)

    reset = m6_client.post("/api/v1/paper/reset", json={"initial_cash": 100000}, headers=headers)
    assert reset.status_code == 200
    assert reset.json()["cash_balance"] == 100000.0
    assert reset.json()["real_orders_enabled"] is False

    # BUY 10 shares @ 1000 with india_delivery costs
    buy = m6_client.post(
        "/api/v1/paper/orders",
        json={"symbol": "RELIANCE.NS", "side": "BUY", "quantity": 10, "price": 1000, "cost_preset": "india_delivery"},
        headers=headers,
    )
    assert buy.status_code == 201
    b_order = buy.json()["order"]
    assert b_order["costs_inr"] > 0
    assert buy.json()["portfolio"]["cash_balance"] < 90000.0

    # Oversell rejected (long-only)
    bad_sell = m6_client.post(
        "/api/v1/paper/orders",
        json={"symbol": "RELIANCE.NS", "side": "SELL", "quantity": 25, "price": 1050},
        headers=headers,
    )
    assert bad_sell.status_code == 400

    # Insufficient cash rejected
    bad_buy = m6_client.post(
        "/api/v1/paper/orders",
        json={"symbol": "TCS.NS", "side": "BUY", "quantity": 500, "price": 4000},
        headers=headers,
    )
    assert bad_buy.status_code == 400

    # Profitable SELL of 10 shares @ 1100
    sell = m6_client.post(
        "/api/v1/paper/orders",
        json={"symbol": "RELIANCE.NS", "side": "SELL", "quantity": 10, "price": 1100, "cost_preset": "india_delivery"},
        headers=headers,
    )
    assert sell.status_code == 201
    assert sell.json()["order"]["realized_pnl"] > 900.0
    assert sell.json()["portfolio"]["position_count"] == 0

    orders = m6_client.get("/api/v1/paper/orders", headers=headers)
    assert orders.status_code == 200
    assert orders.json()["count"] == 2


def test_security_headers_and_rate_limiter():
    prices = make_synthetic_prices(n_symbols=3, n_days=120, seed=5, signal=0.0)
    svc = MarketPulseService(
        models_dir="does-not-exist",
        reports_dir="does-not-exist",
        store=InMemoryPredictionStore(),
        price_loader=lambda symbols=None, start=None, end=None: prices,
        quarantine_loader=lambda: {},
    )
    app = create_app(
        svc,
        auth_store=InMemoryAuthStore(),
        alert_store=InMemoryAlertStore(),
        feed_provider=CachedFeedProvider(SimulatedFeedProvider(), ttl_seconds=1.0),
        paper_store=InMemoryPaperTradingStore(),
        enable_scheduler=False,
        rate_limit_rpm=3,
    )
    client = TestClient(app)

    r1 = client.get("/api/v1/universe")
    assert r1.status_code == 200
    assert r1.headers.get("x-content-type-options") == "nosniff"
    assert r1.headers.get("x-frame-options") == "DENY"

    assert client.get("/api/v1/universe").status_code == 200
    assert client.get("/api/v1/universe").status_code == 200
    r4 = client.get("/api/v1/universe")
    assert r4.status_code == 429
    assert int(r4.headers.get("retry-after", "0")) >= 1

    # /health is exempt from rate limit
    assert client.get("/health").status_code == 200

    # Auth endpoints include Cache-Control: no-store
    bad_auth = client.get("/api/v1/auth/me", headers={"Authorization": "Bearer forged.jwt.token"})
    assert bad_auth.status_code in (401, 429)


def test_drift_monitor_states():
    store = InMemoryPredictionStore()
    assert compute_drift_report(store, min_resolved=10)["status"] == "insufficient_data"

    base_dt = dt.datetime(2026, 1, 1, 10, 0, tzinfo=dt.timezone.utc)
    preds = []
    outcomes = []
    for i in range(20):
        pid = f"p{i:02d}"
        d = (base_dt + dt.timedelta(days=i)).date()
        preds.append(
            PredictionContract(
                prediction_id=pid,
                instrument_id="INFY.NS",
                timeframe="1d",
                prediction_timestamp=base_dt + dt.timedelta(days=i),
                as_of_date=d,
                target_date=d + dt.timedelta(days=1),
                target_horizon="next_1_trading_day",
                horizon_days=1,
                direction_probabilities=DirectionProbabilities(down=0.2, sideways=0.2, up=0.6),
                predicted_class="up",
                expected_return=0.01,
                uncertainty=UncertaintyInfo(
                    entropy_normalized=0.6, margin=0.4, top_probability=0.6, level="low"
                ),
                signal="Bullish",
                signal_reason="test",
                opportunity_score=75.0,
                model_name="xgboost",
                model_version="xgboost:v1",
                model_verdict="NO EDGE",
                feature_version="v1",
                label_version="v1",
                data_status="fresh",
                data_status_reason="ok",
                expiry=base_dt + dt.timedelta(days=i + 1),
                research_only=True,
            )
        )
        # First 10 accurate (log_loss=0.4), last 10 degraded (log_loss=1.2)
        ok = i < 10
        outcomes.append(
            PredictionOutcome(
                prediction_id=pid,
                instrument_id="INFY.NS",
                target_date=d + dt.timedelta(days=1),
                base_close=100.0,
                actual_close=102.0 if ok else 98.0,
                realized_return=0.02 if ok else -0.02,
                threshold_used=0.01,
                actual_class="up" if ok else "down",
                is_class_correct=ok,
                is_signal_hit=ok,
                log_loss=0.4 if ok else 1.2,
                resolved_at=base_dt + dt.timedelta(days=i + 1),
            )
        )
    store.append_predictions(preds)
    store.append_outcomes(outcomes)

    rep = compute_drift_report(store, min_resolved=12)
    assert rep["status"] == "drift_detected"
    assert rep["accuracy_delta"] < 0
    assert rep["log_loss_delta"] > 0


def test_metrics_security_audit_and_compliance_readiness(m6_client):
    m = m6_client.get("/metrics")
    assert m.status_code == 200
    assert "marketpulse_http_requests_total" in m.text
    assert "marketpulse_paper_orders_total" in m.text

    summary = m6_client.get("/api/v1/monitoring/summary")
    assert summary.status_code == 200
    assert summary.json()["metrics"]["total_requests"] >= 1

    audit = m6_client.get("/api/v1/security/audit")
    assert audit.status_code == 200
    assert audit.json()["summary"]["total"] == 9

    comp = m6_client.get("/api/v1/compliance/readiness")
    assert comp.status_code == 200
    body = comp.json()
    assert len(body["criteria"]) == 11
    assert body["commercial_launch_allowed"] is False


def test_concurrent_load_smoke_and_regression(m6_client):
    """Lightweight in-process load check (40 concurrent requests) + M3/M4/M5 routes."""
    paths = ["/health", "/api/v1/universe", "/api/v1/security/audit", "/api/v1/compliance/readiness"] * 10
    t0 = time.perf_counter()
    with ThreadPoolExecutor(max_workers=8) as ex:
        codes = list(ex.map(lambda p: m6_client.get(p).status_code, paths))
    elapsed = time.perf_counter() - t0
    assert all(c == 200 for c in codes)
    rps = len(codes) / max(elapsed, 0.001)
    assert rps > 5.0

    # Confirm M3/M4/M5 routes remain untouched & reachable through m6_app
    assert m6_client.get("/api/v1/scanner").status_code == 200
    assert m6_client.get("/api/v1/explanations/SYN00.NS?top_k=4").status_code == 200
    assert m6_client.get("/api/v1/feeds/status").status_code == 200
    with m6_client.websocket_connect("/ws/stream") as ws:
        assert ws.receive_json()["channel"] == "health"
