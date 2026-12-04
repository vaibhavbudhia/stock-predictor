import yfinance as yf

def get_daily_prices(symbol: str, period: str = "1y"):
    ticker = yf.Ticker(symbol)
    df = ticker.history(period=period, interval="1d")
    return df

if __name__ == "__main__":
    df = get_daily_prices("RELIANCE.NS")
    print(df.head())
    print(df.shape)
    print(df.dtypes)
    print(df.index.tz)
    df.to_csv("data/reliance_1d.csv")