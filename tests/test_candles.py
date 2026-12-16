import pandas as pd
from marketpulse.candles import make_candles

def make_1m():
    idx = pd.date_range("2026-12-01 09:15", "2026-12-01 09:44",
                        freq="1min", tz="Asia/Kolkata")
    c = pd.Series(range(100, 100 + len(idx)), index=idx, dtype=float)
    return pd.DataFrame({"Open": c, "High": c + 1, "Low": c - 1,
                         "Close": c + 0.5, "Volume": 10}, index=idx)

def test_first_15m_candle():
    out = make_candles(make_1m(), "15min")
    assert len(out) == 2
    first = out.iloc[0]
    assert first["Open"] == 100
    assert first["High"] == 115
    assert first["Low"] == 99
    assert first["Close"] == 114.5
    assert first["Volume"] == 150
    assert first["bars"] == 15