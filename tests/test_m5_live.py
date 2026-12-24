"""Comprehensive Month 5 unit & API integration tests."""
from __future__ import annotations

import datetime as dt

import pytest
from fastapi.testclient import TestClient

from marketpulse.api.m5_app import create_app
from marketpulse.ml.synthetic import make_synthetic_prices
from marketpulse.ml.train import run_pipeline, save_artifacts
from marketpulse.services.alerts import AlertEvaluator, InMemoryAlertStore
from marketpulse.services.auth import (
    InMemoryAuthStore,
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from marketpulse.services.contracts import DirectionProbabilities, PredictionContract, UncertaintyInfo
from marketpulse.services.feeds import CachedFeedProvider, SimulatedFeedProvider
from marketpulse.services.predictor import MarketPulseService
from marketpulse.services.scheduler import JobScheduler
from marketpulse.services.store import InMemoryPredictionStore


@pytest.fixture(scope="module")
def m5_client(tmp_path_factory):
    tmp_path = tmp_path_factory.mktemp("m5_api")
    prices = make_synthetic_prices(n_symbols=5, n_days=700, seed=17, signal=0.0)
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
        enable_scheduler=False,
    )
    return TestClient(app)


def test_password_hashing_and_jwt_roundtrip():
    hashed = hash_password("StrongPass123!")
    assert hashed.startswith("pbkdf2_sha256$")
    assert verify_password("StrongPass123!", hashed)
    assert not verify_password("wrong-password", hashed)

    token = create_access_token(
        user_id="u1", email="dev@example.com", display_name="Dev", secret="unit-secret"
    )
    payload = decode_access_token(token, secret="unit-secret")
    assert payload["sub"] == "u1"
    assert payload["email"] == "dev@example.com"

    with pytest.raises(ValueError, match="Invalid token signature"):
        decode_access_token(token, secret="other-secret")


def test_universe_expanded_nifty50(m5_client):
    res = m5_client.get("/api/v1/universe")
    assert res.status_code == 200
    body = res.json()
    assert body["summary"]["total_symbols"] == 50
    assert body["summary"]["starter_10_count"] == 10
    assert body["count"] == 50

    it_only = m5_client.get("/api/v1/universe?sector=Information%20Technology")
    assert it_only.status_code == 200
    assert it_only.json()["count"] >= 4
    syms = {i["symbol"] for i in it_only.json()["items"]}
    assert {"INFY.NS", "TCS.NS"}.issubset(syms)


def test_auth_and_watchlist_crud(m5_client):
    # Unauthenticated access rejected
    assert m5_client.get("/api/v1/watchlist").status_code == 401

    reg = m5_client.post(
        "/api/v1/auth/register",
        json={"email": "trader@marketpulse.test", "password": "Password123!", "display_name": "Trader"},
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Duplicate email fails cleanly
    dup = m5_client.post(
        "/api/v1/auth/register",
        json={"email": "trader@marketpulse.test", "password": "Password123!"},
    )
    assert dup.status_code == 400

    # Login works
    bad_login = m5_client.post(
        "/api/v1/auth/login",
        json={"email": "trader@marketpulse.test", "password": "WrongPassword!"},
    )
    assert bad_login.status_code == 401

    ok_login = m5_client.post(
        "/api/v1/auth/login",
        json={"email": "trader@marketpulse.test", "password": "Password123!"},
    )
    assert ok_login.status_code == 200

    # Add & remove watchlist items
    add1 = m5_client.post("/api/v1/watchlist", json={"symbol": "reliance.ns"}, headers=headers)
    assert add1.status_code == 201
    assert add1.json()["symbols"] == ["RELIANCE.NS"]

    add2 = m5_client.post("/api/v1/watchlist", json={"symbol": "TCS.NS"}, headers=headers)
    assert add2.json()["symbols"] == ["RELIANCE.NS", "TCS.NS"]

    me = m5_client.get("/api/v1/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["watchlist"] == ["RELIANCE.NS", "TCS.NS"]

    rem = m5_client.delete("/api/v1/watchlist/RELIANCE.NS", headers=headers)
    assert rem.status_code == 200
    assert rem.json()["symbols"] == ["TCS.NS"]


def test_feeds_quotes_and_intraday(m5_client):
    st = m5_client.get("/api/v1/feeds/status")
    assert st.status_code == 200
    assert st.json()["provider"] == "simulated"
    assert st.json()["is_licensed_commercial"] is False

    qs = m5_client.get("/api/v1/feeds/quotes?symbols=RELIANCE.NS,TCS.NS")
    assert qs.status_code == 200
    assert qs.json()["count"] == 2
    assert qs.json()["items"][0]["price"] > 0

    bars = m5_client.get("/api/v1/feeds/intraday/RELIANCE.NS?interval=15m&limit=20")
    assert bars.status_code == 200
    assert bars.json()["interval"] == "15m"
    assert bars.json()["model_inference_enabled"] is False
    assert len(bars.json()["bars"]) == 20

    bad = m5_client.get("/api/v1/feeds/intraday/RELIANCE.NS?interval=2m")
    assert bad.status_code == 400


def _dummy_pred(symbol: str, signal: str, data_status: str = "fresh", top_prob: float = 0.52) -> PredictionContract:
    now = dt.datetime.now(dt.timezone.utc)
    return PredictionContract(
        prediction_id=f"id-{symbol}-{signal}-{data_status}",
        instrument_id=symbol,
        timeframe="1d",
        prediction_timestamp=now,
        as_of_date=now.date(),
        target_date=now.date() + dt.timedelta(days=1),
        target_horizon="next_1_trading_day",
        horizon_days=1,
        direction_probabilities=DirectionProbabilities(down=0.2, sideways=0.28, up=0.52),
        predicted_class="up",
        expected_return=0.01,
        uncertainty=UncertaintyInfo(
            entropy_normalized=0.7, margin=0.24, top_probability=top_prob, level="medium"
        ),
        signal=signal,
        signal_reason="test",
        opportunity_score=70.0,
        model_name="xgboost",
        model_version="xgboost:test",
        model_verdict="NO EDGE",
        feature_version="v1",
        label_version="v1",
        data_status=data_status,
        data_status_reason="ok",
        expiry=now + dt.timedelta(days=1),
        research_only=True,
    )


def test_alert_evaluator_transitions_and_dedup():
    store = InMemoryAlertStore()
    ev = AlertEvaluator(store, high_conf_threshold=0.60)

    first = ev.evaluate([_dummy_pred("INFY.NS", "No-signal")])
    assert first == []

    second = ev.evaluate([_dummy_pred("INFY.NS", "Bullish", top_prob=0.63)])
    types = {a.alert_type for a in second}
    assert {"signal_change", "high_confidence"}.issubset(types)
    assert store.unread_count() == 2

    # Same state -> no duplicate signal_change
    third = ev.evaluate([_dummy_pred("INFY.NS", "Bullish", top_prob=0.63)])
    assert not any(a.alert_type == "signal_change" for a in third)
    assert store.unread_count() == 2

    # Data quality drop emits critical alert
    fourth = ev.evaluate([_dummy_pred("INFY.NS", "No-signal", data_status="stale")])
    assert any(a.alert_type == "data_quality_drop" and a.severity == "critical" for a in fourth)

    aid = second[0].alert_id
    assert store.acknowledge(aid) is True


def test_scheduler_manual_run_and_error_capture():
    sched = JobScheduler()
    sched.register("ok_job", "Succeeds", 0, lambda: {"items": 3})
    sched.register("fail_job", "Raises", 0, lambda: 1 / 0)

    ok_res = sched.run_now("ok_job")
    assert ok_res["last_status"] == "ok"
    assert ok_res["last_summary"] == {"items": 3}

    fail_res = sched.run_now("fail_job")
    assert fail_res["last_status"] == "error"
    assert fail_res["error_count"] == 1


def test_jobs_alerts_and_websocket_stream(m5_client):
    jobs = m5_client.get("/api/v1/jobs/status")
    assert jobs.status_code == 200
    names = {j["name"] for j in jobs.json()["jobs"]}
    assert {"feed_heartbeat", "evaluate_signals_and_alerts", "resolve_pending_outcomes"} == names

    run = m5_client.post("/api/v1/jobs/feed_heartbeat/run")
    assert run.status_code == 200
    assert run.json()["last_status"] == "ok"

    # WebSocket receives initial health snapshot and answers ping/subscribe
    with m5_client.websocket_connect("/ws/stream") as ws:
        hello = ws.receive_json()
        assert hello["channel"] == "health"
        assert "feed_provider" in hello["data"]

        ws.send_json({"action": "subscribe", "channels": ["health", "quotes", "alerts"]})
        sub = ws.receive_json()
        assert sub["channel"] == "subscribed"

        ws.send_json({"action": "ping"})
        pong = ws.receive_json()
        assert pong["channel"] == "pong"

    # Confirm Month 3 & Month 4 routes remain intact
    assert m5_client.get("/health").status_code == 200
    assert m5_client.get("/api/v1/explanations/SYN00.NS?top_k=5").status_code == 200
    assert m5_client.get("/api/v1/scanner").status_code == 200
