"""Probability calibration.

A model saying "60% up" should be right about 60% of the time. Raw tree-model
probabilities are often over- or under-confident, so a small corrective map is learned
on held-out data (never on the data the model trained on) and applied afterwards.
"""
from __future__ import annotations

import numpy as np
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression

from marketpulse.ml.config import N_CLASSES

_EPS = 1e-6


def _logit(p: np.ndarray) -> np.ndarray:
    p = np.clip(p, _EPS, 1 - _EPS)
    return np.log(p / (1 - p))


class ProbabilityCalibrator:
    """One-vs-rest calibrator for 3 classes.

    method "sigmoid"  (Platt scaling): a 2-parameter S-curve per class; stable with little data.
    method "isotonic": a free-form monotone step function; flexible but can overfit small sets.
    After each class is corrected the 3 numbers are rescaled to sum to 1.
    If there are too few samples, it stays an identity (changes nothing) and says so.
    """

    def __init__(self, method: str = "sigmoid", min_samples: int = 300):
        if method not in ("sigmoid", "isotonic"):
            raise ValueError("method must be 'sigmoid' or 'isotonic'")
        self.method = method
        self.min_samples = min_samples

    def fit(self, proba: np.ndarray, y: np.ndarray) -> "ProbabilityCalibrator":
        y = np.asarray(y).astype(int)
        self.maps_ = [None] * N_CLASSES
        self.is_identity_ = len(y) < self.min_samples
        if self.is_identity_:
            return self
        for k in range(N_CLASSES):
            target = (y == k).astype(int)
            if target.min() == target.max():          # class never / always present: skip
                continue
            if self.method == "sigmoid":
                m = LogisticRegression(C=1e6, max_iter=1000)
                m.fit(_logit(proba[:, [k]]), target)
            else:
                m = IsotonicRegression(y_min=0.0, y_max=1.0, out_of_bounds="clip")
                m.fit(proba[:, k], target)
            self.maps_[k] = m
        return self

    def transform(self, proba: np.ndarray) -> np.ndarray:
        if self.is_identity_:
            return proba.copy()
        out = np.empty_like(proba, dtype=float)
        for k in range(N_CLASSES):
            m = self.maps_[k]
            if m is None:
                out[:, k] = proba[:, k]
            elif self.method == "sigmoid":
                out[:, k] = m.predict_proba(_logit(proba[:, [k]]))[:, 1]
            else:
                out[:, k] = m.predict(proba[:, k])
        out = np.clip(out, _EPS, 1.0)
        return out / out.sum(axis=1, keepdims=True)
