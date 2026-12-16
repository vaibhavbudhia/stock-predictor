import yfinance as yf
from marketpulse.candles import make_candles

df = yf.Ticker("RELIANCE.NS").history(period="5d", interval="1m")

for rule in ["5min", "15min", "1h"]:
    c = make_candles(df, rule)
    print(rule, "candles:", len(c))
    print(c["bars"].value_counts().sort_index())
    print()