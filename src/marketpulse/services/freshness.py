"""Trading-calendar and data-freshness checks for Month 3.

Note: Month 1's `fresh_check.py` executes database queries at import time, and
`db.py:drop_open_session` has a typo (`18 * 6` instead of `18 * 60`). Rather than
mutating Month 1 files, this module reuses `nse_calendar.HOLIDAYS` safely and
implements the intended 6:00 PM IST cutoff properly.
"""
from __future__ import annotations

import datetime as dt
from zoneinfo import ZoneInfo

import pandas as pd

from marketpulse.nse_calendar import HOLIDAYS
from marketpulse.services.config import FreshnessConfig
from marketpulse.services.contracts import SymbolDataStatus

IST = ZoneInfo("Asia/Kolkata")
MARKET_CLOSE_HOUR = 15
MARKET_CLOSE_MINUTE = 30


def ensure_ist(now: dt.datetime | pd.Timestamp | None = None) -> dt.datetime:
    """Return a timezone-aware datetime in Asia/Kolkata."""
    if now is None:
        return dt.datetime.now(tz=IST)
    if isinstance(now, pd.Timestamp):
        if now.tzinfo is None:
            return now.tz_localize(IST).to_pydatetime()
        return now.tz_convert(IST).to_pydatetime()
    if now.tzinfo is None:
        return now.replace(tzinfo=IST)
    return now.astimezone(IST)


def is_trading_day(day: dt.date) -> bool:
    """True if `day` is a weekday not listed in `nse_calendar.HOLIDAYS`."""
    return day.weekday() < 5 and day.isoformat() not in HOLIDAYS


def last_expected_trading_day(
    now: dt.datetime | pd.Timestamp | None = None,
    cfg: FreshnessConfig | None = None,
) -> dt.date:
    """Most recent NSE trading day whose daily close should be finalized and stored.

    Before 18:00 IST (default), today's daily row is not trusted yet, so we step back
    to the previous trading day.
    """
    cfg = cfg or FreshnessConfig()
    now_ist = ensure_ist(now)
    day = now_ist.date()
    cutoff_minutes = cfg.safe_after_hour_ist * 60 + cfg.safe_after_minute_ist
    if now_ist.hour * 60 + now_ist.minute < cutoff_minutes:
        day -= dt.timedelta(days=1)
    while not is_trading_day(day):
        day -= dt.timedelta(days=1)
    return day


def next_trading_day(day: dt.date, steps: int = 1) -> dt.date:
    """Advance `steps` trading days forward, skipping weekends and NSE holidays."""
    if steps < 1:
        raise ValueError("steps must be >= 1")
    cur = day
    remaining = steps
    while remaining > 0:
        cur += dt.timedelta(days=1)
        if is_trading_day(cur):
            remaining -= 1
    return cur


def count_missing_trading_days(latest_date: dt.date, expected_date: dt.date) -> int:
    """Number of expected trading days strictly after `latest_date` up to `expected_date`."""
    if latest_date >= expected_date:
        return 0
    missing = 0
    cur = latest_date + dt.timedelta(days=1)
    while cur <= expected_date:
        if is_trading_day(cur):
            missing += 1
        cur += dt.timedelta(days=1)
    return missing


def compute_expiry(target_date: dt.date, timeframe: str = "1d") -> dt.datetime:
    """Return when a prediction expires (IST): target session close for daily forecasts."""
    if timeframe == "1d":
        return dt.datetime(
            target_date.year, target_date.month, target_date.day,
            MARKET_CLOSE_HOUR, MARKET_CLOSE_MINUTE, tzinfo=IST,
        )
    # Placeholder mapping for intraday horizons once licensed intraday history exists
    return dt.datetime(
        target_date.year, target_date.month, target_date.day,
        MARKET_CLOSE_HOUR, MARKET_CLOSE_MINUTE, tzinfo=IST,
    )


def assess_symbol_freshness(
    symbol: str,
    latest_date: dt.date | None,
    row_count: int = 0,
    quarantined_count: int = 0,
    now: dt.datetime | pd.Timestamp | None = None,
    cfg: FreshnessConfig | None = None,
) -> SymbolDataStatus:
    """Classify one symbol's stored history as fresh / delayed / incomplete / stale / unavailable."""
    cfg = cfg or FreshnessConfig()
    expected = last_expected_trading_day(now, cfg)

    if latest_date is None or row_count <= 0:
        return SymbolDataStatus(
            symbol=symbol,
            data_status="unavailable",
            reason="no stored daily price rows",
            expected_date=expected,
            latest_date=None,
            stale_trading_days=None,
            row_count=0,
            quarantined_count=quarantined_count,
        )

    if row_count < cfg.min_history_rows:
        missing = count_missing_trading_days(latest_date, expected)
        return SymbolDataStatus(
            symbol=symbol,
            data_status="incomplete",
            reason=f"only {row_count} rows stored (need >= {cfg.min_history_rows} for features)",
            expected_date=expected,
            latest_date=latest_date,
            stale_trading_days=missing,
            row_count=row_count,
            quarantined_count=quarantined_count,
        )

    missing = count_missing_trading_days(latest_date, expected)
    if missing == 0:
        return SymbolDataStatus(
            symbol=symbol,
            data_status="fresh",
            reason=f"up to date at {latest_date.isoformat()}",
            expected_date=expected,
            latest_date=latest_date,
            stale_trading_days=0,
            row_count=row_count,
            quarantined_count=quarantined_count,
        )
    if missing <= cfg.max_delayed_trading_days:
        return SymbolDataStatus(
            symbol=symbol,
            data_status="delayed",
            reason=f"{missing} trading day(s) behind expected {expected.isoformat()}",
            expected_date=expected,
            latest_date=latest_date,
            stale_trading_days=missing,
            row_count=row_count,
            quarantined_count=quarantined_count,
        )
    return SymbolDataStatus(
        symbol=symbol,
        data_status="stale",
        reason=f"{missing} trading days behind expected {expected.isoformat()}",
        expected_date=expected,
        latest_date=latest_date,
        stale_trading_days=missing,
        row_count=row_count,
        quarantined_count=quarantined_count,
    )
