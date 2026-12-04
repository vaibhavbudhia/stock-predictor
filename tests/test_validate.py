import pandas as pd
from marketpulse.validate import clean_daily

def make_df():
    idx = pd.to_datetime(["2026-01-14", "2026-01-15", "2026-01-16"])
    return pd.DataFrame({
        "Open":   [100, 101, 102],
        "High":   [102, 101, 104],
        "Low":    [99,  101, 101],
        "Close":  [101, 101, 103],
        "Volume": [1000, 0, 1200],
    }, index=idx)

def test_zero_volume_row_is_quarantined():
    clean, bad = clean_daily(make_df())
    assert len(clean) == 2
    assert len(bad) == 1
    assert str(bad.index[0].date()) == "2026-01-15"

def test_good_rows_are_untouched():
    clean, _ = clean_daily(make_df())
    assert list(clean["Close"]) == [101, 103]