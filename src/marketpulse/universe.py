"""The one stock list used by the daily loaders and the older tabs.

Default: the 10 starter stocks. To change it, set MARKETPULSE_SYMBOLS to either
  * comma-separated symbols: "RELIANCE.NS,TCS.NS", or
  * a CSV file with a "Symbol" column, such as data/nifty500.csv
"""
import csv
import os

DEFAULT_SYMBOLS = ["RELIANCE.NS", "HDFCBANK.NS", "INFY.NS", "TCS.NS", "ICICIBANK.NS",
                   "SBIN.NS", "ITC.NS", "LT.NS", "SUNPHARMA.NS", "MARUTI.NS"]


def load_symbols(setting=None):
    setting = (setting or "").strip()
    if not setting:
        return list(DEFAULT_SYMBOLS)
    if setting.lower().endswith(".csv"):
        with open(setting, newline="", encoding="utf-8-sig") as f:
            names = [row["Symbol"] for row in csv.DictReader(f)]
    else:
        names = setting.split(",")
    names = [n.strip().upper() for n in names if n and n.strip()]
    if not names:
        raise ValueError(f"MARKETPULSE_SYMBOLS has no symbols: {setting!r}")
    # add the NSE suffix where missing, and drop repeats while keeping order
    return list(dict.fromkeys(n if n.endswith(".NS") else n + ".NS" for n in names))


SYMBOLS = load_symbols(os.environ.get("MARKETPULSE_SYMBOLS"))
