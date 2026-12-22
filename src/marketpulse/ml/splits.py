"""Chronological splitting. Time-series data must NEVER be shuffled: the model may
only ever be tested on days that come after everything it trained on.

PURGING: a label at date i looks `horizon` days into the future. A training row whose
label window reaches into the next period would let the test data leak into training,
so the last `horizon` dates of each period are removed (purged).
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
import pandas as pd

from marketpulse.ml.config import SplitConfig


@dataclass
class Split:
    train: pd.DataFrame
    val: pd.DataFrame
    test: pd.DataFrame
    info: dict = field(default_factory=dict)

    def describe(self) -> str:
        i = self.info
        return (f"train {i['train_start']}..{i['train_end']} ({len(self.train)} rows) | "
                f"val {i['val_start']}..{i['val_end']} ({len(self.val)} rows) | "
                f"test {i['test_start']}..{i['test_end']} ({len(self.test)} rows)")


def unique_dates(df: pd.DataFrame) -> np.ndarray:
    """Sorted array of the distinct dates in a table."""
    return np.sort(df["date"].drop_duplicates().to_numpy())


def chronological_split(df: pd.DataFrame, cfg: SplitConfig | None = None, horizon: int = 1) -> Split:
    """Split by DATE into train / validation / test, oldest to newest, with purging."""
    cfg = cfg or SplitConfig()
    dates = unique_dates(df)
    n = len(dates)
    n_train = int(n * cfg.train_frac)
    n_val = int(n * cfg.val_frac)
    if n_train - horizon < 1 or n_val - horizon < 1 or n - n_train - n_val < 1:
        raise ValueError("not enough dates to split")
    train_d = dates[: n_train - horizon]
    val_d = dates[n_train: n_train + n_val - horizon]
    test_d = dates[n_train + n_val:]
    pick = lambda ds_: df[df["date"].isin(ds_)].reset_index(drop=True)
    day = lambda d: str(pd.Timestamp(d).date())
    info = {"train_start": day(train_d[0]), "train_end": day(train_d[-1]),
            "val_start": day(val_d[0]), "val_end": day(val_d[-1]),
            "test_start": day(test_d[0]), "test_end": day(test_d[-1]),
            "purge_days": horizon, "n_dates": n}
    return Split(pick(train_d), pick(val_d), pick(test_d), info)


def walk_forward_folds(dates: np.ndarray, initial_train: int, test_size: int, step: int,
                       purge: int = 1, min_last_fold: int = 21) -> list:
    """Expanding-window folds: list of (train_dates, test_dates).

    Fold k trains on everything from the start up to a purge gap before its test
    window, then tests on the next `test_size` dates. The window then moves `step`
    dates forward. Every date is tested at most once, always after the training data.
    """
    folds = []
    n = len(dates)
    start = initial_train
    while start < n:
        end = min(start + test_size, n)
        if end - start < test_size and end - start < min_last_fold:
            break
        folds.append((dates[: start - purge], dates[start:end]))
        start += step
    return folds
