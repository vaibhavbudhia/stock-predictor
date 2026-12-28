"""The Month 6 API plus the multi-timeframe route, which refreshes itself."""
import os
import threading
import time

import pandas as pd

from marketpulse.api.m6_app import create_app
from marketpulse.multi import engine, service
from marketpulse.multi.service import build_service
from marketpulse.universe import SYMBOLS
from marketpulse.services.freshness import is_trading_day

app = create_app(service=build_service())
busy = threading.Lock()


def last_saved():
    """When saved results are complete, a restart counts from then instead of refetching at once."""
    try:
        state = engine.latest()
        if state["updated"] and set(engine.TF) <= set(state["signals"]):
            return pd.Timestamp(state["updated"], tz="Asia/Kolkata").timestamp()
    except Exception as exc:
        print("could not read saved signals:", exc)
    return 0.0


last_try = last_saved()


def update():
    global last_try
    try:
        limit = int(os.environ.get("MULTI_LIMIT", "0")) or None
        engine.OUT.mkdir(parents=True, exist_ok=True)
        syms = engine.symbols()[:limit]
        syms += [s for s in SYMBOLS if s not in syms]  # the demo stocks are always included
        engine.refresh(syms, engine.latest())
    except Exception as exc:
        print("refresh failed:", exc)
    finally:
        last_try = time.time()  # count the wait from when the refresh ended
        busy.release()


def start_update(wait):
    """Start one background refresh unless one ran in the last `wait` seconds."""
    global last_try
    if time.time() - last_try > wait and busy.acquire(blocking=False):
        last_try = time.time()
        threading.Thread(target=update, daemon=True).start()


def auto_wait():
    """Refresh every 5 minutes in market hours, otherwise every 6 hours."""
    now = engine.now_ist()
    open_now = is_trading_day(now.date()) and 9 * 60 + 15 <= now.hour * 60 + now.minute <= 16 * 60
    return 300 if open_now else 6 * 3600


def keep_daily_prices_current():
    from marketpulse.multi.daily import update_daily_prices
    while True:
        try:
            updated, failed = update_daily_prices()
            if updated:
                service._PRICES.clear()
            print(f"daily prices: {len(updated)} updated, {len(failed)} failed")
        except Exception as exc:
            print("daily update failed:", exc)
        time.sleep(3600)


if os.environ.get("MARKETPULSE_DSN"):
    threading.Thread(target=keep_daily_prices_current, daemon=True).start()


def keep_signals_current():
    while True:  # other tabs depend on the refresh, even if the Nifty 500 tab is never opened
        start_update(auto_wait())
        time.sleep(60)


threading.Thread(target=keep_signals_current, daemon=True).start()


@app.post("/api/v1/multi/refresh")
def multi_refresh():
    start_update(60)
    return {"refreshing": busy.locked()}


@app.get("/api/v1/multi/signals")
def multi_signals():
    start_update(auto_wait())
    state = engine.latest()
    now = engine.now_ist()
    for tf, cells in state["signals"].items():
        for cell in cells.values():
            if engine.too_old(tf, pd.Timestamp(cell["candle"]), now):
                cell["signal"] = "Stale"
    state["refreshing"] = busy.locked()
    return state


@app.get("/api/v1/multi/stock/{symbol}")
def multi_stock(symbol: str):
    """All four timeframes for one stock."""
    sym = symbol.strip().upper()
    if not sym.endswith(".NS"):
        sym += ".NS"
    state = multi_signals()
    frames = {}
    for tf, cells in state["signals"].items():
        if sym in cells:
            frames[tf] = {**cells[sym], "report": state["timeframes"].get(tf)}
    return {"symbol": sym, "updated": state["updated"], "source": state.get("source"),
            "refreshing": state["refreshing"], "timeframes": frames}
