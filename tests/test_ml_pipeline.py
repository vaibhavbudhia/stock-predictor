from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from marketpulse.ml.data import clean_prices, load_prices_from_csv, load_prices_from_db
from marketpulse.ml.dataset import build_dataset, build_inference_frame, fingerprint
from marketpulse.ml.features import FEATURE_COLUMNS
from marketpulse.ml.inference import predict_with_bundle
from marketpulse.ml.registry import latest_version_path, load_model_bundle
from marketpulse.ml.synthetic import make_synthetic_prices
from marketpulse.ml.train import run_pipeline, save_artifacts
from marketpulse.ml.reporting import format_markdown, to_jsonable, write_reports


@pytest.fixture(scope="module")
def random_result():
    return run_pipeline(make_synthetic_prices(6, 900, seed=3, signal=0.0), fast=True, n_boot=400)


def test_pipeline_finds_no_edge_in_pure_noise(random_result):
    """Honesty check: on a random walk NO model may claim an edge."""
    for verdict in random_result["verdicts"].values():
        assert not verdict.startswith("EDGE")


def test_pipeline_finds_a_planted_edge():
    """Sensitivity check: with a strong planted effect the pipeline must detect it."""
    r = run_pipeline(make_synthetic_prices(6, 900, seed=3, signal=0.5), fast=True, n_boot=400)
    for name, verdict in r["verdicts"].items():
        assert verdict.startswith("EDGE"), (name, verdict)


def test_features_do_not_contain_the_answer():
    ds = build_dataset(make_synthetic_prices(6, 600, seed=8))
    for banned in ("fwd_ret", "label", "threshold"):
        assert banned not in FEATURE_COLUMNS
    corr = ds[FEATURE_COLUMNS].corrwith(ds["fwd_ret"]).abs()
    assert corr.max() < 0.3, corr.sort_values().tail(3)         # a near-perfect link would mean leakage


def test_dataset_is_sorted_and_clean():
    ds = build_dataset(make_synthetic_prices(4, 400, seed=9))
    assert not ds[FEATURE_COLUMNS + ["label"]].isna().any().any()
    assert ds["date"].is_monotonic_increasing and set(ds["label"].unique()) <= {0, 1, 2}
    assert fingerprint(ds) == fingerprint(ds.copy())


def test_inference_frame_is_latest_day_per_stock():
    prices = make_synthetic_prices(4, 300, seed=10)
    latest = build_inference_frame(prices)
    assert len(latest) == 4 and (latest["date"] == prices["date"].max()).all()
    assert latest["label"].isna().all()                          # tomorrow is unknown


def test_report_files_and_model_bundles(random_result, tmp_path):
    paths = write_reports(random_result, tmp_path / "reports")
    assert all(Path(p).exists() for p in paths)
    assert "Verdict" in format_markdown(to_jsonable(random_result))
    save_artifacts(random_result, tmp_path / "models")
    bundle = load_model_bundle(latest_version_path("xgboost", tmp_path / "models"))
    latest = build_inference_frame(make_synthetic_prices(6, 900, seed=3))
    out = predict_with_bundle(bundle, latest)
    assert len(out) == 6 and np.allclose(out[["p_down", "p_sideways", "p_up"]].sum(axis=1), 1)


REAL = Path(__file__).resolve().parents[1] / "data" / "reliance_1d.csv"


@pytest.mark.skipif(not REAL.exists(), reason="data/reliance_1d.csv not present")
def test_real_reliance_csv_end_to_end_features():
    """Real data smoke test: your own Reliance file runs through cleaning, features, labels."""
    prices, rejected = clean_prices(load_prices_from_csv(REAL, symbol="RELIANCE.NS"))
    assert rejected >= 1                                         # the fake 2026-01-15 row
    ds = build_dataset(prices)
    assert len(ds) > 100 and not ds[FEATURE_COLUMNS].isna().any().any()
    assert ds["rsi_14"].between(0, 100).all()


def test_db_loader_builds_expected_sql():
    class FakeCursor:
        def fetchall(self):
            return [("A.NS", pd.Timestamp("2026-01-02").date(), 1.0, 2.0, 0.5, 1.5, 100)]

    class FakeCon:
        def execute(self, sql, params):
            self.sql, self.params = sql, params
            return FakeCursor()

    con = FakeCon()
    df = load_prices_from_db(symbols=["A.NS"], start="2025-01-01", con=con)
    assert "symbol = ANY(%s)" in con.sql and "trade_date >= %s" in con.sql
    assert con.params == [["A.NS"], "2025-01-01"]
    assert list(df.columns) == ["symbol", "date", "open", "high", "low", "close", "volume"]
    assert df["date"].iloc[0] == pd.Timestamp("2026-01-02")
