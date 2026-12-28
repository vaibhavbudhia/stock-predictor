"""Step 3: can the model warn that a stock will move a lot on the next trading day?

  python -m marketpulse.multi.bigmove

"A lot" means more than 3% up or down. Reads only, changes nothing.
"""
import sys

import joblib
import numpy as np
import pandas as pd
from xgboost import XGBClassifier

from marketpulse.ml.features import FEATURE_COLUMNS, build_features
from marketpulse.ml.labels import make_labels
from marketpulse.multi import engine

BIG = 0.03


def hit_rate(part, score):
    """Each day flag the 10% of stocks with the highest score; how many then moved a lot?"""
    rank = part.assign(s=score).groupby("date")["s"].rank(pct=True, ascending=False)
    return part.loc[rank <= .1, "big"].mean()


def compare(data):
    days = np.sort(data["date"].unique())
    start, step = int(len(days) * .6), int(len(days) * .1)
    rows = []
    for i in range(4):
        a = start + i * step
        b = len(days) if i == 3 else a + step
        train = data[data["date"] < days[a - 1]]  # one day gap: its answer is in the test period
        test = data[(data["date"] >= days[a]) & (data["date"] <= days[b - 1])]
        model = XGBClassifier(n_estimators=200, max_depth=4, learning_rate=.03,
                              subsample=.8, colsample_bytree=.8, min_child_weight=50)
        model.fit(train[FEATURE_COLUMNS], train["big"])
        rows.append({
            "period": f"{pd.Timestamp(days[a]):%b %Y} to {pd.Timestamp(days[b - 1]):%b %Y}",
            "any stock": test["big"].mean(),
            "simple rule": hit_rate(test, test["vol_20"]),  # "it has been jumpy lately"
            "model": hit_rate(test, model.predict_proba(test[FEATURE_COLUMNS])[:, 1])})
    return rows


def report(rows):
    print(f"\nOut of every 100 stocks flagged, how many then moved more than {BIG:.0%}?\n")
    print(f"{'period':<22}{'any stock':>12}{'simple rule':>14}{'model':>9}")
    for r in rows:
        print(f"{r['period']:<22}{100 * r['any stock']:>12.0f}{100 * r['simple rule']:>14.0f}"
              f"{100 * r['model']:>9.0f}")
    over_any = np.array([r["model"] - r["any stock"] for r in rows])
    over_rule = np.array([r["model"] - r["simple rule"] for r in rows])
    if (over_rule > 0).sum() >= 3 and over_rule.mean() >= .02:
        print("\nANSWER: the model gives better warnings than the simple rule. Worth adding.")
    elif (over_any > 0).all():
        print("\nANSWER: warnings are possible, but the model is not clearly better than the simple rule.")
    else:
        print("\nANSWER: the model cannot reliably warn about big moves.")


def train(data):
    """Save the warning model. The test slice is the newest 15% of days, never used to fit."""
    days = np.sort(data["date"].unique())
    a, b = days[int(len(days) * .7)], days[int(len(days) * .85)]
    fit, pick, test = data[data["date"] < a], data[(data["date"] > a) & (data["date"] < b)], data[data["date"] > b]
    model = XGBClassifier(n_estimators=200, max_depth=4, learning_rate=.03,
                          subsample=.8, colsample_bytree=.8, min_child_weight=50)
    model.fit(fit[FEATURE_COLUMNS], fit["big"])
    cut = float(np.quantile(model.predict_proba(pick[FEATURE_COLUMNS])[:, 1], .9))
    flagged = model.predict_proba(test[FEATURE_COLUMNS])[:, 1] >= cut
    report = {"flagged": float(test.loc[flagged, "big"].mean()), "any": float(test["big"].mean())}
    engine.OUT.mkdir(parents=True, exist_ok=True)
    joblib.dump({"model": model, "cut": cut, "report": report}, engine.OUT / "bigmove.joblib")
    print(f"saved. Flagged stocks that moved a lot: {report['flagged']:.0%}. Any stock: {report['any']:.0%}.")


def main():
    syms = engine.nifty500() if hasattr(engine, "nifty500") else engine.symbols()
    prices = engine.download("1d", engine.TF["1d"][1], syms)
    data = build_features(prices).merge(make_labels(prices), on=["symbol", "date"])
    data = data.dropna(subset=list(FEATURE_COLUMNS) + ["fwd_ret"])
    data = data.assign(big=(data["fwd_ret"].abs() > BIG).astype(int))
    if "train" in sys.argv:
        train(data)
    else:
        report(compare(data))


if __name__ == "__main__":
    main()
