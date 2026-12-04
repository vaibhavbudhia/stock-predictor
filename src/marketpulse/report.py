import pandas as pd
from marketpulse.fetch import get_daily_prices
from marketpulse.validate import validate_daily, warnings_daily

SYMBOLS = ["RELIANCE.NS", "HDFCBANK.NS", "INFY.NS", "TCS.NS", "ICICIBANK.NS",
           "SBIN.NS", "ITC.NS", "LT.NS", "SUNPHARMA.NS", "MARUTI.NS"]

rows = []
for sym in SYMBOLS:
    df = get_daily_prices(sym)
    if df.empty:
        rows.append({"symbol": sym, "rows": 0})
        continue
    checks = validate_daily(df)
    warn = warnings_daily(df)
    rows.append({
        "symbol": sym,
        "rows": len(df),
        "last_date": df.index[-1].date(),
        "zero_volume": int(checks["zero_volume"].sum()),
        "extreme_moves": int(warn["extreme_move"].sum()),
        "zero_dates": [str(d.date()) for d in df.index[checks["zero_volume"]]],
    })

print(pd.DataFrame(rows).to_string(index=False))