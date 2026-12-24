import pandas as pd
import pytest
from fastapi.testclient import TestClient

from marketpulse.api.app import create_app
from marketpulse.ml.synthetic import make_synthetic_prices
from marketpulse.ml.train import run_pipeline, save_artifacts
from marketpulse.services.backtest import run_backtest, write_backtest_report
from marketpulse.services.config import COST_PRESETS
from marketpulse.services.predictor import MarketPulseService
from marketpulse.services.store import InMemoryPredictionStore


@pytest.fixture(scope="module")
def api_client(tmp_path_factory):
    tmp_path = tmp_path_factory.mktemp("m3_api")
    prices = make_synthetic_prices(n_symbols=5, n_days=700, seed=7, signal=0.0)
    result = run_pipeline(prices, fast=True, n_boot=100, models=("xgboost",))
    models_dir = tmp_path / "models"
    reports_dir = tmp_path / "reports"
    save_artifacts(result, models_dir)

    bt = run_backtest(result["_oos"]["xgboost"], model_name="xgboost", cost_model=COST_PRESETS["india_delivery"])
    bt["run_id"] = "bt_test_001"
    write_backtest_report(bt, reports_dir)

    store = InMemoryPredictionStore()
    svc = MarketPulseService(
        models_dir=models_dir,
        reports_dir=reports_dir,
        store=store,
        price_loader=lambda symbols=None, start=None, end=None: (
            prices[prices["symbol"].isin(symbols)] if symbols else prices
        ),
        quarantine_loader=lambda: {},
        default_model="xgboost",
    )
    return TestClient(create_app(svc)), prices


def test_health_models_data_status(api_client):
    client, _ = api_client
    h = client.get("/health")
    assert h.status_code == 200 and h.json()["models_available"] == 1

    m = client.get("/api/v1/models")
    assert m.status_code == 200 and m.json()["models"][0]["model_name"] == "xgboost"

    ds = client.get("/api/v1/data-status")
    assert ds.status_code == 200 and len(ds.json()["items"]) == 5


def test_scanner_generate_history_resolve_performance_and_backtests(api_client):
    client, _ = api_client

    sc = client.get("/api/v1/scanner?abstain_threshold=0.0&min_margin=0.0&allow_delayed=true")
    assert sc.status_code == 200
    body = sc.json()
    assert body["count"] == 5 and body["logged"] is False
    first_sym = body["items"][0]["instrument_id"]

    one = client.get(f"/api/v1/predictions/{first_sym}?allow_delayed=true")
    assert one.status_code == 200
    assert one.json()["prediction"]["instrument_id"] == first_sym

    # Unsupported intraday timeframe returns 400 clearly
    bad_tf = client.get(f"/api/v1/predictions/{first_sym}?timeframe=5m")
    assert bad_tf.status_code == 400

    # Generate & append to immutable log twice -> second insert adds 0
    gen1 = client.post("/api/v1/predictions/generate", json={"model": "xgboost", "allow_delayed": True})
    assert gen1.status_code == 200 and gen1.json()["inserted_into_log"] == 5
    gen2 = client.post("/api/v1/predictions/generate", json={"model": "xgboost", "allow_delayed": True})
    assert gen2.status_code == 200 and gen2.json()["inserted_into_log"] == 0

    hist = client.get("/api/v1/predictions")
    assert hist.status_code == 200 and hist.json()["count"] == 5

    res = client.post("/api/v1/predictions/resolve")
    assert res.status_code == 200 and res.json()["checked"] == 5

    perf = client.get("/api/v1/performance")
    assert perf.status_code == 200 and perf.json()["total_logged"] == 5

    bts = client.get("/api/v1/backtests")
    assert bts.status_code == 200 and bts.json()["count"] == 1
    bt_detail = client.get("/api/v1/backtests/bt_test_001")
    assert bt_detail.status_code == 200 and bt_detail.json()["model_name"] == "xgboost"


def test_unavailable_db_degrades_gracefully(tmp_path):
    def broken_loader(symbols=None, start=None, end=None):
        raise ConnectionError("Postgres unreachable")

    svc = MarketPulseService(
        models_dir=tmp_path / "models",
        reports_dir=tmp_path / "reports",
        store=InMemoryPredictionStore(),
        price_loader=broken_loader,
    )
    client = TestClient(create_app(svc))
    h = client.get("/health")
    assert h.status_code == 200 and h.json()["status"] == "degraded" and h.json()["database_status"] == "unavailable"
    ds = client.get("/api/v1/data-status")
    assert ds.status_code == 503
