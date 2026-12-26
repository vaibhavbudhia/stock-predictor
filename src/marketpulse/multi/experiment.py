"""Find out whether any target or horizon has a real edge, without fooling ourselves.

  python -m marketpulse.multi.experiment 1d
  python -m marketpulse.multi.experiment 15m --limit 50 --cost-bps 10

Settings are chosen on a validation period. Only the winner is then scored on the
newest, untouched test period. Do not keep re-tuning until the test looks good.
"""
import argparse

import numpy as np
import pandas as pd
from sklearn.metrics import roc_auc_score
from xgboost import XGBClassifier

from marketpulse.ml.features import FEATURE_COLUMNS, build_features

HORIZONS = {"5m": (1, 3, 12), "15m": (1, 4, 8), "1h": (1, 3, 6), "1d": (1, 5, 10)}


def make_data(prices, tf, horizon, target):
    p = prices.sort_values(["symbol", "date"]).reset_index(drop=True)
    g = p.groupby("symbol")
    later = g["close"].shift(-horizon)
    if tf != "1d":  # the exit must be on the same day as the entry
        later = later.where(g["date"].shift(-horizon).dt.date == p["date"].dt.date)
    y = p[["symbol", "date"]].assign(fwd=later / p["close"] - 1)
    feat = build_features(p)
    cols = list(FEATURE_COLUMNS)
    if tf != "1d":
        feat["minute_of_day"] = feat["date"].dt.hour * 60 + feat["date"].dt.minute
        cols.append("minute_of_day")
    data = feat.merge(y, on=["symbol", "date"]).dropna(subset=cols + ["fwd"])
    ref = data.groupby("date")["fwd"].transform("median") if target == "beats_market" else 0.0
    return data.assign(label=(data["fwd"] > ref).astype(int)), cols


def split(data, horizon):
    """60/20/20 by time, leaving a gap so no label reaches into the next period."""
    t = np.sort(data["date"].unique())
    a, b = int(len(t) * .6), int(len(t) * .8)
    d = data["date"]
    return (data[d < t[a - horizon]], data[(d >= t[a]) & (d < t[b - horizon])],
            data[d >= t[b]])


def score(model, cols, part, cost):
    part = part.assign(p=model.predict_proba(part[cols])[:, 1])
    rank = part.groupby("date")["p"].rank(pct=True, ascending=False)
    picks = part[rank <= .1]
    if picks.empty:  # fewer than 10 stocks: take the best one per candle
        picks = part.loc[part.groupby("date")["p"].idxmax()]
    return {"auc": roc_auc_score(part["label"], part["p"]),
            "picks_net_pct": 100 * (picks["fwd"].mean() - cost),
            "all_stocks_net_pct": 100 * (part["fwd"].mean() - cost)}


def run(prices, tf, cost):
    results = []
    for horizon in HORIZONS[tf]:
        for target in ("direction", "beats_market"):
            data, cols = make_data(prices, tf, horizon, target)
            train, val, test = split(data, horizon)
            model = XGBClassifier(n_estimators=200, max_depth=3, learning_rate=.03,
                                  subsample=.8, colsample_bytree=.8, min_child_weight=100)
            model.fit(train[cols], train["label"])
            v = score(model, cols, val, cost)
            print(f"validation  horizon={horizon:<3} {target:<13} AUC={v['auc']:.3f} "
                  f"picks after cost={v['picks_net_pct']:+.3f}%")
            results.append((v["auc"], horizon, target, model, cols, test))
    _, horizon, target, model, cols, test = max(results, key=lambda r: r[0])
    t = score(model, cols, test, cost)
    print(f"\nTEST (winner: horizon={horizon}, {target})  AUC={t['auc']:.3f} (0.500 = guessing)")
    print(f"top picks, average per trade after cost: {t['picks_net_pct']:+.3f}%")
    print(f"every stock, average per trade after cost: {t['all_stocks_net_pct']:+.3f}%")
    return t


def main():
    from marketpulse.multi import engine
    ap = argparse.ArgumentParser()
    ap.add_argument("timeframe", choices=list(HORIZONS))
    ap.add_argument("--limit", type=int, help="only the first N stocks")
    ap.add_argument("--cost-bps", type=float, default=32, help="round-trip cost")
    args = ap.parse_args()
    syms = engine.symbols()[:args.limit]
    prices = engine.download(args.timeframe, engine.TF[args.timeframe][1], syms)
    run(prices, args.timeframe, args.cost_bps / 10000)


if __name__ == "__main__":
    main()
