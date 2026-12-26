"""The Month 6 API plus the multi-timeframe route, which refreshes itself."""
import os
import threading
import time

import pandas as pd

from marketpulse.api.m6_app import create_app
from marketpulse.multi import engine

app = create_app()
busy = threading.Lock()
last_try = 0.0


def update():
    try:
        limit = int(os.environ.get("MULTI_LIMIT", "0")) or None
        engine.OUT.mkdir(parents=True, exist_ok=True)
        engine.refresh(engine.symbols()[:limit], engine.latest())
    except Exception as exc:
        print("refresh failed:", exc)
    finally:
        busy.release()


def start_update(wait):
    """Start one background refresh unless one ran in the last `wait` seconds."""
    global last_try
    if time.time() - last_try > wait and busy.acquire(blocking=False):
        last_try = time.time()
        threading.Thread(target=update, daemon=True).start()


@app.post("/api/v1/multi/refresh")
def multi_refresh():
    start_update(60)
    return {"refreshing": busy.locked()}


@app.get("/api/v1/multi/signals")
def multi_signals():
    start_update(300)
    state = engine.latest()
    now = engine.now_ist()
    for tf, cells in state["signals"].items():
        for cell in cells.values():
            if engine.too_old(tf, pd.Timestamp(cell["candle"]), now):
                cell["signal"] = "Stale"
    state["refreshing"] = busy.locked()
    return state
