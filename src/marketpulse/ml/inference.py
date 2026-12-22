"""Turn a saved model plus fresh features into the prediction fields from the blueprint's
output contract (direction probabilities, signal, model version). Month 3 builds the API
and the prediction log on top of this."""
from __future__ import annotations

import numpy as np
import pandas as pd

from marketpulse.ml.config import CLASS_NAMES, DEFAULT_ABSTAIN_THRESHOLD
from marketpulse.ml.models import predict_proba

SIGNAL_NAMES = {"down": "Bearish", "sideways": "Neutral", "up": "Bullish"}


def to_signal(proba: np.ndarray, abstain_threshold: float = DEFAULT_ABSTAIN_THRESHOLD) -> list:
    """Bullish / Bearish / Neutral from the most likely class, or 'No-signal' when the top
    probability is below the abstain threshold (the model refuses to guess)."""
    top, best = proba.max(axis=1), proba.argmax(axis=1)
    return [SIGNAL_NAMES[CLASS_NAMES[b]] if t >= abstain_threshold else "No-signal"
            for t, b in zip(top, best)]


def predict_with_bundle(bundle: dict, rows: pd.DataFrame,
                        abstain_threshold: float = DEFAULT_ABSTAIN_THRESHOLD) -> pd.DataFrame:
    """Predict for feature rows. `rows` needs symbol, date and the feature columns."""
    meta = bundle["metadata"]
    X = rows[meta["feature_columns"]]
    proba = bundle["calibrator"].transform(predict_proba(bundle["model"], X))
    out = rows[["symbol", "date"]].reset_index(drop=True).copy()
    for j, c in enumerate(CLASS_NAMES):
        out[f"p_{c}"] = proba[:, j]
    out["signal"] = to_signal(proba, abstain_threshold)
    out["model_version"] = f"{meta['model_name']}:{meta['version']}"
    return out
