"""Month 5 Expanded Universe Registry — completely segregated from Month 1 `universe.py`.

Expands symbol coverage metadata beyond the 10-stock starter universe to a full
Nifty 50 constituent list (plus tier, sector, and index metadata) so the scanner,
live feeds, watchlists, and alerts can scale cleanly toward Nifty 100 / Nifty 500.

NOTE: Constituent lists change during semi-annual NSE index rebalancing.
For commercial deployment, replace this static registry with a licensed
instrument-master feed (Blueprint §6.1).
"""
from __future__ import annotations

from dataclasses import asdict, dataclass

from marketpulse.universe import SYMBOLS


@dataclass(frozen=True)
class InstrumentInfo:
    symbol: str
    name: str
    sector: str
    tier: str          # "starter_10" | "nifty_50"
    exchange: str = "NSE"
    in_starter_db: bool = False

    def to_dict(self) -> dict:
        return asdict(self)


STARTER_10_SYMBOLS: frozenset[str] = frozenset(SYMBOLS)

UNIVERSE_REGISTRY: tuple[InstrumentInfo, ...] = (
    # --- Starter 10 (ingested in Month 1 DB) ---
    InstrumentInfo("RELIANCE.NS", "Reliance Industries", "Energy & Telecom", "starter_10", in_starter_db=True),
    InstrumentInfo("HDFCBANK.NS", "HDFC Bank", "Financial Services", "starter_10", in_starter_db=True),
    InstrumentInfo("INFY.NS", "Infosys", "Information Technology", "starter_10", in_starter_db=True),
    InstrumentInfo("TCS.NS", "Tata Consultancy Services", "Information Technology", "starter_10", in_starter_db=True),
    InstrumentInfo("ICICIBANK.NS", "ICICI Bank", "Financial Services", "starter_10", in_starter_db=True),
    InstrumentInfo("SBIN.NS", "State Bank of India", "Financial Services", "starter_10", in_starter_db=True),
    InstrumentInfo("ITC.NS", "ITC", "Consumer Staples", "starter_10", in_starter_db=True),
    InstrumentInfo("LT.NS", "Larsen & Toubro", "Industrials & Infra", "starter_10", in_starter_db=True),
    InstrumentInfo("SUNPHARMA.NS", "Sun Pharmaceutical", "Healthcare", "starter_10", in_starter_db=True),
    InstrumentInfo("MARUTI.NS", "Maruti Suzuki India", "Automobiles", "starter_10", in_starter_db=True),
    # --- Expanded Nifty 50 constituents (40 additional) ---
    InstrumentInfo("AXISBANK.NS", "Axis Bank", "Financial Services", "nifty_50"),
    InstrumentInfo("KOTAKBANK.NS", "Kotak Mahindra Bank", "Financial Services", "nifty_50"),
    InstrumentInfo("INDUSINDBK.NS", "IndusInd Bank", "Financial Services", "nifty_50"),
    InstrumentInfo("BAJFINANCE.NS", "Bajaj Finance", "Financial Services", "nifty_50"),
    InstrumentInfo("BAJAJFINSV.NS", "Bajaj Finserv", "Financial Services", "nifty_50"),
    InstrumentInfo("HDFCLIFE.NS", "HDFC Life Insurance", "Financial Services", "nifty_50"),
    InstrumentInfo("SBILIFE.NS", "SBI Life Insurance", "Financial Services", "nifty_50"),
    InstrumentInfo("SHRIRAMFIN.NS", "Shriram Finance", "Financial Services", "nifty_50"),
    InstrumentInfo("HCLTECH.NS", "HCL Technologies", "Information Technology", "nifty_50"),
    InstrumentInfo("WIPRO.NS", "Wipro", "Information Technology", "nifty_50"),
    InstrumentInfo("TECHM.NS", "Tech Mahindra", "Information Technology", "nifty_50"),
    InstrumentInfo("BHARTIARTL.NS", "Bharti Airtel", "Telecom", "nifty_50"),
    InstrumentInfo("HINDUNILVR.NS", "Hindustan Unilever", "Consumer Staples", "nifty_50"),
    InstrumentInfo("NESTLEIND.NS", "Nestle India", "Consumer Staples", "nifty_50"),
    InstrumentInfo("BRITANNIA.NS", "Britannia Industries", "Consumer Staples", "nifty_50"),
    InstrumentInfo("TATACONSUM.NS", "Tata Consumer Products", "Consumer Staples", "nifty_50"),
    InstrumentInfo("TITAN.NS", "Titan Company", "Consumer Discretionary", "nifty_50"),
    InstrumentInfo("ASIANPAINT.NS", "Asian Paints", "Consumer Discretionary", "nifty_50"),
    InstrumentInfo("TRENT.NS", "Trent", "Consumer Discretionary", "nifty_50"),
    InstrumentInfo("M&M.NS", "Mahindra & Mahindra", "Automobiles", "nifty_50"),
    InstrumentInfo("TATAMOTORS.NS", "Tata Motors", "Automobiles", "nifty_50"),
    InstrumentInfo("BAJAJ-AUTO.NS", "Bajaj Auto", "Automobiles", "nifty_50"),
    InstrumentInfo("EICHERMOT.NS", "Eicher Motors", "Automobiles", "nifty_50"),
    InstrumentInfo("HEROMOTOCO.NS", "Hero MotoCorp", "Automobiles", "nifty_50"),
    InstrumentInfo("DRREDDY.NS", "Dr. Reddy's Laboratories", "Healthcare", "nifty_50"),
    InstrumentInfo("CIPLA.NS", "Cipla", "Healthcare", "nifty_50"),
    InstrumentInfo("DIVISLAB.NS", "Divi's Laboratories", "Healthcare", "nifty_50"),
    InstrumentInfo("APOLLOHOSP.NS", "Apollo Hospitals", "Healthcare", "nifty_50"),
    InstrumentInfo("NTPC.NS", "NTPC", "Utilities & Power", "nifty_50"),
    InstrumentInfo("POWERGRID.NS", "Power Grid Corporation", "Utilities & Power", "nifty_50"),
    InstrumentInfo("ONGC.NS", "Oil & Natural Gas Corp", "Energy & Telecom", "nifty_50"),
    InstrumentInfo("BPCL.NS", "Bharat Petroleum", "Energy & Telecom", "nifty_50"),
    InstrumentInfo("COALINDIA.NS", "Coal India", "Metals & Mining", "nifty_50"),
    InstrumentInfo("TATASTEEL.NS", "Tata Steel", "Metals & Mining", "nifty_50"),
    InstrumentInfo("JSWSTEEL.NS", "JSW Steel", "Metals & Mining", "nifty_50"),
    InstrumentInfo("HINDALCO.NS", "Hindalco Industries", "Metals & Mining", "nifty_50"),
    InstrumentInfo("ULTRACEMCO.NS", "UltraTech Cement", "Materials & Cement", "nifty_50"),
    InstrumentInfo("GRASIM.NS", "Grasim Industries", "Materials & Cement", "nifty_50"),
    InstrumentInfo("ADANIPORTS.NS", "Adani Ports & SEZ", "Industrials & Infra", "nifty_50"),
    InstrumentInfo("BEL.NS", "Bharat Electronics", "Industrials & Infra", "nifty_50"),
)

# Configured symbols that have no hand-written entry still appear (e.g. Nifty 500).
UNIVERSE_REGISTRY += tuple(
    InstrumentInfo(s, s.removesuffix(".NS"), "Unclassified", "configured", in_starter_db=True)
    for s in SYMBOLS
    if s not in {i.symbol for i in UNIVERSE_REGISTRY}
)

_BY_SYMBOL: dict[str, InstrumentInfo] = {i.symbol: i for i in UNIVERSE_REGISTRY}


def get_instrument(symbol: str) -> InstrumentInfo | None:
    return _BY_SYMBOL.get(symbol.upper())


def list_instruments(
    *,
    tier: str | None = None,
    sector: str | None = None,
    query: str | None = None,
    in_db_symbols: set[str] | None = None,
) -> list[dict]:
    items: list[dict] = []
    q = (query or "").strip().lower()
    sec = (sector or "").strip().lower()
    t = (tier or "").strip().lower()
    for info in UNIVERSE_REGISTRY:
        if t and t != "all" and info.tier != t:
            continue
        if sec and info.sector.lower() != sec:
            continue
        if q and q not in info.symbol.lower() and q not in info.name.lower() and q not in info.sector.lower():
            continue
        d = info.to_dict()
        d["in_starter_db"] = info.symbol in in_db_symbols if in_db_symbols is not None else info.in_starter_db
        items.append(d)
    return items


def list_sectors() -> list[dict]:
    counts: dict[str, int] = {}
    for info in UNIVERSE_REGISTRY:
        counts[info.sector] = counts.get(info.sector, 0) + 1
    return [{"sector": k, "count": v} for k, v in sorted(counts.items())]


def universe_summary(in_db_symbols: set[str] | None = None) -> dict:
    db_set = in_db_symbols if in_db_symbols is not None else set(STARTER_10_SYMBOLS)
    return {
        "total_symbols": len(UNIVERSE_REGISTRY),
        "starter_10_count": len(STARTER_10_SYMBOLS),
        "in_db_count": sum(1 for i in UNIVERSE_REGISTRY if i.symbol in db_set),
        "sectors": list_sectors(),
        "note": (
            "Static Nifty 50 constituent registry for Month 5 expanded coverage. "
            "Replace with a licensed NSE instrument-master feed before commercial use."
        ),
    }
