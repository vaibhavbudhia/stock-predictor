from marketpulse.db import connect

con = connect()
for row in con.execute(
    "SELECT timeframe, COUNT(*), MIN(ts), MAX(ts) FROM candles "
    "WHERE symbol = 'RELIANCE.NS' GROUP BY timeframe ORDER BY timeframe"):
    print(row)