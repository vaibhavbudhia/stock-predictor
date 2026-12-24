import pytest
from fastapi.testclient import TestClient

from marketpulse.api.m4_app import create_app
from marketpulse.ml.synthetic import make_synthetic_prices
from marketpulse.ml.train import run_pipeline, save_artifacts
from marketpulse.services.predictor import MarketPulseService
from marketpulse.services.store import InMemoryPredictionStore


@pytest.fixture(scope="module")
def m4_client(tmp_path_factory):
    tmp_path = tmp_path_factory.mktemp("m4_api")
    prices = make_synthetic_prices(n_symbols=5, n_days=700, seed=11, signal=0.0)
    result = run_pipeline(prices, fast=True, n_boot=100, models=("xgboost", "random_forest"))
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
    return TestClient(create_app(svc))


def test_explanation_xgboost_native_treeshap(m4_client):
    res = m4_client.get("/api/v1/explanations/SYN00.NS?model=xgboost&top_k=8")
    assert res.status_code == 200
    body = res.json()
    assert body["instrument_id"] == "SYN00.NS"
    assert body["method"] == "xgboost_treeshap"
    assert len(body["contributions"]) == 8
    assert "NOT why the stock market actually moved" in body["caveat"]


def test_explanation_random_forest_fallback(m4_client):
    res = m4_client.get("/api/v1/explanations/SYN00.NS?model=random_forest&target_class=up&top_k=5")
    assert res.status_code == 200
    body = res.json()
    assert body["explained_class"] == "up"
    assert body["method"] in ("shap_tree", "local_perturbation")
    assert len(body["contributions"]) == 5


def test_cors_and_error_handling(m4_client):
    pre = m4_client.options(
        "/api/v1/scanner",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert pre.status_code == 200
    assert pre.headers.get("access-control-allow-origin") == "http://localhost:5173"

    missing = m4_client.get("/api/v1/explanations/NOPE.NS")
    assert missing.status_code == 404

    bad_cls = m4_client.get("/api/v1/explanations/SYN00.NS?target_class=invalid")
    assert bad_cls.status_code == 400
