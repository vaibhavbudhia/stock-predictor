import yfinance as yf
from marketpulse.db import connect, save_candles
from marketpulse.universe import SYMBOLS

TIMEFRAMES = {"5m": "5min", "15m": "15min", "1h": "1h"}

con = connect()
for sym in SYMBOLS:
    try:  # one bad symbol must not stop the rest
        df = yf.Ticker(sym).history(period="5d", interval="1m")
        if df.empty:
            raise ValueError("no data returned")
        for name, rule in TIMEFRAMES.items():
            n = save_candles(con, sym, name, rule, df)
            print(sym, name, n, "saved")
    except Exception as exc:
        con.rollback()
        print(sym, "skipped:", exc)