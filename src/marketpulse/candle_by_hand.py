import pandas as pd
import yfinance as yf

df = yf.Ticker("RELIANCE.NS").history(period="5d", interval="1m")
first15 = df.iloc[:15]

print("Open  :", first15["Open"].iloc[0])
print("High  :", first15["High"].max())
print("Low   :", first15["Low"].min())
print("Close :", first15["Close"].iloc[-1])
print("Volume:", first15["Volume"].sum())

candles = df.resample("15min", origin="start_day", offset="9h15min").agg(
    {"Open": "first", "High": "max", "Low": "min", "Close": "last", "Volume": "sum"})
candles = candles.dropna(subset=["Open"])

print()
print("Number of 15-minute candles:", len(candles))
print(candles.head(2))