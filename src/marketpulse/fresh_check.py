import datetime as dt
import pandas as pd
from marketpulse.db import connect
from marketpulse.nse_calendar import HOLIDAYS

def last_expected_day(now):
    day = now.date()
    if now.hour < 18:
        day -= dt.timedelta(days=1)
    while day.weekday() >= 5 or day.isoformat() in HOLIDAYS:
        day -= dt.timedelta(days=1)
    return day

now = pd.Timestamp.now(tz="Asia/Kolkata")
expected = last_expected_day(now)
print("Newest day we should have:", expected)

con = connect()
for symbol, latest in con.execute(
        "SELECT symbol, MAX(trade_date) FROM daily_prices GROUP BY symbol ORDER BY symbol"):
    status = "fresh" if latest >= expected else "STALE"
    print(symbol, latest, status)