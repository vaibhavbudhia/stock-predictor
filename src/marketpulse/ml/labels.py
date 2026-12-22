"""Labels: what the model is trained to predict.

For each stock and day t the label describes the move from today's close to the
close `horizon` trading days later:
    up       if forward return >  +threshold
    down     if forward return <  -threshold
    sideways otherwise (a move too small to matter)
The threshold is measured with PAST volatility only, so it is known at time t.
(The forward return itself is of course "future" -- that is the point of a label;
it must never appear among the features.)
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from marketpulse.ml.config import CLASS_NAMES, DOWN, SIDEWAYS, UP, LabelConfig


def label_threshold(close: pd.Series, cfg: LabelConfig) -> pd.Series:
    """Threshold per day. Fixed mode: constant. Vol-scaled mode: multiplier x recent
    daily volatility x sqrt(horizon), never below cfg.min_threshold."""
    if cfg.mode == "fixed":
        return pd.Series(cfg.fixed_threshold, index=close.index)
    vol = close.pct_change().rolling(cfg.vol_window).std()
    thr = cfg.vol_multiplier * vol * np.sqrt(cfg.horizon)
    return thr.clip(lower=cfg.min_threshold)


def make_labels(prices: pd.DataFrame, cfg: LabelConfig | None = None) -> pd.DataFrame:
    """Return symbol, date, fwd_ret, threshold, label (0 down / 1 sideways / 2 up).

    The final `horizon` rows of each stock have no future yet, so fwd_ret and label
    are NaN there; the early rows without enough volatility history also have NaN.
    """
    cfg = cfg or LabelConfig()
    parts = []
    for sym, g in prices.sort_values(["symbol", "date"]).groupby("symbol", sort=True):
        c = g["close"].reset_index(drop=True)
        fwd = c.shift(-cfg.horizon) / c - 1.0
        thr = label_threshold(c, cfg)
        valid = fwd.notna() & thr.notna()
        label = np.select([fwd > thr, fwd < -thr], [UP, DOWN], default=SIDEWAYS).astype(float)
        label[~valid.to_numpy()] = np.nan
        parts.append(pd.DataFrame({
            "symbol": sym, "date": g["date"].to_numpy(),
            "fwd_ret": fwd.to_numpy(), "threshold": thr.to_numpy(), "label": label}))
    return pd.concat(parts, ignore_index=True)


def class_balance(labels) -> pd.DataFrame:
    """Count and share of each class. The share of the biggest class is the accuracy
    of the laziest possible model ("always guess the most common class")."""
    s = pd.Series(labels).dropna().astype(int)
    counts = s.value_counts().reindex(range(len(CLASS_NAMES)), fill_value=0)
    out = pd.DataFrame({"class": CLASS_NAMES, "count": counts.to_numpy()})
    out["share"] = out["count"] / max(out["count"].sum(), 1)
    return out
