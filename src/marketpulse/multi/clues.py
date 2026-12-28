"""Step 2: does a new clue help the 1-day model? Reads only, changes nothing.

  python -m marketpulse.multi.clues

Each clue is added on its own and tested on four time periods, one after another.
The model for a period only learns from days before it.
"""
import numpy as np
import pandas as pd
from sklearn.metrics import roc_auc_score
from xgboost import XGBClassifier

from marketpulse.ml.config import LabelConfig
from marketpulse.ml.features import FEATURE_COLUMNS, build_features
from marketpulse.ml.labels import make_labels
from marketpulse.multi import engine

COST = 0.0032  # rough cost of one buy and sell
SECTOR = ["sector_ret_1", "sector_ret_5", "vs_sector_5"]
VIX = ["vix", "vix_change_1", "vix_change_5"]


def add_sector(data, sectors):
    """What did the OTHER companies in the same industry do?"""
    data = data.assign(sector=data["symbol"].map(sectors))
    group = data.groupby(["date", "sector"])
    for n in (1, 5):
        col = f"ret_{n}"
        others = group[col].transform("count") - data[col].notna()
        data[f"sector_ret_{n}"] = (group[col].transform("sum") - data[col].fillna(0)) / others.where(others > 0)
    data["vs_sector_5"] = data["ret_5"] - data["sector_ret_5"]
    return data


def add_vix(data, vix):
    """vix is the daily India VIX close, indexed by date."""
    table = pd.DataFrame({"vix": vix, "vix_change_1": vix.pct_change(1),
                          "vix_change_5": vix.pct_change(5)})
    return data.merge(table, left_on="date", right_index=True, how="left")


def one_period(train, test, cols):
    model = XGBClassifier(n_estimators=200, max_depth=4, learning_rate=.03,
                          subsample=.8, colsample_bytree=.8, min_child_weight=50)
    model.fit(train[cols], train["label"].astype(int))
    p = model.predict_proba(test[cols])
    # score: among days that did move, did it tell rises from falls? 50 is guessing.
    # (Counting quiet days too would reward it just for spotting calm stocks.)
    moved = (test["label"] != 1).to_numpy()
    score = 100 * roc_auc_score(test["label"].to_numpy()[moved] == 2, (p[:, 2] - p[:, 0])[moved])
    t = test.assign(up=p[:, 2])
    picks = t[t.groupby("date")["up"].rank(pct=True, ascending=False) <= .1]
    extra = picks["fwd_ret"].mean() - COST - t["fwd_ret"].mean()
    return score, extra


def compare(data, sets):
    days = np.sort(data["date"].unique())
    start, step = int(len(days) * .6), int(len(days) * .1)
    results = {name: [] for name in sets}
    for i in range(4):
        a = start + i * step
        b = len(days) if i == 3 else a + step
        train = data[data["date"] < days[a - 1]]  # one day gap: its answer is in the test period
        test = data[(data["date"] >= days[a]) & (data["date"] <= days[b - 1])]
        print(f"testing period {i + 1} of 4: {pd.Timestamp(days[a]):%b %Y} to "
              f"{pd.Timestamp(days[b - 1]):%b %Y}")
        for name, cols in sets.items():
            results[name].append(one_period(train, test, cols))
    return results


def report(results):
    base = np.array([s for s, _ in results["current clues"]])
    print(f"\n{'':<20}{'P1':>7}{'P2':>7}{'P3':>7}{'P4':>7}{'picks vs average':>19}   verdict")
    for name, rows in results.items():
        scores = np.array([s for s, _ in rows])
        extra = np.mean([e for _, e in rows])
        if name == "current clues":
            verdict = "(what you have now)"
        else:
            gain = scores - base
            helps = (gain > 0).sum() >= 3 and gain.mean() >= 1.0
            verdict = "HELPS" if helps else "no real help"
        print(f"{name:<20}" + "".join(f"{s:>7.1f}" for s in scores) + f"{extra:>+19.3%}   {verdict}")
    print("\nP1 to P4 are scores: 50 is guessing, higher is better.")
    print("'picks vs average': extra money per trade from its top Up picks, after costs.")


def main():
    listing = pd.read_csv("data/nifty500.csv")
    if "Industry" not in listing.columns:
        raise SystemExit("data/nifty500.csv has no Industry column")
    sectors = dict(zip(listing["Symbol"].str.strip() + ".NS", listing["Industry"]))
    prices = engine.download("1d", engine.TF["1d"][1], engine.symbols())
    import yfinance as yf
    vix = yf.Ticker("^INDIAVIX").history(period=engine.TF["1d"][1])["Close"]
    if vix.empty:
        raise SystemExit("Could not download India VIX from Yahoo. Try again later.")
    vix.index = pd.DatetimeIndex(vix.index.date)

    data = build_features(prices).merge(
        make_labels(prices, LabelConfig(min_threshold=engine.TF["1d"][3])), on=["symbol", "date"])
    data = add_vix(add_sector(data, sectors), vix)
    base = list(FEATURE_COLUMNS)
    # every version is judged on exactly the same rows
    data = data.dropna(subset=base + SECTOR + VIX + ["label", "fwd_ret"])
    report(compare(data, {"current clues": base, "+ similar companies": base + SECTOR,
                          "+ market nervousness": base + VIX}))


if __name__ == "__main__":
    main()
