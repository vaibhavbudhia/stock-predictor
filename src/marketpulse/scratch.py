from marketpulse.db import connect

con = connect()
for row in con.execute("SELECT symbol, trade_date, reason FROM quarantine ORDER BY symbol"):
    print(row)