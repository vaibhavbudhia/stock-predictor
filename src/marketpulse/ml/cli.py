"""Command-line plumbing shared by train.py and label_explore.py: how to choose and load
the price data (database, CSV file, or synthetic test data)."""
from __future__ import annotations

import argparse

import pandas as pd

from marketpulse.ml.data import clean_prices, load_prices_from_csv, load_prices_from_db
from marketpulse.ml.synthetic import make_synthetic_prices


def add_source_args(p: argparse.ArgumentParser) -> None:
    p.add_argument("--source", choices=["db", "csv", "synthetic"], default="db",
                   help="where prices come from (default: your Postgres database)")
    p.add_argument("--csv", help="path of a CSV file when --source csv")
    p.add_argument("--csv-symbol", help="symbol for a single-stock Yahoo CSV, e.g. RELIANCE.NS")
    p.add_argument("--symbols", nargs="*", help="restrict to these symbols (db source)")
    p.add_argument("--start", help="first date to load, YYYY-MM-DD (db source)")
    p.add_argument("--planted-signal", type=float, default=0.0,
                   help="synthetic source only: strength of a planted mean-reversion effect")
    p.add_argument("--seed", type=int, default=42)


def load_from_args(args) -> pd.DataFrame:
    """Return clean long-format prices according to the parsed arguments."""
    if args.source == "db":
        prices = load_prices_from_db(symbols=args.symbols, start=args.start)
    elif args.source == "csv":
        if not args.csv:
            raise SystemExit("--source csv needs --csv PATH")
        prices = load_prices_from_csv(args.csv, symbol=args.csv_symbol)
    else:
        prices = make_synthetic_prices(seed=args.seed, signal=args.planted_signal)
        print("NOTE: synthetic data. Results say nothing about real markets.")
    prices, rejected = clean_prices(prices)
    if rejected:
        print(f"Dropped {rejected} rows that failed the Month 1 hard-failure rules.")
    if prices.empty:
        raise SystemExit("no price rows were loaded")
    return prices
