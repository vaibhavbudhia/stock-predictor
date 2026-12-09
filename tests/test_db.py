import pandas as pd
import pytest
from marketpulse.db import connect, load_symbol # type: ignore

NOW = pd.Timestamp("2026-12-01 20:00", tz="Asia/Kolkata")

def make_df():
    idx = pd.to_datetime(["2026-01-14", "2026-01-15", "2026-01-16"])
    idx = idx.tz_localize("Asia/Kolkata")
    return pd.DataFrame({
        "Open":   [100, 101, 102],
        "High":   [102, 101, 104],
        "Low":    [99,  101, 101],
        "Close":  [101, 101, 103],
        "Volume": [1000, 0, 1200],
    }, index=idx)

@pytest.fixture
def con():
    c = connect()
    def wipe():
        c.execute("DELETE FROM daily_prices WHERE symbol = 'TEST.NS'")
        c.execute("DELETE FROM quarantine WHERE symbol = 'TEST.NS'")
        c.commit()
    wipe()
    yield c
    wipe()
    c.close()

def test_first_load(con):
    inserted, quarantined = load_symbol(con, "TEST.NS", make_df(), now=NOW)
    assert (inserted, quarantined) == (2, 1)

def test_second_load_adds_nothing(con):
    load_symbol(con, "TEST.NS", make_df(), now=NOW)
    inserted, quarantined = load_symbol(con, "TEST.NS", make_df(), now=NOW)
    assert (inserted, quarantined) == (0, 0)
    count = con.execute(
        "SELECT COUNT(*) FROM daily_prices WHERE symbol = 'TEST.NS'").fetchone()[0]
    assert count == 2