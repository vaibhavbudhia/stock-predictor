"""Feature engineering: turn raw prices into the "clues" the model sees.

GOLDEN RULE (no look-ahead): a feature stamped with date t may use ONLY data
from day t and earlier. Every calculation below is a backward-looking window
(pct_change(n), rolling(n), ewm), never a forward shift. tests/test_ml_features.py
proves it by recomputing on truncated data and checking nothing changes.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

FEATURE_COLUMNS = [
    # --- the stock's own recent moves
    "ret_1", "ret_2", "ret_3", "ret_5", "ret_10", "ret_20",
    # --- where the price sits relative to its moving averages
    "sma_ratio_5", "sma_ratio_20", "sma_ratio_50",
    # --- momentum indicators
    "rsi_14", "macd_hist_pct",
    # --- volatility and the size of the day's range
    "vol_20", "atr_pct_14", "range_pct", "gap_pct",
    # --- trading activity and position in the recent range
    "vol_ratio_20", "dist_high_60",
    # --- market context, built from all stocks on the same date
    "mkt_ret_1", "mkt_ret_5", "mkt_vol_20", "breadth_1", "rel_ret_5",
]


def rsi(close: pd.Series, window: int = 14) -> pd.Series:
    """Relative Strength Index (Wilder). 0-100; high = recent gains dominate."""
    delta = close.diff()
    gain = delta.clip(lower=0.0)
    loss = -delta.clip(upper=0.0)
    avg_gain = gain.ewm(alpha=1 / window, adjust=False, min_periods=window).mean()
    avg_loss = loss.ewm(alpha=1 / window, adjust=False, min_periods=window).mean()
    rs = avg_gain / avg_loss
    return 100.0 - 100.0 / (1.0 + rs)


def macd_hist_pct(close: pd.Series, fast: int = 12, slow: int = 26, signal: int = 9) -> pd.Series:
    """MACD histogram as a fraction of price (so it is comparable across stocks)."""
    ema_fast = close.ewm(span=fast, adjust=False, min_periods=fast).mean()
    ema_slow = close.ewm(span=slow, adjust=False, min_periods=slow).mean()
    macd = ema_fast - ema_slow
    sig = macd.ewm(span=signal, adjust=False, min_periods=signal).mean()
    return (macd - sig) / close


def atr_pct(high: pd.Series, low: pd.Series, close: pd.Series, window: int = 14) -> pd.Series:
    """Average True Range as a fraction of price: typical size of a day's swing."""
    prev_close = close.shift(1)
    true_range = pd.concat([high - low, (high - prev_close).abs(),
                            (low - prev_close).abs()], axis=1).max(axis=1)
    atr = true_range.ewm(alpha=1 / window, adjust=False, min_periods=window).mean()
    return atr / close


def compute_symbol_features(g: pd.DataFrame) -> pd.DataFrame:
    """Features that depend only on ONE stock's own history. `g` must be sorted by date."""
    g = g.reset_index(drop=True)
    o, h, l, c, v = g["open"], g["high"], g["low"], g["close"], g["volume"]
    r1 = c.pct_change()
    out = pd.DataFrame({"symbol": g["symbol"], "date": g["date"]})
    for n in (1, 2, 3, 5, 10, 20):
        out[f"ret_{n}"] = c.pct_change(n)
    for n in (5, 20, 50):
        out[f"sma_ratio_{n}"] = c / c.rolling(n).mean() - 1.0
    out["rsi_14"] = rsi(c)
    out["macd_hist_pct"] = macd_hist_pct(c)
    out["vol_20"] = r1.rolling(20).std()
    out["atr_pct_14"] = atr_pct(h, l, c)
    out["range_pct"] = (h - l) / c
    out["gap_pct"] = o / c.shift(1) - 1.0
    out["vol_ratio_20"] = v / v.rolling(20).mean()
    out["dist_high_60"] = c / h.rolling(60).max() - 1.0
    return out


def add_market_context(feat: pd.DataFrame) -> pd.DataFrame:
    """Add features built across stocks on the SAME date (never future dates).

    mkt_ret_1/5  average 1-day and 5-day return of all stocks on that date
    mkt_vol_20   20-day volatility of that average return (the market's mood)
    breadth_1    share of stocks that rose that day
    rel_ret_5    this stock's 5-day return minus the market's
    NOTE: with only one stock the "market" is that stock itself; use >= 5 stocks.
    """
    feat = feat.copy()
    by_date = feat.groupby("date")
    mkt = pd.DataFrame({
        "mkt_ret_1": by_date["ret_1"].mean(),
        "mkt_ret_5": by_date["ret_5"].mean(),
    })
    up = (feat["ret_1"] > 0).astype(float).where(feat["ret_1"].notna())
    mkt["breadth_1"] = up.groupby(feat["date"]).mean()
    mkt["mkt_vol_20"] = mkt["mkt_ret_1"].rolling(20).std()
    feat = feat.merge(mkt, left_on="date", right_index=True, how="left")
    feat["rel_ret_5"] = feat["ret_5"] - feat["mkt_ret_5"]
    return feat


def build_features(prices: pd.DataFrame) -> pd.DataFrame:
    """Public entry point: long price table in, long feature table out.

    Output columns: symbol, date, then every name in FEATURE_COLUMNS. Early rows
    (not enough history for a 50-day average, etc.) contain NaN and are dropped
    later by dataset.build_dataset.
    """
    parts = []
    for _, g in prices.sort_values(["symbol", "date"]).groupby("symbol", sort=True):
        parts.append(compute_symbol_features(g))
    feat = pd.concat(parts, ignore_index=True)
    feat = add_market_context(feat)
    feat = feat.replace([np.inf, -np.inf], np.nan)
    return feat[["symbol", "date"] + FEATURE_COLUMNS]
