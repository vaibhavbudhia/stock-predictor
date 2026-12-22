"""Honest evaluation: metrics, calibration checks, abstention, regimes and a
statistical test of whether any apparent edge could be luck.

Conventions: y is an int array of true classes (0/1/2); proba is an (n, 3) array whose
columns are [down, sideways, up].
"""
from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.metrics import (balanced_accuracy_score, confusion_matrix,
                             precision_recall_fscore_support)

from marketpulse.ml.config import CLASS_NAMES, N_CLASSES

_EPS = 1e-12


def row_log_loss(y: np.ndarray, proba: np.ndarray) -> np.ndarray:
    """Per-row penalty -log(probability given to the true class). Lower is better."""
    y = np.asarray(y).astype(int)
    return -np.log(np.clip(proba[np.arange(len(y)), y], _EPS, 1.0))


def multiclass_brier(y: np.ndarray, proba: np.ndarray) -> float:
    """Mean squared distance between the probability vector and the true one-hot answer."""
    onehot = np.eye(N_CLASSES)[np.asarray(y).astype(int)]
    return float(np.mean(np.sum((proba - onehot) ** 2, axis=1)))


def classification_metrics(y: np.ndarray, proba: np.ndarray) -> dict:
    """The standard scorecard for one set of predictions."""
    y = np.asarray(y).astype(int)
    pred = proba.argmax(axis=1)
    p, r, f, _ = precision_recall_fscore_support(y, pred, labels=list(range(N_CLASSES)), zero_division=0)
    return {
        "n": int(len(y)),
        "accuracy": float((pred == y).mean()),
        "balanced_accuracy": float(balanced_accuracy_score(y, pred)),
        "macro_f1": float(np.mean(f)),
        "log_loss": float(row_log_loss(y, proba).mean()),
        "brier": multiclass_brier(y, proba),
        "ece": expected_calibration_error(y, proba),
        "per_class": {CLASS_NAMES[k]: {"precision": float(p[k]), "recall": float(r[k]), "f1": float(f[k])}
                      for k in range(N_CLASSES)},
        "confusion_matrix": confusion_matrix(y, pred, labels=list(range(N_CLASSES))).tolist(),
    }


def expected_calibration_error(y: np.ndarray, proba: np.ndarray, n_bins: int = 10) -> float:
    """Average gap between confidence and actual hit rate, over confidence bins (0 = perfect)."""
    y = np.asarray(y).astype(int)
    conf = proba.max(axis=1)
    correct = (proba.argmax(axis=1) == y).astype(float)
    edges = np.linspace(0, 1, n_bins + 1)
    idx = np.clip(np.digitize(conf, edges[1:-1]), 0, n_bins - 1)
    ece = 0.0
    for b in range(n_bins):
        m = idx == b
        if m.any():
            ece += m.mean() * abs(correct[m].mean() - conf[m].mean())
    return float(ece)


def reliability_table(y: np.ndarray, proba: np.ndarray, cls: int, n_bins: int = 10) -> pd.DataFrame:
    """For one class: in each probability bin, the average predicted probability vs how
    often that class really happened. A calibrated model has the two columns close."""
    y = np.asarray(y).astype(int)
    p = proba[:, cls]
    edges = np.linspace(0, 1, n_bins + 1)
    idx = np.clip(np.digitize(p, edges[1:-1]), 0, n_bins - 1)
    rows = []
    for b in range(n_bins):
        m = idx == b
        if m.any():
            rows.append({"bin": f"{edges[b]:.1f}-{edges[b+1]:.1f}", "n": int(m.sum()),
                         "mean_predicted": float(p[m].mean()), "observed": float((y[m] == cls).mean())})
    return pd.DataFrame(rows)


def abstention_table(y: np.ndarray, proba: np.ndarray,
                     thresholds=(0.0, 0.40, 0.45, 0.50, 0.55, 0.60)) -> pd.DataFrame:
    """If the model only speaks when its top probability >= t: how often does it speak
    (coverage) and how accurate is it when it does? Useful accuracy should rise with t."""
    y = np.asarray(y).astype(int)
    conf, pred = proba.max(axis=1), proba.argmax(axis=1)
    rows = []
    for t in thresholds:
        m = conf >= t
        rows.append({"threshold": t, "coverage": float(m.mean()), "n": int(m.sum()),
                     "accuracy": float((pred[m] == y[m]).mean()) if m.any() else float("nan")})
    return pd.DataFrame(rows)


def signal_returns(fwd_ret: np.ndarray, proba: np.ndarray) -> pd.DataFrame:
    """Average realised next-day return after each predicted class (BEFORE any costs).
    If 'up' calls are not followed by better returns than 'down' calls, the signal has no
    economic value even if accuracy looks fine."""
    pred = proba.argmax(axis=1)
    fwd = np.asarray(fwd_ret, dtype=float)
    rows = [{"predicted": CLASS_NAMES[k], "n": int((pred == k).sum()),
             "mean_fwd_ret": float(fwd[pred == k].mean()) if (pred == k).any() else float("nan")}
            for k in range(N_CLASSES)]
    rows.append({"predicted": "ALL", "n": int(len(fwd)), "mean_fwd_ret": float(fwd.mean())})
    return pd.DataFrame(rows)


def add_regime(df: pd.DataFrame, col: str = "mkt_vol_20") -> pd.Series:
    """Label each row calm / normal / volatile by terciles of the market volatility feature."""
    q1, q2 = df[col].quantile([1 / 3, 2 / 3])
    return pd.Series(np.select([df[col] <= q1, df[col] <= q2], ["calm", "normal"], default="volatile"),
                     index=df.index)


def paired_block_bootstrap(diff, dates, block: int = 5, n_boot: int = 2000, seed: int = 0) -> dict:
    """Is an average improvement real or luck?

    `diff` is a per-row improvement of the model over the baseline (e.g. correct_model -
    correct_baseline, or baseline_log_loss - model_log_loss), `dates` the row dates.
    Rows are first averaged per date (stocks on one day are not independent), then the
    daily series is resampled in blocks of consecutive days (days are not independent
    either) to build a 95% confidence interval for the mean. If the interval's lower end
    is above 0 the improvement is unlikely to be luck.
    """
    s = pd.Series(np.asarray(diff, dtype=float)).groupby(np.asarray(dates)).mean().sort_index().to_numpy()
    n = len(s)
    rng = np.random.default_rng(seed)
    n_blocks = int(np.ceil(n / block))
    starts = rng.integers(0, n, size=(n_boot, n_blocks))
    idx = ((starts[:, :, None] + np.arange(block)[None, None, :]) % n).reshape(n_boot, -1)[:, :n]
    means = s[idx].mean(axis=1)
    return {"mean": float(s.mean()), "ci_low": float(np.percentile(means, 2.5)),
            "ci_high": float(np.percentile(means, 97.5)),
            "p_one_sided": float((means <= 0).mean()), "n_days": int(n), "block": block}
