from marketpulse.db import connect

con = connect()

total = con.execute("SELECT COUNT(DISTINCT symbol) FROM daily_prices").fetchone()[0]
print("Stocks in database:", total)

rows = con.execute(
    "SELECT trade_date, COUNT(*) FROM daily_prices "
    "GROUP BY trade_date HAVING COUNT(*) < %s ORDER BY trade_date",
    (total,)).fetchall()

print("Dates where some stocks are missing:", len(rows))
for r in rows:
    print(r)