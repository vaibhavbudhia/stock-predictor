import numpy as np
import pandas as pd
import pytest

from marketpulse.ml.config import LabelConfig, SplitConfig
from marketpulse.ml.labels import class_balance, label_threshold, make_labels
from marketpulse.ml.splits import chronological_split, unique_dates, walk_forward_folds


def _prices(closes, symbol="A.NS"):
    return pd.DataFrame({"symbol": symbol, "date": pd.bdate_range("2024-01-01", periods=len(closes)),
                         "open": closes, "high": closes, "low": closes, "close": closes, "volume": 1000})


def test_fixed_threshold_labels_known_answer():
    closes = [100.0, 100.2, 101.0, 100.0, 100.0]
    lab = make_labels(_prices(closes), LabelConfig(mode="fixed", fixed_threshold=0.005))
    # forward returns: +0.2% (sideways), +0.8% (up), -0.99% (down), 0% (sideways), unknown
    assert lab["label"].tolist()[:4] == [1.0, 2.0, 0.0, 1.0]
    assert np.isnan(lab["label"].iloc[-1]) and np.isnan(lab["fwd_ret"].iloc[-1])


def test_last_horizon_rows_have_no_label():
    lab = make_labels(_prices(list(np.linspace(100, 110, 40))), LabelConfig(mode="fixed", horizon=3))
    assert lab["label"].isna().tail(3).all() and lab["label"].iloc[:-3].notna().all()


def test_threshold_uses_only_past_data():
    rng = np.random.default_rng(0)
    close = pd.Series(100 * np.exp(np.cumsum(rng.normal(0, 0.01, 100))))
    cfg = LabelConfig()
    full = label_threshold(close, cfg)
    part = label_threshold(close.iloc[:70], cfg)
    np.testing.assert_allclose(full.iloc[:70].to_numpy(), part.to_numpy(), equal_nan=True)


def test_vol_scaled_threshold_has_floor():
    flat = pd.Series([100.0] * 60)                      # zero volatility
    assert (label_threshold(flat, LabelConfig()).dropna() >= LabelConfig().min_threshold).all()


def test_class_balance_sums_to_one():
    cb = class_balance([0, 1, 1, 2, 2, 2])
    assert np.isclose(cb["share"].sum(), 1.0) and cb["count"].tolist() == [1, 2, 3]


def _frame(n_dates=300, n_sym=3):
    dates = pd.bdate_range("2022-01-03", periods=n_dates)
    return pd.DataFrame({"date": np.repeat(dates, n_sym), "symbol": list("ABC")[:n_sym] * n_dates,
                         "label": 1})


def test_chronological_split_order_and_purge():
    df = _frame()
    s = chronological_split(df, SplitConfig(0.6, 0.2), horizon=1)
    d = unique_dates(df)
    assert s.train["date"].max() < s.val["date"].min() < s.val["date"].max() < s.test["date"].min()
    assert len(s.train) + len(s.val) + len(s.test) < len(df)          # purged dates are dropped
    gap_train_val = ((d > s.train["date"].max()) & (d < s.val["date"].min())).sum()
    assert gap_train_val >= 0 and (d == s.train["date"].max()).sum() == 1
    idx = {v: i for i, v in enumerate(d)}
    assert idx[s.val["date"].min()] - idx[s.train["date"].max()] >= 2   # >= horizon purged between


def test_split_rows_never_overlap():
    s = chronological_split(_frame(), SplitConfig(), horizon=2)
    key = lambda x: set(zip(x["date"], x["symbol"]))
    assert not (key(s.train) & key(s.val)) and not (key(s.val) & key(s.test)) and not (key(s.train) & key(s.test))


def test_split_too_small_raises():
    with pytest.raises(ValueError):
        chronological_split(_frame(n_dates=5), SplitConfig(), horizon=3)


def test_walk_forward_folds_expand_and_never_leak():
    dates = pd.bdate_range("2020-01-01", periods=800).to_numpy()
    folds = walk_forward_folds(dates, initial_train=300, test_size=60, step=60, purge=1)
    assert len(folds) >= 5
    prev_end, prev_len = None, 0
    for train, test in folds:
        assert train.max() < test.min()                       # train strictly before test
        assert len(train) > prev_len                          # expanding window
        if prev_end is not None:
            assert test.min() > prev_end                      # test windows do not overlap
        prev_end, prev_len = test.max(), len(train)
    assert len(np.unique(np.concatenate([t for _, t in folds]))) == sum(len(t) for _, t in folds)
