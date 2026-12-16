import pandas as pd

AGG = {"Open": "first", "High": "max", "Low": "min", "Close": "last", "Volume": "sum"}

def make_candles(df, rule):
    r = df.resample(rule, origin="start_day", offset="9h15min")
    out = r.agg(AGG)
    out["bars"] = r["Close"].count()
    return out[out["bars"] > 0]