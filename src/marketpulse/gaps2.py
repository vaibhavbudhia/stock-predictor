import pandas as pd
from marketpulse.db import connect

con = connect()

first, last = con.execute(
    "SELECT MIN(trade_date), MAX(trade_date) FROM daily_prices").fetchone()

weekdays = pd.bdate_range(first, last)
stored = {r[0] for r in con.execute("SELECT DISTINCT trade_date FROM daily_prices")}

# missing = [d.date() for d in weekdays if d.date() not in stored]

# print("Weekdays with no data at all:", len(missing))
# for d in missing:
#     print(d, d.strftime("%A"))

from marketpulse.nse_calendar import HOLIDAYS

missing = [d.date() for d in weekdays if d.date() not in stored]

expected = [d for d in missing if d.isoformat() in HOLIDAYS]
unexpected = [d for d in missing if d.isoformat() not in HOLIDAYS]

print("Missing and expected (holidays):", len(expected))
print("Missing and NOT expected (real gaps):", len(unexpected))
for d in unexpected:
    print(d, d.strftime("%A"))