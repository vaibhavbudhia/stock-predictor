"""Loading and cleaning price data for the modelling code.

Every loader returns the SAME long format, one row per stock per trading day:
    symbol | date (naive datetime, midnight) | open | high | low | close | volume
so the rest of the ml package never needs to know where the data came from.
"""
from __future__ import annotations

import pandas as pd

from marketpulse.validate import clean_daily

REQUIRED = ["symbol", "date", "open", "high", "low", "close", "volume"]
_TITLE = {"date": "Date", "open": "Open", "high": "High", "low": "Low",
          "close": "Close", "volume": "Volume"}
_LOWER = {v: k for k, v in _TITLE.items()}


def load_prices_from_db(symbols=None, start=None, end=None, con=None) -> pd.DataFrame:
    """Read daily prices from the Postgres table `daily_prices` (built in Month 1).

    symbols  optional list of symbols to keep; None = every stock in the table.
    start/end optional inclusive date limits.
    con      an open psycopg connection; if None a new one is opened and closed here.
    """
    close_after = False
    if con is None:
        from marketpulse.db import connect     # imported lazily: tests need no database
        con = connect()
        close_after = True
    sql = ("SELECT symbol, trade_date, open, high, low, close, volume "
           "FROM daily_prices WHERE TRUE")
    params: list = []
    if symbols:
        sql += " AND symbol = ANY(%s)"
        params.append(list(symbols))
    if start:
        sql += " AND trade_date >= %s"
        params.append(start)
    if end:
        sql += " AND trade_date <= %s"
        params.append(end)
    sql += " ORDER BY symbol, trade_date"
    rows = con.execute(sql, params).fetchall()
    if close_after:
        con.close()
    df = pd.DataFrame(rows, columns=["symbol", "date", "open", "high", "low", "close", "volume"])
    df["date"] = pd.to_datetime(df["date"])
    for c in ["open", "high", "low", "close", "volume"]:
        df[c] = pd.to_numeric(df[c], errors="coerce")
    return df


def load_prices_from_csv(path, symbol: str | None = None) -> pd.DataFrame:
    """Read a CSV into the standard long format.

    Accepts two layouts:
      * long format with lower-case columns symbol,date,open,high,low,close,volume;
      * the Yahoo single-stock file your fetch.py writes (Date, Open, High, ...),
        in which case `symbol` must be given (e.g. "RELIANCE.NS").
    """
    raw = pd.read_csv(path)
    lower = {c.lower(): c for c in raw.columns}
    if {"symbol", "date"}.issubset(lower):
        df = raw.rename(columns={v: k for k, v in lower.items()})
        df["date"] = pd.to_datetime(df["date"])
    else:
        if symbol is None:
            raise ValueError("this CSV has no symbol column: pass symbol='RELIANCE.NS'")
        df = raw.rename(columns=_LOWER)
        # "2025-12-04 00:00:00+05:30" -> a plain calendar date in Indian time
        d = pd.to_datetime(df["date"], utc=True).dt.tz_convert("Asia/Kolkata")
        df["date"] = d.dt.tz_localize(None).dt.normalize()
        df["symbol"] = symbol
    return df[REQUIRED].copy()


def clean_prices(df: pd.DataFrame):
    """Apply the Month 1 hard-failure rules (validate.clean_daily) to every stock.

    Returns (clean_df, n_rejected). Rows that fail (zero volume, missing prices,
    High below Low, Close outside the day's range, duplicate date) are dropped here;
    in the database path they were already quarantined at load time.
    """
    missing = [c for c in REQUIRED if c not in df.columns]
    if missing:
        raise ValueError(f"missing columns: {missing}")
    df = df.copy()
    df["date"] = pd.to_datetime(df["date"]).dt.normalize()
    kept, rejected = [], 0
    for sym, g in df.sort_values(["symbol", "date"]).groupby("symbol", sort=True):
        t = g.rename(columns=_TITLE).set_index("Date")[["Open", "High", "Low", "Close", "Volume"]]
        clean, bad = clean_daily(t)
        rejected += len(bad)
        out = clean.reset_index().rename(columns=_LOWER)
        out.insert(0, "symbol", sym)
        kept.append(out)
    if not kept:
        return df.iloc[0:0].copy(), 0
    return pd.concat(kept, ignore_index=True), rejected


def describe_prices(df: pd.DataFrame) -> pd.DataFrame:
    """One summary row per stock: number of days and first/last date."""
    g = df.groupby("symbol")["date"]
    return pd.DataFrame({"rows": g.size(), "first": g.min(), "last": g.max()}).reset_index()
