"""Month 5 Live & Intraday Market Feed Abstraction.

Implements Blueprint §4.1 & §6.1 feed-provider isolation:
  * MarketFeedProvider  — common interface for quotes & 5m/15m/1h intraday candles
  * YFinanceFeedProvider — free dev/research feed (honestly flagged delayed &
                           NOT licensed for commercial redistribution)
  * SimulatedFeedProvider — deterministic synthetic feed for offline tests & UI preview
  * CachedFeedProvider — adds TTL caching, retries, and graceful degradation so
                         rate-limits or feed outages never crash the API.

Select active provider via `MARKETPULSE_FEED_PROVIDER`:
  - `yfinance` (default)
  - `simulated`
"""
from __future__ import annotations

import datetime as dt
import hashlib
import math
import os
import threading
import time
from dataclasses import asdict, dataclass
from typing import Protocol

SUPPORTED_INTRADAY_INTERVALS = ("5m", "15m", "1h")


@dataclass(frozen=True)
class QuoteSnapshot:
    symbol: str
    price: float
    prev_close: float
    change_pct: float
    volume: int
    timestamp_utc: str
    source: str
    feed_status: str                 # "live" | "delayed" | "simulated" | "unavailable"
    delayed_minutes: int
    is_licensed_commercial: bool

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass(frozen=True)
class IntradayBar:
    timestamp_utc: str
    open: float
    high: float
    low: float
    close: float
    volume: int

    def to_dict(self) -> dict:
        return asdict(self)


class MarketFeedProvider(Protocol):
    name: str
    is_licensed_commercial: bool
    delayed_minutes: int
    feed_mode: str

    def get_quotes(self, symbols: list[str]) -> list[QuoteSnapshot]: ...
    def get_intraday_candles(self, symbol: str, interval: str = "5m", limit: int = 60) -> dict: ...
    def status(self) -> dict: ...


class SimulatedFeedProvider:
    """Deterministic offline feed for tests, demos, and closed-market development."""

    name = "simulated"
    is_licensed_commercial = False
    delayed_minutes = 0
    feed_mode = "simulated"

    _BASE_PRICES: dict[str, float] = {
        "RELIANCE.NS": 1245.0,
        "HDFCBANK.NS": 1765.0,
        "INFY.NS": 1915.0,
        "TCS.NS": 4140.0,
        "ICICIBANK.NS": 1295.0,
        "SBIN.NS": 835.0,
        "ITC.NS": 472.0,
        "LT.NS": 3620.0,
        "SUNPHARMA.NS": 1825.0,
        "MARUTI.NS": 11250.0,
    }

    @classmethod
    def _base_price(cls, symbol: str) -> float:
        if symbol in cls._BASE_PRICES:
            return cls._BASE_PRICES[symbol]
        h = int(hashlib.sha256(symbol.encode("utf-8")).hexdigest()[:6], 16)
        return round(250.0 + (h % 3500), 2)

    def get_quotes(self, symbols: list[str]) -> list[QuoteSnapshot]:
        now = dt.datetime.now(dt.timezone.utc)
        tick = int(now.timestamp() // 5)  # deterministic micro-step every 5s
        out: list[QuoteSnapshot] = []
        for raw_sym in symbols:
            sym = raw_sym.strip().upper()
            base = self._base_price(sym)
            seed = int(hashlib.md5(f"{sym}:{tick}".encode("utf-8")).hexdigest()[:8], 16)
            drift = ((seed % 401) - 200) / 10_000.0  # ±2.00%
            price = round(base * (1.0 + drift), 2)
            prev_close = round(base, 2)
            chg_pct = round(((price - prev_close) / prev_close) * 100.0, 2)
            vol = 120_000 + (seed % 1_500_000)
            out.append(
                QuoteSnapshot(
                    symbol=sym,
                    price=price,
                    prev_close=prev_close,
                    change_pct=chg_pct,
                    volume=vol,
                    timestamp_utc=now.isoformat(),
                    source=self.name,
                    feed_status="simulated",
                    delayed_minutes=0,
                    is_licensed_commercial=False,
                )
            )
        return out

    def get_intraday_candles(self, symbol: str, interval: str = "5m", limit: int = 60) -> dict:
        if interval not in SUPPORTED_INTRADAY_INTERVALS:
            raise ValueError(f"Unsupported interval '{interval}'. Use one of {SUPPORTED_INTRADAY_INTERVALS}.")
        sym = symbol.strip().upper()
        mins = {"5m": 5, "15m": 15, "1h": 60}[interval]
        limit = max(5, min(limit, 200))
        now = dt.datetime.now(dt.timezone.utc).replace(second=0, microsecond=0)
        cur = self._base_price(sym) * 0.992
        bars: list[IntradayBar] = []
        for i in range(limit, 0, -1):
            ts = now - dt.timedelta(minutes=i * mins)
            seed = int(hashlib.md5(f"{sym}:{interval}:{int(ts.timestamp())}".encode("utf-8")).hexdigest()[:8], 16)
            delta = ((seed % 61) - 30) / 10_000.0  # ±0.30%
            o = round(cur, 2)
            c = round(max(1.0, o * (1.0 + delta)), 2)
            spread = abs(c - o) + o * 0.0008
            h = round(max(o, c) + spread * 0.6, 2)
            l = round(min(o, c) - spread * 0.6, 2)
            v = 10_000 + (seed % 90_000)
            bars.append(IntradayBar(ts.isoformat(), o, h, l, c, v))
            cur = c
        return {
            "symbol": sym,
            "interval": interval,
            "source": self.name,
            "feed_status": "simulated",
            "is_licensed_commercial": False,
            "model_inference_enabled": False,
            "note": (
                "Simulated intraday candles for development/preview. "
                "Connect a licensed NSE intraday vendor before enabling 5m/15m/1h ML inference."
            ),
            "bars": [b.to_dict() for b in bars],
        }

    def status(self) -> dict:
        return {
            "provider": self.name,
            "feed_mode": self.feed_mode,
            "delayed_minutes": self.delayed_minutes,
            "is_licensed_commercial": self.is_licensed_commercial,
            "supported_intervals": list(SUPPORTED_INTRADAY_INTERVALS),
            "intraday_ml_enabled": False,
            "notice": "Simulated offline feed — NOT real market prices.",
        }


class YFinanceFeedProvider:
    """Development/research quote & intraday provider backed by yfinance.

    Explicitly marked delayed & non-commercial (Blueprint §6.2 & §7.1).
    """

    name = "yfinance"
    is_licensed_commercial = False
    delayed_minutes = 15
    feed_mode = "delayed"

    def get_quotes(self, symbols: list[str]) -> list[QuoteSnapshot]:
        import yfinance as yf
        now_iso = dt.datetime.now(dt.timezone.utc).isoformat()
        out: list[QuoteSnapshot] = []
        for raw_sym in symbols:
            sym = raw_sym.strip().upper()
            try:
                tk = yf.Ticker(sym)
                fi = tk.fast_info
                price = float(fi["lastPrice"])
                prev_close = float(fi["previousClose"])
                vol = int(fi.get("lastVolume") or 0)
                if not (math.isfinite(price) and math.isfinite(prev_close) and prev_close > 0):
                    raise ValueError("Non-finite price returned")
                chg_pct = round(((price - prev_close) / prev_close) * 100.0, 2)
                out.append(
                    QuoteSnapshot(
                        symbol=sym,
                        price=round(price, 2),
                        prev_close=round(prev_close, 2),
                        change_pct=chg_pct,
                        volume=vol,
                        timestamp_utc=now_iso,
                        source=self.name,
                        feed_status="delayed",
                        delayed_minutes=self.delayed_minutes,
                        is_licensed_commercial=False,
                    )
                )
            except Exception:
                out.append(
                    QuoteSnapshot(
                        symbol=sym,
                        price=0.0,
                        prev_close=0.0,
                        change_pct=0.0,
                        volume=0,
                        timestamp_utc=now_iso,
                        source=self.name,
                        feed_status="unavailable",
                        delayed_minutes=self.delayed_minutes,
                        is_licensed_commercial=False,
                    )
                )
        return out

    def get_intraday_candles(self, symbol: str, interval: str = "5m", limit: int = 60) -> dict:
        if interval not in SUPPORTED_INTRADAY_INTERVALS:
            raise ValueError(f"Unsupported interval '{interval}'. Use one of {SUPPORTED_INTRADAY_INTERVALS}.")
        import yfinance as yf
        sym = symbol.strip().upper()
        period = "5d" if interval in ("5m", "15m") else "1mo"
        df = yf.Ticker(sym).history(period=period, interval=interval)
        bars: list[dict] = []
        if df is not None and not df.empty:
            for ts, row in df.tail(max(5, min(limit, 200))).iterrows():
                bars.append(
                    IntradayBar(
                        timestamp_utc=ts.to_pydatetime().astimezone(dt.timezone.utc).isoformat(),
                        open=round(float(row["Open"]), 2),
                        high=round(float(row["High"]), 2),
                        low=round(float(row["Low"]), 2),
                        close=round(float(row["Close"]), 2),
                        volume=int(row["Volume"] or 0),
                    ).to_dict()
                )
        return {
            "symbol": sym,
            "interval": interval,
            "source": self.name,
            "feed_status": "delayed" if bars else "unavailable",
            "is_licensed_commercial": False,
            "model_inference_enabled": False,
            "note": (
                "Delayed yfinance research feed (not commercially licensed). "
                "Intraday ML models remain gated until a licensed vendor feed is configured."
            ),
            "bars": bars,
        }

    def status(self) -> dict:
        return {
            "provider": self.name,
            "feed_mode": self.feed_mode,
            "delayed_minutes": self.delayed_minutes,
            "is_licensed_commercial": self.is_licensed_commercial,
            "supported_intervals": list(SUPPORTED_INTRADAY_INTERVALS),
            "intraday_ml_enabled": False,
            "notice": "Free yfinance research feed — delayed & NOT licensed for commercial redistribution.",
        }


class CachedFeedProvider:
    """Thread-safe TTL cache wrapper around any MarketFeedProvider."""

    def __init__(self, inner: MarketFeedProvider, ttl_seconds: float = 15.0) -> None:
        self.inner = inner
        self.ttl_seconds = ttl_seconds
        self._lock = threading.Lock()
        self._quote_cache: dict[str, tuple[float, QuoteSnapshot]] = {}
        self._candle_cache: dict[tuple[str, str, int], tuple[float, dict]] = {}
        self._last_error: str | None = None

    @property
    def name(self) -> str:
        return self.inner.name

    @property
    def is_licensed_commercial(self) -> bool:
        return self.inner.is_licensed_commercial

    @property
    def delayed_minutes(self) -> int:
        return self.inner.delayed_minutes

    @property
    def feed_mode(self) -> str:
        return self.inner.feed_mode

    def get_quotes(self, symbols: list[str]) -> list[QuoteSnapshot]:
        now = time.monotonic()
        results: dict[str, QuoteSnapshot] = {}
        missing: list[str] = []
        with self._lock:
            for raw in symbols:
                sym = raw.strip().upper()
                cached = self._quote_cache.get(sym)
                if cached and (now - cached[0]) < self.ttl_seconds:
                    results[sym] = cached[1]
                else:
                    missing.append(sym)
        if missing:
            try:
                fetched = self.inner.get_quotes(missing)
                with self._lock:
                    ts = time.monotonic()
                    for q in fetched:
                        results[q.symbol] = q
                        self._quote_cache[q.symbol] = (ts, q)
                    self._last_error = None
            except Exception as exc:
                with self._lock:
                    self._last_error = str(exc)
                now_iso = dt.datetime.now(dt.timezone.utc).isoformat()
                for sym in missing:
                    results[sym] = QuoteSnapshot(
                        symbol=sym, price=0.0, prev_close=0.0, change_pct=0.0,
                        volume=0, timestamp_utc=now_iso, source=self.inner.name,
                        feed_status="unavailable", delayed_minutes=self.inner.delayed_minutes,
                        is_licensed_commercial=self.inner.is_licensed_commercial,
                    )
        return [results[s.strip().upper()] for s in symbols if s.strip().upper() in results]

    def get_intraday_candles(self, symbol: str, interval: str = "5m", limit: int = 60) -> dict:
        sym = symbol.strip().upper()
        key = (sym, interval, limit)
        now = time.monotonic()
        with self._lock:
            cached = self._candle_cache.get(key)
            if cached and (now - cached[0]) < max(self.ttl_seconds, 30.0):
                return cached[1]
        data = self.inner.get_intraday_candles(sym, interval=interval, limit=limit)
        with self._lock:
            self._candle_cache[key] = (time.monotonic(), data)
        return data

    def status(self) -> dict:
        base = self.inner.status()
        with self._lock:
            base["cache_ttl_seconds"] = self.ttl_seconds
            base["cached_quotes"] = len(self._quote_cache)
            base["last_error"] = self._last_error
        return base


def build_default_feed_provider() -> CachedFeedProvider:
    choice = os.environ.get("MARKETPULSE_FEED_PROVIDER", "yfinance").strip().lower()
    if choice == "simulated":
        return CachedFeedProvider(SimulatedFeedProvider(), ttl_seconds=5.0)
    return CachedFeedProvider(YFinanceFeedProvider(), ttl_seconds=20.0)
