"""Nifty 500 signals on 5m, 15m, 1h and 1d candles.

  python -m marketpulse.multi.engine train   # once, then weekly
  python -m marketpulse.multi.engine run     # leave running in market hours
"""
import argparse, json, os, time, urllib.request
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from xgboost import XGBClassifier

from marketpulse.services.freshness import last_expected_trading_day
from marketpulse.universe import SYMBOLS
from marketpulse.ml.calibration import ProbabilityCalibrator
from marketpulse.ml.config import LabelConfig
from marketpulse.ml.features import FEATURE_COLUMNS, build_features
from marketpulse.ml.labels import make_labels

OUT = Path("data/multi")
LIST_URL = "https://nsearchives.nseindia.com/content/indices/ind_nifty500list.csv"
# candle minutes, training history, live history, smallest move counted as up/down
TF = {"5m": (5, "60d", "5d", 0.0007), "15m": (15, "60d", "10d", 0.001),
      "1h": (60, "730d", "60d", 0.002), "1d": (375, "5y", "1y", 0.002)}
NAMES = ("Down", "Sideways", "Up")


def db(sql, args=()):
    """Run one statement on the shared database (Neon) and return the first row."""
    import psycopg
    with psycopg.connect(os.environ["MARKETPULSE_DSN"]) as con:
        con.execute("CREATE TABLE IF NOT EXISTS multi_signals (id int PRIMARY KEY, payload text)")
        cur = con.execute(sql, args)
        return cur.fetchone() if cur.description else None


_saved = {}  # key -> (time read, JSON text): pages poll often, so don't re-download each time


def save(key, name, value):
    """Keep a small JSON value in Neon, or in a local file without a database."""
    if os.environ.get("MARKETPULSE_DSN"):
        db("INSERT INTO multi_signals VALUES (%s, %s) "
           "ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload", (key, json.dumps(value)))
        _saved[key] = (time.time(), json.dumps(value))
    else:
        tmp = OUT / (name + ".tmp")
        tmp.write_text(json.dumps(value))
        tmp.replace(OUT / name)


def load(key, name):
    if os.environ.get("MARKETPULSE_DSN"):
        if key not in _saved or time.time() - _saved[key][0] > 600:
            row = db("SELECT payload FROM multi_signals WHERE id = %s", (key,))
            _saved[key] = (time.time(), row[0] if row else "null")
        return json.loads(_saved[key][1])  # a fresh copy, safe for callers to change
    path = OUT / name
    return json.loads(path.read_text()) if path.exists() else None


def publish(state):
    save(1, "signals.json", state)


def latest():
    return load(1, "signals.json") or {"updated": None, "timeframes": {}, "signals": {}}


def symbols():
    local = Path("data/nifty500.csv")
    if not local.exists():
        req = urllib.request.Request(LIST_URL, headers={"User-Agent": "Mozilla/5.0"})
        raw = urllib.request.urlopen(req, timeout=30).read()
        local.parent.mkdir(exist_ok=True)
        local.write_bytes(raw)
    return [s.strip() + ".NS" for s in pd.read_csv(local)["Symbol"]]


def now_ist():
    return pd.Timestamp.now(tz="Asia/Kolkata").tz_localize(None)


def completed(df, tf, now):
    """Drop the candle that is still forming."""
    if tf == "1d":
        end = df["date"].dt.normalize() + pd.Timedelta(hours=15, minutes=30)
    else:
        end = df["date"] + pd.Timedelta(minutes=TF[tf][0])
        close = df["date"].dt.normalize() + pd.Timedelta(hours=15, minutes=30)
        end = end.where(end < close, close)
    return df[end <= now]


def download(tf, period, syms):
    """Zerodha if you have logged in today, otherwise free Yahoo data."""
    from marketpulse.multi import kite
    token = kite.today_token()
    if token:
        return kite.download(tf, period, syms, token)
    import yfinance as yf
    parts = []
    for i in range(0, len(syms), 50):
        chunk = syms[i:i + 50]
        raw = yf.download(chunk, period=period, interval=tf, group_by="ticker",
                          auto_adjust=True, progress=False, threads=True)
        for s in chunk:
            if raw.empty or s not in raw.columns.get_level_values(0):
                continue
            g = raw[s].dropna().rename(columns=str.lower)
            if g.empty:
                continue
            idx = g.index
            if idx.tz is not None:
                idx = idx.tz_convert("Asia/Kolkata").tz_localize(None)
            parts.append(g[["open", "high", "low", "close", "volume"]]
                         .assign(symbol=s, date=idx).reset_index(drop=True))
        time.sleep(1)
    if not parts:
        raise RuntimeError(f"No {tf} data downloaded")
    return completed(pd.concat(parts, ignore_index=True), tf, now_ist())


def train_one(tf, prices):
    cfg = LabelConfig(min_threshold=TF[tf][3])
    labels = make_labels(prices, cfg)
    if tf != "1d":  # never predict across the overnight gap
        p = prices.sort_values(["symbol", "date"]).reset_index(drop=True)
        day = p["date"].dt.date
        same = day.eq(day.groupby(p["symbol"]).shift(-1))
        labels.loc[~same.to_numpy(), "label"] = np.nan
    data = build_features(prices).merge(labels, on=["symbol", "date"]).dropna(
        subset=FEATURE_COLUMNS + ["label"])
    times = np.sort(data["date"].unique())
    a, b = times[int(len(times) * .7)], times[int(len(times) * .85)]
    tr = data[data["date"] < a]
    cal = data[(data["date"] > a) & (data["date"] < b)]
    test = data[data["date"] > b]
    model = XGBClassifier(n_estimators=200, max_depth=4, learning_rate=.03,
                          subsample=.8, min_child_weight=50)
    model.fit(tr[FEATURE_COLUMNS], tr["label"].astype(int))
    calib = ProbabilityCalibrator().fit(
        model.predict_proba(cal[FEATURE_COLUMNS]), cal["label"].astype(int).to_numpy())
    proba = calib.transform(model.predict_proba(test[FEATURE_COLUMNS]))
    y = test["label"].astype(int).to_numpy()
    common = int(tr["label"].mode()[0])
    report = {"test_rows": len(y), "accuracy": float((proba.argmax(1) == y).mean()),
              "baseline": float((y == common).mean())}
    return {"model": model, "calibrator": calib, "report": report, "test_start": b}


def too_old(tf, when, now):
    if tf == "1d":  # compare trading days, so weekends and holidays don't count as delay
        return when.date() < last_expected_trading_day(now)
    # allow for candle length plus the free feed's delay
    return now - when > pd.Timedelta(minutes=2 * TF[tf][0] + 20)


def predict(tf, bundle, prices, now):
    feat = build_features(prices).dropna(subset=FEATURE_COLUMNS)
    last = feat.groupby("symbol").tail(1)
    proba = bundle["calibrator"].transform(bundle["model"].predict_proba(last[FEATURE_COLUMNS]))
    out = {}
    for sym, when, p in zip(last["symbol"], last["date"], proba):
        top, second = np.sort(p)[::-1][:2]
        if too_old(tf, when, now):
            signal = "Stale"
        elif top < .45 or top - second < .05:
            signal = "No signal"
        else:
            signal = NAMES[int(p.argmax())]
        out[sym] = {"signal": signal, "confidence": round(float(top), 3), "candle": str(when),
                    "probs": [round(float(x), 3) for x in p]}
    # simple trend rule for every stock: last move and 20-candle average point the same way
    for sym, last_move, vs_average in zip(last["symbol"], last["ret_1"], last["sma_ratio_20"]):
        up, down = last_move > 0 and vs_average > 0, last_move < 0 and vs_average < 0
        out[sym]["trend"] = "Bullish" if up else "Bearish" if down else "Mixed"
    path = OUT / "bigmove.joblib"
    if tf == "1d" and path.exists():
        big = joblib.load(path)
        score = big["model"].predict_proba(last[FEATURE_COLUMNS])[:, 1]
        for sym, value in zip(last["symbol"], score):
            out[sym]["big_move"] = bool(value >= big["cut"])
    # keep the inputs for the demo stocks, so other tabs can explain these exact results
    for _, row in last[last["symbol"].isin(SYMBOLS)].iterrows():
        out[row["symbol"]]["features"] = {c: float(row[c]) for c in FEATURE_COLUMNS}
    return out


def refresh(syms, state):
    from marketpulse.multi import kite
    state["source"] = "Zerodha" if kite.today_token() else "Yahoo (delayed)"
    for tf in TF:
        path = OUT / f"{tf}.joblib"
        if not path.exists():
            continue
        try:
            bundle = joblib.load(path)
            state["timeframes"][tf] = bundle["report"]
            if tf == "1d" and (OUT / "bigmove.joblib").exists():
                state["bigmove"] = joblib.load(OUT / "bigmove.joblib")["report"]
            state["signals"][tf] = predict(tf, bundle, download(tf, TF[tf][2], syms), now_ist())
        except Exception as exc:  # one failed timeframe must not stop the rest
            print(tf, "failed:", exc)
            state["signals"].pop(tf, None)
        state["updated"] = str(now_ist())[:19]
        publish(state)  # show each timeframe as soon as it is ready


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("command", choices=["train", "run"])
    ap.add_argument("--limit", type=int, help="only the first N stocks, for a quick trial")
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    syms = symbols()[:args.limit]
    if args.command == "train":
        for tf in TF:
            bundle = train_one(tf, download(tf, TF[tf][1], syms))
            joblib.dump(bundle, OUT / f"{tf}.joblib")
            print(tf, bundle["report"])
        return
    state = {"timeframes": {}, "signals": {}}
    while True:
        refresh(syms, state)
        print("updated", state["updated"])
        time.sleep(300)


if __name__ == "__main__":
    main()
