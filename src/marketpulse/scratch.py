# from marketpulse.db import connect

# con = connect()
# for row in con.execute(
#     "SELECT timeframe, COUNT(*), MIN(ts), MAX(ts) FROM candles "
#     "WHERE symbol = 'RELIANCE.NS' GROUP BY timeframe ORDER BY timeframe"):
#     print(row)

from marketpulse.db import connect

con = connect()
for row in con.execute(
        "SELECT symbol, COUNT(*), MIN(trade_date), MAX(trade_date) "
        "FROM daily_prices GROUP BY symbol ORDER BY symbol"):
    print(row)

print()
print("Quarantined by stock:")
for row in con.execute(
        "SELECT symbol, COUNT(*) FROM quarantine GROUP BY symbol ORDER BY symbol"):
    print(row)