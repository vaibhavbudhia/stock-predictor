"""Join features and labels into the one table every later step consumes."""
from __future__ import annotations

import hashlib

import numpy as np
import pandas as pd

from marketpulse.ml.config import LabelConfig
from marketpulse.ml.features import FEATURE_COLUMNS, build_features
from marketpulse.ml.labels import make_labels


def build_dataset(prices: pd.DataFrame, label_cfg: LabelConfig | None = None,
                  keep_unlabeled: bool = False) -> pd.DataFrame:
    """Features + labels, one row per (stock, date), sorted by date then symbol.

    Columns: symbol, date, <FEATURE_COLUMNS>, fwd_ret, threshold, label.
    Rows with any missing feature (not enough history) are always dropped.
    Rows whose label is unknown (the latest days) are dropped unless
    keep_unlabeled=True, which is how live inference rows are obtained.
    """
    label_cfg = label_cfg or LabelConfig()
    feats = build_features(prices)
    labs = make_labels(prices, label_cfg)
    ds = feats.merge(labs, on=["symbol", "date"], how="inner")
    ds = ds.replace([np.inf, -np.inf], np.nan)
    needed = FEATURE_COLUMNS if keep_unlabeled else FEATURE_COLUMNS + ["label"]
    ds = ds.dropna(subset=needed)
    if not keep_unlabeled:
        ds["label"] = ds["label"].astype(int)
    return ds.sort_values(["date", "symbol"]).reset_index(drop=True)


def build_inference_frame(prices: pd.DataFrame) -> pd.DataFrame:
    """The most recent usable row per stock (features only), for predicting tomorrow."""
    ds = build_dataset(prices, keep_unlabeled=True)
    return ds.sort_values("date").groupby("symbol", sort=True).tail(1).reset_index(drop=True)


def fingerprint(df: pd.DataFrame) -> str:
    """Short hash of a table's contents. Saved with every model so the exact data
    it was trained on can be recognised later."""
    h = pd.util.hash_pandas_object(df.reset_index(drop=True), index=False).to_numpy()
    return hashlib.sha256(h.tobytes()).hexdigest()[:16]
