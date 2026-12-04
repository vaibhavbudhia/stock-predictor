import pandas as pd

def validate_daily(df: pd.DataFrame) -> pd.DataFrame:
    checks = pd.DataFrame(index=df.index)
    checks["zero_volume"] = df["Volume"] == 0
    checks["missing_value"] = df[["Open", "High", "Low", "Close"]].isna().any(axis=1)
    checks["high_below_low"] = df["High"] < df["Low"]
    checks["close_outside_range"] = (df["Close"] > df["High"]) | (df["Close"] < df["Low"])
    checks["duplicate_date"] = df.index.duplicated()
    return checks

HARD_FAILS = ["zero_volume", "missing_value", "high_below_low",
              "close_outside_range", "duplicate_date"]

def warnings_daily(df: pd.DataFrame) -> pd.DataFrame:
    w = pd.DataFrame(index=df.index)
    w["extreme_move"] = df["Close"].pct_change().abs() > 0.10
    return w

def clean_daily(df: pd.DataFrame):
    checks = validate_daily(df)
    bad = checks[HARD_FAILS].any(axis=1)
    return df[~bad], df[bad]

if __name__ == "__main__":
    df = pd.read_csv("data/reliance_1d.csv", index_col="Date", parse_dates=True)
    pd.set_option("display.width", 200)
    pd.set_option("display.max_columns", None)

    checks = validate_daily(df)
    print(checks.sum())
    print(df[checks.any(axis=1)])

    