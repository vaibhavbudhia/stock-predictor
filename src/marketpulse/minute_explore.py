import pandas as pd
import yfinance as yf

pd.set_option("display.width", 200)
pd.set_option("display.max_columns", None)

df = yf.Ticker("RELIANCE.NS").history(period="5d", interval="1m")

print("Rows:", len(df))
print("First:", df.index[0])
print("Last: ", df.index[-1])
print(df.head())
print()
print("Rows per day:")
print(df.groupby(df.index.date).size())