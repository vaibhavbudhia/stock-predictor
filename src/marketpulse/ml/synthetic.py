"""Synthetic price generator.

PURPOSE: testing the machinery only. Nothing produced here is market data and no
result on it says anything about real stocks. It exists so the pipeline can be
checked in two ways:
  * signal = 0   -> pure random walk: the pipeline must find NO edge.
  * signal > 0   -> a planted mean-reversion effect: the pipeline must FIND it.
If both behave correctly, the pipeline is trustworthy enough to point at real data.
"""
from __future__ import annotations

import numpy as np
import pandas as pd


def make_synthetic_prices(n_symbols: int = 6, n_days: int = 1000, seed: int = 0,
                          signal: float = 0.0, start: str = "2020-01-01") -> pd.DataFrame:
    """Return long-format daily prices: symbol, date, open, high, low, close, volume.

    signal: strength of a planted next-day mean reversion. Each day's return gets
            an extra term of  -signal * (previous day's return).  0 = no effect.
    """
    rng = np.random.default_rng(seed)
    dates = pd.bdate_range(start, periods=n_days)

    # A slowly switching volatility regime shared by all stocks (calm / normal / wild).
    regime = np.empty(n_days, dtype=int)
    regime[0] = 1
    for t in range(1, n_days):
        regime[t] = regime[t - 1] if rng.random() > 0.02 else rng.integers(0, 3)
    sigma_mkt = np.array([0.005, 0.008, 0.015])[regime]
    market = rng.normal(0.0, sigma_mkt)

    frames = []
    for i in range(n_symbols):
        beta = rng.uniform(0.7, 1.3)
        idio = rng.normal(0.0, 0.012, n_days)
        r = beta * market + idio
        if signal:
            for t in range(1, n_days):
                r[t] += -signal * r[t - 1]
        close = 100.0 * np.exp(np.cumsum(r))
        prev_close = np.concatenate([[100.0], close[:-1]])
        open_ = prev_close * (1 + rng.normal(0, 0.004, n_days))
        high = np.maximum(open_, close) * (1 + np.abs(rng.normal(0, 0.004, n_days)))
        low = np.minimum(open_, close) * (1 - np.abs(rng.normal(0, 0.004, n_days)))
        volume = (1e6 * np.exp(rng.normal(0, 0.3, n_days)) * (1 + 20 * np.abs(r))).astype(np.int64)
        frames.append(pd.DataFrame({
            "symbol": f"SYN{i:02d}.NS", "date": dates, "open": open_, "high": high,
            "low": low, "close": close, "volume": volume}))
    return pd.concat(frames, ignore_index=True)
