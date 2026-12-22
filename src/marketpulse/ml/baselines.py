"""Baselines: the simple guesses a real model must beat to deserve any trust.

Both classes share one interface:  fit(df) -> self ;  predict_proba(df) -> array (n, 3).
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from marketpulse.ml.config import DOWN, N_CLASSES, SIDEWAYS, UP


class MajorityBaseline:
    """Always predicts the class frequencies seen in training (e.g. 31% / 38% / 31%).
    Its accuracy equals the share of the most common class."""

    def fit(self, df: pd.DataFrame) -> "MajorityBaseline":
        counts = np.bincount(df["label"].to_numpy().astype(int), minlength=N_CLASSES)
        self.prior_ = counts / counts.sum()
        return self

    def predict_proba(self, df: pd.DataFrame) -> np.ndarray:
        return np.tile(self.prior_, (len(df), 1))


def last_move_class(ret_1: pd.Series, threshold: pd.Series) -> np.ndarray:
    """Classify TODAY's move with the same rule used for labels (up / down / sideways)."""
    r, t = ret_1.to_numpy(), threshold.to_numpy()
    return np.select([r > t, r < -t], [UP, DOWN], default=SIDEWAYS)


class LastMoveBaseline:
    """Predicts tomorrow from today's move: learns P(tomorrow's class | today's class)
    from training data (with +1 smoothing). Captures simple momentum or mean reversion;
    if a complex model cannot beat it, the complexity is not paying off."""

    def fit(self, df: pd.DataFrame) -> "LastMoveBaseline":
        today = last_move_class(df["ret_1"], df["threshold"])
        y = df["label"].to_numpy().astype(int)
        table = np.ones((N_CLASSES, N_CLASSES))
        for t, yy in zip(today, y):
            table[t, yy] += 1
        self.table_ = table / table.sum(axis=1, keepdims=True)
        return self

    def predict_proba(self, df: pd.DataFrame) -> np.ndarray:
        today = last_move_class(df["ret_1"], df["threshold"])
        return self.table_[today]
