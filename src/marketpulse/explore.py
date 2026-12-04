import pandas as pd

pd.set_option("display.width", 200)
pd.set_option("display.max_columns", None)

df = pd.read_csv("data/reliance_1d.csv", index_col="Date", parse_dates=True)

df["return"] = df["Close"].pct_change()

print(df["return"].describe())
print("Biggest up day:", df["return"].idxmax(), df["return"].max())
print("Biggest down day:", df["return"].idxmin(), df["return"].min())
print("Missing values:", df.isna().sum().sum())


zero_days = df[df["return"] == 0]
print("Zero-return days:", len(zero_days))
print(zero_days[["Open", "High", "Low", "Close", "Volume"]])

i = df.index.get_loc(df["return"].idxmax())
print(df.iloc[i - 2 : i + 3][["Open", "High", "Low", "Close", "Volume", "Dividends", "Stock Splits"]])