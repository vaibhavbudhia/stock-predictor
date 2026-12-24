"""Month 5 WebSocket Broadcast Hub.

Manages active client sockets for real-time health, quote, signal, and alert
streaming from FastAPI to the React dashboard.
"""
from __future__ import annotations

import asyncio
import datetime as dt
from dataclasses import dataclass, field
from typing import Any

from fastapi import WebSocket


@dataclass
class _Client:
    websocket: WebSocket
    channels: set[str] = field(default_factory=lambda: {"health", "quotes", "signals", "alerts"})
    symbols: set[str] = field(default_factory=set)  # empty = all symbols


class WebSocketHub:
    def __init__(self) -> None:
        self._clients: list[_Client] = []
        self._lock = asyncio.Lock()

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        async with self._lock:
            self._clients.append(_Client(websocket=ws))

    async def disconnect(self, ws: WebSocket) -> None:
        async with self._lock:
            self._clients = [c for c in self._clients if c.websocket is not ws]

    async def update_subscription(
        self,
        ws: WebSocket,
        *,
        channels: list[str] | None = None,
        symbols: list[str] | None = None,
    ) -> None:
        async with self._lock:
            for c in self._clients:
                if c.websocket is ws:
                    if channels is not None:
                        c.channels = {ch.strip().lower() for ch in channels if ch.strip()}
                    if symbols is not None:
                        c.symbols = {s.strip().upper() for s in symbols if s.strip()}
                    break

    async def broadcast(self, channel: str, payload: Any, *, symbol: str | None = None) -> int:
        envelope = {
            "channel": channel,
            "timestamp_utc": dt.datetime.now(dt.timezone.utc).isoformat(),
            "data": payload,
        }
        async with self._lock:
            targets = list(self._clients)
        sent = 0
        dead: list[WebSocket] = []
        sym_u = symbol.upper() if symbol else None
        for client in targets:
            if channel not in client.channels:
                continue
            if sym_u and client.symbols and sym_u not in client.symbols:
                continue
            try:
                await client.websocket.send_json(envelope)
                sent += 1
            except Exception:
                dead.append(client.websocket)
        for ws in dead:
            await self.disconnect(ws)
        return sent

    async def connection_count(self) -> int:
        async with self._lock:
            return len(self._clients)
