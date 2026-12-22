"""Database route: Yahoo-style frame -> Month 1 load_symbol -> Postgres -> ml.data reader.
Skipped automatically when the database is not reachable."""
import numpy as np
import pandas as pd
import pytest

from marketpulse.ml.data import load_prices_from_db
from marketpulse.ml.synthetic import make_synthetic_prices

NOW = pd.Timestamp("2030-01-01 20:00", tz="Asia/Kolkata")
SYMS = ["ZZTEST1.NS", "ZZTEST2.NS"]


@pytest.fixture
def con():
    try:
        from marketpulse.db import connect
        c = connect()
    except Exception as e:                                   # no database running
        pytest.skip(f"database not reachable: {e}")

    def wipe():
        for s in SYMS:
            c.execute("DELETE FROM daily_prices WHERE symbol = %s", (s,))
            c.execute("DELETE FROM quarantine WHERE symbol = %s", (s,))
        c.commit()
    wipe()
    yield c
    wipe()
    c.close()


def _yahoo_style(g):
    df = g.rename(columns=str.title).set_index("Date")[["Open", "High", "Low", "Close", "Volume"]]
    df.index = pd.DatetimeIndex(df.index).tz_localize("Asia/Kolkata")
    return df


def test_round_trip_through_postgres(con):
    from marketpulse.db import load_symbol
    prices = make_synthetic_prices(n_symbols=2, n_days=120, seed=1)
    for sym, (_, g) in zip(SYMS, prices.groupby("symbol")):
        inserted, _ = load_symbol(con, sym, _yahoo_style(g), now=NOW)
        assert inserted == 120
    back = load_prices_from_db(symbols=SYMS, con=con)
    assert len(back) == 240 and set(back["symbol"]) == set(SYMS)
    first = prices[prices["symbol"] == "SYN00.NS"].reset_index(drop=True)
    got = back[back["symbol"] == "ZZTEST1.NS"].reset_index(drop=True)
    np.testing.assert_allclose(got["close"], first["close"])
    assert (got["date"] == first["date"]).all()
    only_late = load_prices_from_db(symbols=SYMS, start="2020-04-01", con=con)
    assert only_late["date"].min() >= pd.Timestamp("2020-04-01")
