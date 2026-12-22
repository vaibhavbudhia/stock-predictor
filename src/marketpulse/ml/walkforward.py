"""Walk-forward evaluation: the most realistic test available offline.

Imitates real use: train on the past, predict the next quarter, then roll forward and
repeat, always retraining with everything known at that point. Every prediction in the
output is genuinely out-of-sample, and every date is predicted at most once.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from marketpulse.ml.baselines import LastMoveBaseline, MajorityBaseline
from marketpulse.ml.calibration import ProbabilityCalibrator
from marketpulse.ml.config import CLASS_NAMES, WalkForwardConfig
from marketpulse.ml.features import FEATURE_COLUMNS
from marketpulse.ml.models import fit_model, make_model, predict_proba
from marketpulse.ml.splits import unique_dates, walk_forward_folds


def proba_cols(prefix: str) -> list:
    """Column names holding one set of probabilities, e.g. cal_down, cal_sideways, cal_up."""
    return [f"{prefix}_{c}" for c in CLASS_NAMES]


def get_proba(df: pd.DataFrame, prefix: str) -> np.ndarray:
    """Pull one set of probability columns back out as an (n, 3) array."""
    return df[proba_cols(prefix)].to_numpy()


def run_walk_forward(ds: pd.DataFrame, model_name: str, wf: WalkForwardConfig | None = None,
                     horizon: int = 1, seed: int = 42, fast: bool = False,
                     calibration: str = "sigmoid"):
    """Run all folds for one model. Returns (oos, fold_info).

    oos: one row per predicted (stock, date) with columns label, fwd_ret, mkt_vol_20, fold and
         four probability sets: raw_* (model), cal_* (calibrated model), maj_* (majority
         baseline), last_* (last-move baseline).
    Per fold: the training window is split by date into a FIT part (model learns) and a
    CAL part (last 20%: early stopping + calibration), with a purge gap between them.
    """
    wf = wf or WalkForwardConfig()
    dates = unique_dates(ds)
    folds = walk_forward_folds(dates, wf.initial_train_days, wf.test_days, wf.step_days,
                               purge=horizon, min_last_fold=wf.min_last_fold_days)
    if not folds:
        raise ValueError("not enough history for even one walk-forward fold "
                         f"({len(dates)} dates, need > {wf.initial_train_days})")
    pieces, info = [], []
    for k, (train_dates, test_dates) in enumerate(folds):
        n = len(train_dates)
        n_fit = int(n * (1 - wf.cal_frac))
        fit_dates, cal_dates = train_dates[: max(n_fit - horizon, 1)], train_dates[n_fit:]
        train = ds[ds["date"].isin(train_dates)]
        fit = ds[ds["date"].isin(fit_dates)]
        cal = ds[ds["date"].isin(cal_dates)]
        test = ds[ds["date"].isin(test_dates)]

        model = make_model(model_name, seed, fast)
        fit_model(model_name, model, fit[FEATURE_COLUMNS], fit["label"], cal[FEATURE_COLUMNS], cal["label"])
        calibrator = ProbabilityCalibrator(calibration).fit(predict_proba(model, cal[FEATURE_COLUMNS]),
                                                            cal["label"].to_numpy())
        raw = predict_proba(model, test[FEATURE_COLUMNS])
        piece = test[["symbol", "date", "label", "fwd_ret", "mkt_vol_20"]].copy()
        piece["fold"] = k
        sets = {"raw": raw, "cal": calibrator.transform(raw),
                "maj": MajorityBaseline().fit(train).predict_proba(test),
                "last": LastMoveBaseline().fit(train).predict_proba(test)}
        for prefix, arr in sets.items():
            for j, col in enumerate(proba_cols(prefix)):
                piece[col] = arr[:, j]
        pieces.append(piece)
        info.append({"fold": k, "train_start": str(pd.Timestamp(train_dates[0]).date()),
                     "train_end": str(pd.Timestamp(train_dates[-1]).date()),
                     "test_start": str(pd.Timestamp(test_dates[0]).date()),
                     "test_end": str(pd.Timestamp(test_dates[-1]).date()),
                     "n_train": int(len(train)), "n_test": int(len(test)),
                     "calibrated": not calibrator.is_identity_})
    return pd.concat(pieces, ignore_index=True), info
