"""Cost-aware backtest of the 1-day Nifty 500 model on the demo stocks.

  python -m marketpulse.multi.backtest

Uses only dates the model did not train or calibrate on. The result appears on the
Performance & Backtests tab.
"""
from marketpulse.ml.features import FEATURE_COLUMNS, build_features
from marketpulse.ml.labels import make_labels
from marketpulse.multi import engine
from marketpulse.services.backtest import run_backtest, write_backtest_report
from marketpulse.universe import SYMBOLS


def main():
    prices = engine.download("1d", engine.TF["1d"][1], engine.symbols())
    path = engine.OUT / "1d.joblib"
    bundle = engine.joblib.load(path) if path.exists() else {}
    name = "nifty500-1d"
    if "test_start" not in bundle:
        print("Saved model has no record of its test period; training a fresh copy for an honest test.")
        bundle, name = engine.train_one("1d", prices), "nifty500-1d-recipe"
    data = build_features(prices).merge(make_labels(prices), on=["symbol", "date"])
    data = data[(data["date"] > bundle["test_start"]) & data["symbol"].isin(SYMBOLS)]
    data = data.dropna(subset=FEATURE_COLUMNS + ["fwd_ret"]).reset_index(drop=True)
    proba = bundle["calibrator"].transform(bundle["model"].predict_proba(data[FEATURE_COLUMNS]))
    for i, col in enumerate(("cal_down", "cal_sideways", "cal_up")):
        data[col] = proba[:, i]
    report = run_backtest(data, model_name=name, prices=prices[prices["symbol"].isin(SYMBOLS)])
    json_path, _ = write_backtest_report(report)
    print(report["verdict"], "->", json_path)


if __name__ == "__main__":
    main()
