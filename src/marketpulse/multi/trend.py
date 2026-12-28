"""Who is right more often about the next day: the simple trend rule or the model?

  python -m marketpulse.multi.trend

Rule: up today and above the 20-day average means up tomorrow (and the reverse for down).
Both are judged on the same days, in four periods. Reads only, changes nothing.
"""
import numpy as np
import pandas as pd
from xgboost import XGBClassifier

from marketpulse.ml.config import LabelConfig
from marketpulse.ml.features import FEATURE_COLUMNS, build_features
from marketpulse.ml.labels import make_labels
from marketpulse.multi import engine

COST = 0.0032


def judge(test, lean_up):
    """test has ret_1, sma_ratio_20 and fwd_ret; lean_up says whether the model leans up."""
    up = (test["ret_1"] > 0) & (test["sma_ratio_20"] > 0)
    down = (test["ret_1"] < 0) & (test["sma_ratio_20"] < 0)
    m = ((up | down) & (test["fwd_ret"] != 0)).to_numpy()
    rose = (test["fwd_ret"] > 0).to_numpy()[m]
    return {"rule": (up.to_numpy()[m] == rose).mean(),
            "model": (np.asarray(lean_up)[m] == rose).mean(),
            "guess": max(rose.mean(), 1 - rose.mean()),
            "rule_buys": test.loc[up, "fwd_ret"].mean() - COST}


def main():
    prices = engine.download("1d", engine.TF["1d"][1], engine.symbols())
    data = build_features(prices).merge(
        make_labels(prices, LabelConfig(min_threshold=engine.TF["1d"][3])), on=["symbol", "date"])
    data = data.dropna(subset=list(FEATURE_COLUMNS) + ["label", "fwd_ret"])
    days = np.sort(data["date"].unique())
    start, step = int(len(days) * .6), int(len(days) * .1)
    print("\nHow often was the direction right, out of 100?\n")
    print(f"{'period':<22}{'trend rule':>12}{'model':>8}{'always same':>13}{'rule buys, after cost':>24}")
    rows = []
    for i in range(4):
        a = start + i * step
        b = len(days) if i == 3 else a + step
        train = data[data["date"] < days[a - 1]]
        test = data[(data["date"] >= days[a]) & (data["date"] <= days[b - 1])]
        model = XGBClassifier(n_estimators=200, max_depth=4, learning_rate=.03,
                              subsample=.8, colsample_bytree=.8, min_child_weight=50)
        model.fit(train[FEATURE_COLUMNS], train["label"].astype(int))
        p = model.predict_proba(test[FEATURE_COLUMNS])
        r = judge(test, p[:, 2] > p[:, 0])
        rows.append(r)
        name = f"{pd.Timestamp(days[a]):%b %Y} - {pd.Timestamp(days[b - 1]):%b %Y}"
        print(f"{name:<22}{100 * r['rule']:>12.1f}{100 * r['model']:>8.1f}{100 * r['guess']:>13.1f}"
              f"{r['rule_buys']:>+24.3%}")
    wins = sum(r["rule"] > max(r["model"], r["guess"]) for r in rows)
    print("\nANSWER:", "the trend rule won in most periods." if wins >= 3
          else "the trend rule did not reliably beat both the model and a fixed guess.")


if __name__ == "__main__":
    main()
