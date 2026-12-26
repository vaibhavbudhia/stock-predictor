"""The Month 6 API plus one route for the multi-timeframe screen."""
from marketpulse.api.m6_app import create_app
from marketpulse.multi.engine import latest

app = create_app()


@app.get("/api/v1/multi/signals")
def multi_signals():
    return latest()
