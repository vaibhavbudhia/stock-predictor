"""Zerodha prices. Log in each trading day:  python -m marketpulse.multi.kite"""
import datetime as dt
import os
import time

import pandas as pd

from marketpulse.multi import engine

INTERVAL = {"5m": "5minute", "15m": "15minute", "1h": "60minute", "1d": "day"}


def client(token=None):
    from kiteconnect import KiteConnect
    kite = KiteConnect(api_key=os.environ["KITE_API_KEY"])
    if token:
        kite.set_access_token(token)
    return kite


def today_token():
    """Return today's saved login, or None."""
    if not os.environ.get("KITE_API_KEY"):
        return None
    saved = engine.load(2, "kite.json")
    if saved and saved["day"] == str(engine.now_ist().date()):
        return saved["token"]
    return None


def download(tf, period, syms, token):
    """period is Yahoo style, such as '60d' or '5y'."""
    days = int(period[:-1]) * (365 if period.endswith("y") else 1)
    days = min(days, {"5m": 90, "15m": 180, "1h": 365, "1d": 1800}[tf])  # per-request limits
    kite = client(token)
    ids = {i["tradingsymbol"]: i["instrument_token"] for i in kite.instruments("NSE")}
    end = engine.now_ist()
    start = end - dt.timedelta(days=days)
    parts = []
    for s in syms:
        key = ids.get(s.removesuffix(".NS"))
        if key is None:
            continue
        try:
            rows = kite.historical_data(key, start.to_pydatetime(), end.to_pydatetime(), INTERVAL[tf])
        except Exception as exc:
            print(s, "skipped:", exc)
            rows = []
        time.sleep(.35)  # Zerodha allows about 3 history requests a second
        if rows:
            g = pd.DataFrame(rows)
            g["date"] = pd.to_datetime(g["date"]).dt.tz_localize(None)
            parts.append(g[["open", "high", "low", "close", "volume", "date"]].assign(symbol=s))
    if not parts:
        raise RuntimeError("Zerodha returned no data")
    return engine.completed(pd.concat(parts, ignore_index=True), tf, engine.now_ist())


def main():
    kite = client()
    print("Open this link and log in:\n", kite.login_url())
    request_token = input("Paste the request_token from the address bar: ").strip()
    session = kite.generate_session(request_token, api_secret=os.environ["KITE_API_SECRET"])
    engine.OUT.mkdir(parents=True, exist_ok=True)
    engine.save(2, "kite.json", {"day": str(engine.now_ist().date()), "token": session["access_token"]})
    print("Zerodha connected for today.")


if __name__ == "__main__":
    main()
