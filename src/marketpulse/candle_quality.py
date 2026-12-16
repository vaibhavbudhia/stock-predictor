from marketpulse.db import connect

con = connect()
full = {"5m": 5, "15m": 15, "1h": 60}

for tf, size in full.items():
    rows = con.execute(
        "SELECT symbol, ts, bars FROM candles "
        "WHERE timeframe = %s AND bars < %s ORDER BY symbol, ts",
        (tf, size)).fetchall()
    print(tf, "incomplete candles:", len(rows))
    for r in rows[:3]:
        print("  ", r)