"""Month 2, Week 1: load several years of daily history into the database.

Uses the Month 1 functions unchanged (fetch.get_daily_prices + db.load_symbol), so every
row still goes through the validator, good rows land in daily_prices, bad rows in
quarantine, and running it twice adds nothing new.

    python -m marketpulse.history_load            # 5 years (default)
    python -m marketpulse.history_load --period 10y
"""
from __future__ import annotations

import argparse

from marketpulse.db import connect, load_symbol
from marketpulse.fetch import get_daily_prices
from marketpulse.universe import SYMBOLS


def main(period: str = "5y") -> None:
    con = connect()
    failed = []
    for sym in SYMBOLS:
        try:
            df = get_daily_prices(sym, period=period)
            if df.empty:
                raise ValueError("no data returned")
            inserted, quarantined = load_symbol(con, sym, df)
        except Exception as exc:  # one bad symbol must not stop the rest
            con.rollback()
            failed.append(sym)
            print(f"{sym}: skipped ({exc})")
            continue
        print(f"{sym}: {inserted} inserted, {quarantined} quarantined")
    print(f"Done: {len(SYMBOLS) - len(failed)} loaded, {len(failed)} skipped {failed}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--period", default="5y", help="Yahoo period such as 2y, 5y, 10y, max")
    main(ap.parse_args().period)
