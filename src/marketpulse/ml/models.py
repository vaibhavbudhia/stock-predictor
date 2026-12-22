"""The machine-learning models (blueprint: Random Forest first, then XGBoost)."""
from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from xgboost import XGBClassifier

from marketpulse.ml.config import N_CLASSES

MODEL_NAMES = ("random_forest", "xgboost")


def make_model(name: str, seed: int = 42, fast: bool = False):
    """Build an untrained model with deliberately cautious settings.

    Financial data is mostly noise, so both models are restricted (shallow trees,
    large leaves, row/column sampling, regularisation) to stop them memorising noise.
    fast=True shrinks them for quick tests.
    """
    if name == "random_forest":
        return RandomForestClassifier(
            n_estimators=60 if fast else 300, min_samples_leaf=25, max_features="sqrt",
            n_jobs=-1, random_state=seed)
    if name == "xgboost":
        return XGBClassifier(
            n_estimators=120 if fast else 600, learning_rate=0.03, max_depth=3,
            subsample=0.8, colsample_bytree=0.8, min_child_weight=20, reg_lambda=5.0,
            objective="multi:softprob", eval_metric="mlogloss", tree_method="hist",
            n_jobs=-1, random_state=seed, early_stopping_rounds=40)
    raise ValueError(f"unknown model: {name}")


def fit_model(name: str, model, X_fit, y_fit, X_val=None, y_val=None):
    """Train. XGBoost uses the validation set to stop adding trees when it stops
    improving (early stopping); Random Forest ignores it. All 3 classes must be present."""
    present = set(np.unique(y_fit))
    if present != set(range(N_CLASSES)):
        raise ValueError(f"training data is missing classes: {set(range(N_CLASSES)) - present}")
    if name == "xgboost":
        if X_val is not None and len(X_val):
            model.fit(X_fit, y_fit, eval_set=[(X_val, y_val)], verbose=False)
        else:
            model.set_params(early_stopping_rounds=None)
            model.fit(X_fit, y_fit, verbose=False)
    else:
        model.fit(X_fit, y_fit)
    return model


def predict_proba(model, X) -> np.ndarray:
    """Class probabilities as an (n, 3) array with columns [down, sideways, up]."""
    proba = model.predict_proba(X)
    out = np.zeros((len(proba), N_CLASSES))
    out[:, np.asarray(model.classes_, dtype=int)] = proba
    return out


def feature_importance(model, feature_cols) -> pd.Series:
    """Built-in importance scores, biggest first (a rough guide, not a causal explanation)."""
    s = pd.Series(model.feature_importances_, index=list(feature_cols))
    return s.sort_values(ascending=False)
