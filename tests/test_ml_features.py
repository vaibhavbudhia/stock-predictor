import numpy as np
import pandas as pd

from marketpulse.ml.features import FEATURE_COLUMNS, build_features, rsi
from marketpulse.ml.synthetic import make_synthetic_prices


def test_features_have_no_lookahead():
    """Recomputing on data cut at day T must give identical features for every day <= T."""
    prices = make_synthetic_prices(n_symbols=4, n_days=300, seed=11)
    full = build_features(prices)
    cutoff = np.sort(prices["date"].unique())[200]
    part = build_features(prices[prices["date"] <= cutoff])
    a = full[full["date"] <= cutoff].reset_index(drop=True)
    b = part.reset_index(drop=True)
    assert len(a) == len(b)
    np.testing.assert_allclose(a[FEATURE_COLUMNS].to_numpy(float), b[FEATURE_COLUMNS].to_numpy(float),
                               rtol=1e-9, atol=1e-12, equal_nan=True)


def test_known_values():
    dates = pd.bdate_range("2024-01-01", periods=60)
    close = pd.Series(np.linspace(100, 160, 60))
    prices = pd.DataFrame({"symbol": "A.NS", "date": dates, "open": close, "high": close * 1.01,
                           "low": close * 0.99, "close": close, "volume": 1000})
    f = build_features(prices).set_index("date")
    d = dates[30]
    assert np.isclose(f.loc[d, "ret_1"], close[30] / close[29] - 1)
    assert np.isclose(f.loc[d, "ret_5"], close[30] / close[25] - 1)
    assert np.isclose(f.loc[d, "sma_ratio_5"], close[30] / close[26:31].mean() - 1)
    assert np.isclose(f.loc[d, "range_pct"], (close[30] * 1.01 - close[30] * 0.99) / close[30])
    assert np.isclose(f.loc[d, "vol_ratio_20"], 1.0)          # constant volume


def test_rsi_bounds_and_direction():
    up = pd.Series(np.arange(1.0, 60.0))
    assert rsi(up).dropna().between(0, 100).all()
    assert rsi(up).iloc[-1] > 90                               # relentless rise -> very high RSI
    assert rsi(-up + 100).iloc[-1] < 10                        # relentless fall -> very low RSI


def test_all_features_exist_and_no_inf():
    f = build_features(make_synthetic_prices(n_symbols=5, n_days=200, seed=2))
    assert list(f.columns) == ["symbol", "date"] + FEATURE_COLUMNS
    assert not np.isinf(f[FEATURE_COLUMNS].to_numpy(float)).any()


def test_market_context_is_cross_sectional_mean():
    prices = make_synthetic_prices(n_symbols=5, n_days=120, seed=4)
    f = build_features(prices)
    day = f[f["ret_1"].notna()]["date"].iloc[40]
    rows = f[f["date"] == day]
    assert np.isclose(rows["mkt_ret_1"].iloc[0], rows["ret_1"].mean())
    assert np.allclose(rows["rel_ret_5"], rows["ret_5"] - rows["mkt_ret_5"])
