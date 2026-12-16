import yfinance as yf
from marketpulse.db import connect, save_candles
from marketpulse.universe import SYMBOLS

TIMEFRAMES = {"5m": "5min", "15m": "15min", "1h": "1h"}

con = connect()
for sym in SYMBOLS:
    df = yf.Ticker(sym).history(period="5d", interval="1m")
    for name, rule in TIMEFRAMES.items():
        n = save_candles(con, sym, name, rule, df)
        print(sym, name, n, "saved")