"""Keeps the daily price table current, so the Scanner is not stuck on "delayed"."""
from marketpulse import db
from marketpulse.fetch import get_daily_prices
from marketpulse.services.freshness import last_expected_trading_day
from marketpulse.universe import SYMBOLS


def update_daily_prices(symbols=SYMBOLS):
    """Load missing days for every symbol that is behind. Returns (updated, failed)."""
    expected = last_expected_trading_day()
    updated, failed = [], []
    con = db.connect()
    try:
        have = dict(con.execute(
            "SELECT symbol, MAX(trade_date) FROM daily_prices GROUP BY symbol").fetchall())
        for sym in symbols:
            if sym in have and have[sym] >= expected:
                continue
            try:
                df = get_daily_prices(sym, period="1y" if sym in have else "5y")
                if df.empty:
                    raise ValueError("no data returned")
                db.load_symbol(con, sym, df)
                updated.append(sym)
            except Exception as exc:  # one bad symbol must not stop the rest
                con.rollback()
                failed.append(sym)
                print(sym, "daily update failed:", exc)
    finally:
        con.close()
    return updated, failed
