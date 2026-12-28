"""Step 1: is the model right more often when it sounds sure? Reads only, changes nothing.

  python -m marketpulse.multi.sure          # 1-day model
  python -m marketpulse.multi.sure 15m
"""
import sys

import numpy as np

from marketpulse.ml.config import LabelConfig
from marketpulse.ml.features import FEATURE_COLUMNS, build_features
from marketpulse.ml.labels import make_labels
from marketpulse.multi import engine

GROUPS = (("a little sure (45-55%)", .45, .55), ("fairly sure (55-65%)", .55, .65),
          ("very sure (65%+)", .65, 1.01))


def table(data, proba, cost):
    """data has label (0 down, 1 sideways, 2 up) and fwd_ret; proba is the model's answer."""
    top, call = proba.max(axis=1), proba.argmax(axis=1)
    label, ret = data["label"].to_numpy(), data["fwd_ret"].to_numpy()
    share = np.array([(label == c).mean() for c in range(3)])  # how often each really happens
    rows = []
    for name, low, high in GROUPS:
        m = (top >= low) & (top < high) & (call != 1)  # only Up and Down calls
        n = int(m.sum())
        if not n:
            rows.append((name, 0, None, None, None))
            continue
        right = (call[m] == label[m]).mean()
        guess = share[call[m]].mean()  # a guesser making the same mix of calls
        money = (np.where(call[m] == 2, ret[m], -ret[m]) - cost).mean()
        rows.append((name, n, right, guess, money))
    return rows


def spread(data, proba, cost, low=.55):
    """Where did the sure calls come from? Bunched calls are more likely to be luck."""
    top, call = proba.max(axis=1), proba.argmax(axis=1)
    m = (top >= low) & (call != 1)
    if not m.any():
        return print("\nNo calls at 55% or more, so there is nothing to break down.")
    d, c = data[m], call[m]
    picks = d.assign(
        day=d["date"].dt.date, hour=d["date"].dt.hour, side=np.where(c == 2, "Up", "Down"),
        right=c == d["label"].to_numpy(),
        money=np.where(c == 2, d["fwd_ret"], -d["fwd_ret"]) - cost)

    def show(title, key, most=None):
        t = picks.groupby(key).agg(calls=("right", "size"), right=("right", "mean"),
                                   money=("money", "mean"))
        if most:
            t = t.sort_values("calls", ascending=False).head(most)
        print(f"\n{title}")
        for name, r in t.iterrows():
            print(f"  {str(name):<16}{int(r.calls):>6} calls  right {r.right:>6.1%}  money {r.money:>+8.3%}")

    days, stocks = picks["day"].value_counts(), picks["symbol"].value_counts()
    print(f"\n{len(picks)} sure calls, on {len(days)} of {data['date'].dt.date.nunique()} days, "
          f"from {len(stocks)} stocks")
    show("Up or Down", "side")
    show("Hour the candle started", "hour")
    show("Busiest days", "day", 5)
    show("Busiest stocks", "symbol", 5)
    half = sorted(days.index)[len(days) // 2]
    show("Older days against newer days", np.where(picks["day"] < half, "older", "newer"))
    rest = picks[~picks["day"].isin(days.index[:3])]
    if len(rest):
        print(f"\nWithout the 3 busiest days: {len(rest)} calls, right {rest['right'].mean():.1%}, "
              f"money {rest['money'].mean():+.3%}")


def main(tf="1d"):
    bundle = engine.joblib.load(engine.OUT / f"{tf}.joblib")
    if "test_start" not in bundle:
        sys.exit("Retrain first: python -m marketpulse.multi.engine train")
    prices = engine.download(tf, engine.TF[tf][1], engine.symbols())
    labels = make_labels(prices, LabelConfig(min_threshold=engine.TF[tf][3]))
    if tf != "1d":  # same rule as training: no overnight jumps
        p = prices.sort_values(["symbol", "date"])
        nxt = p.groupby("symbol")["date"].shift(-1)
        labels = labels.merge(p.loc[nxt.dt.date == p["date"].dt.date, ["symbol", "date"]])
    data = build_features(prices).merge(labels, on=["symbol", "date"])
    data = data[data["date"] > bundle["test_start"]]  # only what the model never learned from
    data = data.dropna(subset=FEATURE_COLUMNS + ["label", "fwd_ret"])
    proba = bundle["calibrator"].transform(bundle["model"].predict_proba(data[FEATURE_COLUMNS]))
    cost = 0.0032 if tf == "1d" else 0.0010  # rough cost of one buy and sell

    print(f"\n{tf}: {len(data)} past cases the model did not learn from\n")
    print(f"{'how sure':<24}{'calls':>8}{'right':>8}{'guess':>8}{'money per trade':>18}")
    better = False
    for name, n, right, guess, money in table(data, proba, cost):
        if not n:
            print(f"{name:<24}{0:>8}")
            continue
        print(f"{name:<24}{n:>8}{right:>8.1%}{guess:>8.1%}{money:>+18.3%}")
        if name != GROUPS[0][0] and n >= 200 and right - guess >= .03 and money > 0:
            better = True
    print("\nANSWER:", "YES, it looks better when sure. Check again on newer days before trusting it."
          if better else "NO, being sure does not make it usefully better.")
    spread(data, proba, cost)


if __name__ == "__main__":
    main(*sys.argv[1:2])
