import json

import numpy as np
import pandas as pd
import pytest

from marketpulse.ml.baselines import LastMoveBaseline, MajorityBaseline
from marketpulse.ml.calibration import ProbabilityCalibrator
from marketpulse.ml.config import DEFAULT_ABSTAIN_THRESHOLD
from marketpulse.ml.evaluate import (abstention_table, add_regime, classification_metrics,
                                     expected_calibration_error, paired_block_bootstrap,
                                     reliability_table, row_log_loss, signal_returns)
from marketpulse.ml.inference import predict_with_bundle, to_signal
from marketpulse.ml.models import fit_model, make_model, predict_proba
from marketpulse.ml.registry import (latest_version_path, list_versions, load_model_bundle,
                                     save_model_bundle)


def test_majority_baseline():
    df = pd.DataFrame({"label": [0, 1, 1, 1, 2]})
    p = MajorityBaseline().fit(df).predict_proba(df)
    assert p.shape == (5, 3) and np.allclose(p.sum(axis=1), 1) and np.allclose(p[0], [0.2, 0.6, 0.2])


def test_last_move_baseline_learns_reversal():
    n = 300
    ret = np.tile([0.02, -0.02], n // 2)                     # alternating big up / big down days
    label = np.where(ret > 0, 0, 2)                           # after up comes down and vice versa
    df = pd.DataFrame({"ret_1": ret, "threshold": 0.005, "label": label})
    p = LastMoveBaseline().fit(df).predict_proba(df)
    assert (p.argmax(axis=1) == label).mean() > 0.95 and np.allclose(p.sum(axis=1), 1)


def test_calibrator_improves_overconfident_probabilities():
    rng = np.random.default_rng(0)
    n = 6000
    true_p = rng.dirichlet([2, 2, 2], size=n)
    y = np.array([rng.choice(3, p=p) for p in true_p])
    over = true_p ** 2.5
    over /= over.sum(axis=1, keepdims=True)                   # deliberately over-confident
    cal = ProbabilityCalibrator("sigmoid").fit(over[:3000], y[:3000])
    out = cal.transform(over[3000:])
    assert np.allclose(out.sum(axis=1), 1)
    assert expected_calibration_error(y[3000:], out) < expected_calibration_error(y[3000:], over[3000:])


def test_calibrator_is_identity_when_data_too_small():
    p = np.array([[0.5, 0.3, 0.2]] * 10)
    cal = ProbabilityCalibrator(min_samples=300).fit(p, np.zeros(10, dtype=int))
    assert cal.is_identity_ and np.allclose(cal.transform(p), p)


def test_isotonic_calibrator_runs():
    rng = np.random.default_rng(1)
    p = rng.dirichlet([1, 1, 1], size=600)
    y = rng.integers(0, 3, 600)
    out = ProbabilityCalibrator("isotonic").fit(p, y).transform(p)
    assert np.allclose(out.sum(axis=1), 1) and (out > 0).all()


def test_perfect_predictions_score_perfectly():
    y = np.array([0, 1, 2, 1, 0, 2])
    proba = np.eye(3)[y] * 0.999 + 0.0005
    m = classification_metrics(y, proba)
    assert m["accuracy"] == 1.0 and m["macro_f1"] == 1.0 and m["log_loss"] < 0.01


def test_log_loss_of_uniform_guess():
    y = np.array([0, 1, 2])
    assert np.isclose(row_log_loss(y, np.full((3, 3), 1 / 3)).mean(), np.log(3))


def test_abstention_coverage_shrinks_with_threshold():
    rng = np.random.default_rng(2)
    p = rng.dirichlet([1, 1, 1], size=500)
    t = abstention_table(rng.integers(0, 3, 500), p)
    assert (t["coverage"].diff().dropna() <= 1e-12).all() and t["coverage"].iloc[0] == 1.0


def test_reliability_and_signal_tables():
    rng = np.random.default_rng(3)
    p = rng.dirichlet([1, 1, 1], size=400)
    y = rng.integers(0, 3, 400)
    assert {"mean_predicted", "observed", "n"} <= set(reliability_table(y, p, 2).columns)
    s = signal_returns(rng.normal(0, 0.01, 400), p)
    assert list(s["predicted"]) == ["down", "sideways", "up", "ALL"]


def test_regimes_split_into_terciles():
    df = pd.DataFrame({"mkt_vol_20": np.arange(300, dtype=float)})
    assert add_regime(df).value_counts().to_dict() == {"calm": 100, "normal": 100, "volatile": 100}


def test_bootstrap_detects_real_gain_and_rarely_fires_on_noise():
    dates = np.repeat(pd.bdate_range("2023-01-02", periods=200), 3)
    rng = np.random.default_rng(5)
    real = paired_block_bootstrap(rng.normal(0.05, 0.1, len(dates)), dates, n_boot=500)
    assert real["ci_low"] > 0                                    # a real gain is detected
    false_alarms = 0
    for k in range(40):                                          # zero-mean noise, many trials
        r = paired_block_bootstrap(rng.normal(0.0, 0.1, len(dates)), dates, n_boot=300, seed=k)
        false_alarms += (r["ci_low"] > 0) or (r["ci_high"] < 0)
    assert false_alarms <= 8                                     # about 5% expected, 20% allowed


def test_models_fit_and_return_aligned_probabilities():
    rng = np.random.default_rng(6)
    X = pd.DataFrame(rng.normal(size=(400, 5)), columns=list("abcde"))
    y = rng.integers(0, 3, 400)
    for name in ("random_forest", "xgboost"):
        m = fit_model(name, make_model(name, fast=True), X[:300], y[:300], X[300:], y[300:])
        p = predict_proba(m, X[300:])
        assert p.shape == (100, 3) and np.allclose(p.sum(axis=1), 1, atol=1e-5)


def test_fit_model_rejects_missing_class():
    X = pd.DataFrame(np.random.default_rng(0).normal(size=(50, 2)), columns=["a", "b"])
    with pytest.raises(ValueError):
        fit_model("random_forest", make_model("random_forest", fast=True), X, np.array([0, 1] * 25))


def test_signal_rules():
    p = np.array([[0.70, 0.20, 0.10], [0.10, 0.20, 0.70], [0.10, 0.70, 0.20], [0.34, 0.33, 0.33]])
    assert to_signal(p, 0.45) == ["Bearish", "Bullish", "Neutral", "No-signal"]
    assert DEFAULT_ABSTAIN_THRESHOLD == 0.45


def test_registry_roundtrip_and_inference(tmp_path):
    rng = np.random.default_rng(7)
    X = pd.DataFrame(rng.normal(size=(400, 3)), columns=["f1", "f2", "f3"])
    y = rng.integers(0, 3, 400)
    model = fit_model("random_forest", make_model("random_forest", fast=True), X, y)
    cal = ProbabilityCalibrator().fit(predict_proba(model, X), y)
    folder = save_model_bundle("random_forest", "v1", model, cal, X.columns, {"verdict": "test"}, tmp_path)
    assert list_versions("random_forest", tmp_path) == ["v1"] and latest_version_path("random_forest", tmp_path) == folder
    bundle = load_model_bundle(folder)
    assert bundle["metadata"]["feature_columns"] == ["f1", "f2", "f3"]
    json.dumps(bundle["metadata"])
    rows = X.head(5).assign(symbol="A.NS", date=pd.Timestamp("2026-01-05"))
    out = predict_with_bundle(bundle, rows)
    assert np.allclose(out[["p_down", "p_sideways", "p_up"]].sum(axis=1), 1)
    assert set(out["signal"]) <= {"Bullish", "Bearish", "Neutral", "No-signal"}
    assert out["model_version"].iloc[0] == "random_forest:v1"
