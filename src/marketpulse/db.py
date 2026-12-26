import os
import psycopg
from marketpulse.candles import make_candles

DEFAULT_DSN = "host=localhost port=5432 dbname=marketpulse user=postgres password=devpassword"
DSN = os.environ.get("MARKETPULSE_DSN", DEFAULT_DSN)

SCHEMA = """
CREATE TABLE IF NOT EXISTS daily_prices (
    symbol TEXT NOT NULL,
    trade_date DATE NOT NULL,
    open DOUBLE PRECISION,
    high DOUBLE PRECISION,
    low DOUBLE PRECISION,
    close DOUBLE PRECISION,
    volume BIGINT,
    ingested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (symbol, trade_date)
);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'timescaledb') THEN
        PERFORM create_hypertable(
            'daily_prices', 'trade_date',
            chunk_time_interval => INTERVAL '1 year',
            if_not_exists => TRUE
        );
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS quarantine (
    symbol TEXT NOT NULL,
    trade_date DATE NOT NULL,
    reason TEXT NOT NULL,
    open DOUBLE PRECISION,
    high DOUBLE PRECISION,
    low DOUBLE PRECISION,
    close DOUBLE PRECISION,
    volume BIGINT,
    ingested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (symbol, trade_date)
);

CREATE TABLE IF NOT EXISTS candles (
    symbol TEXT NOT NULL,
    timeframe TEXT NOT NULL,
    ts TIMESTAMPTZ NOT NULL,
    open DOUBLE PRECISION,
    high DOUBLE PRECISION,
    low DOUBLE PRECISION,
    close DOUBLE PRECISION,
    volume BIGINT,
    bars INTEGER NOT NULL,
    ingested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (symbol, timeframe, ts)
);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'timescaledb') THEN
        PERFORM create_hypertable(
            'candles', 'ts',
            chunk_time_interval => INTERVAL '7 days',
            if_not_exists => TRUE
        );
    END IF;
END $$;
"""

def connect():
    con = psycopg.connect(DSN)
    con.execute(SCHEMA)
    con.commit()
    return con

import pandas as pd
from marketpulse.validate import clean_daily, validate_daily, HARD_FAILS

def drop_open_session(df, now):
    if now.hour * 60 + now.minute >= 18 * 60:
        return df
    return df[df.index.date != now.date()]

def num(x, cast=float):
    return None if pd.isna(x) else cast(x)

def load_symbol(con, symbol, df, now=None):
    now = now or pd.Timestamp.now(tz="Asia/Kolkata")
    df = drop_open_session(df, now)
    checks = validate_daily(df)
    clean, bad = clean_daily(df)

    good_rows = [(symbol, d.date(), r.Open, r.High, r.Low, r.Close, int(r.Volume))
                 for d, r in clean.iterrows()]
    bad_rows = []
    for d, r in bad.iterrows():
        reason = ", ".join(c for c in HARD_FAILS if checks.loc[d, c])
        bad_rows.append((symbol, d.date(), reason, num(r.Open), num(r.High),
                         num(r.Low), num(r.Close), num(r.Volume, int)))

    with con.cursor() as cur:
        cur.executemany(
            "INSERT INTO daily_prices (symbol, trade_date, open, high, low, close, volume) "
            "VALUES (%s, %s, %s, %s, %s, %s, %s) "
            "ON CONFLICT (symbol, trade_date) DO NOTHING", good_rows)
        inserted = cur.rowcount
        cur.executemany(
            "INSERT INTO quarantine (symbol, trade_date, reason, open, high, low, close, volume) "
            "VALUES (%s, %s, %s, %s, %s, %s, %s, %s) "
            "ON CONFLICT (symbol, trade_date) DO NOTHING", bad_rows)
        quarantined = cur.rowcount
    con.commit()
    return inserted, quarantined

def only_finished(candles, rule, now):
    ends = candles.index + pd.Timedelta(rule)
    return candles[ends <= now]

def save_candles(con, symbol, timeframe, rule, df, now=None):
    now = now or pd.Timestamp.now(tz="Asia/Kolkata")
    candles = only_finished(make_candles(df, rule), rule, now)
    rows = [(symbol, timeframe, t.to_pydatetime(), r.Open, r.High, r.Low,
             r.Close, int(r.Volume), int(r.bars))
            for t, r in candles.iterrows()]
    with con.cursor() as cur:
        cur.executemany(
            "INSERT INTO candles (symbol, timeframe, ts, open, high, low, close, volume, bars) "
            "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s) "
            "ON CONFLICT (symbol, timeframe, ts) DO NOTHING", rows)
        inserted = cur.rowcount
    con.commit()
    return inserted

if __name__ == "__main__":
    from marketpulse.fetch import get_daily_prices
    from marketpulse.universe import SYMBOLS
    con = connect()
    for sym in SYMBOLS:
        inserted, quarantined = load_symbol(con, sym, get_daily_prices(sym))
        print(f"{sym}: {inserted} inserted, {quarantined} quarantined")