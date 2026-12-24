"""Month 5 Signal-Change & Data-Quality Alerts Engine (Blueprint §3.6 & §9.1).

Detects and persists meaningful state transitions from prediction snapshots:
  * signal_change        — e.g. `No-signal` -> `Bullish`, `Bullish` -> `Bearish`
  * data_quality_drop    — e.g. `fresh` -> `stale` / `unavailable`
  * high_confidence_move — top calibrated probability crosses threshold (>= 0.60)

Deduplicates transitions using a deterministic key so polling/scheduler runs
never flood users with duplicate alerts.
"""
from __future__ import annotations

import datetime as dt
import hashlib
from dataclasses import asdict, dataclass
from typing import Protocol

from marketpulse.services.contracts import PredictionContract


@dataclass(frozen=True)
class AlertRecord:
    alert_id: str
    symbol: str
    alert_type: str      # "signal_change" | "data_quality_drop" | "high_confidence"
    severity: str        # "info" | "warning" | "critical"
    title: str
    message: str
    previous_state: str | None
    new_state: str
    model_version: str
    as_of_date: str
    created_at: str
    acknowledged: bool = False

    def to_dict(self) -> dict:
        return asdict(self)


def _alert_id(symbol: str, alert_type: str, prev: str | None, new: str, as_of_date: str, model_version: str) -> str:
    raw = f"{symbol}|{alert_type}|{prev or ''}|{new}|{as_of_date}|{model_version}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:20]


ALERTS_SCHEMA = """
CREATE TABLE IF NOT EXISTS mp_alerts (
    alert_id TEXT PRIMARY KEY,
    symbol TEXT NOT NULL,
    alert_type TEXT NOT NULL,
    severity TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    previous_state TEXT,
    new_state TEXT NOT NULL,
    model_version TEXT NOT NULL,
    as_of_date TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    acknowledged BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS idx_mp_alerts_created ON mp_alerts (created_at DESC);
"""


class AlertStore(Protocol):
    def add_alerts(self, alerts: list[AlertRecord]) -> int: ...
    def list_alerts(self, *, unacknowledged_only: bool = False, symbol: str | None = None, limit: int = 50) -> list[AlertRecord]: ...
    def acknowledge(self, alert_id: str) -> bool: ...
    def unread_count(self) -> int: ...


class InMemoryAlertStore:
    def __init__(self) -> None:
        self._alerts: dict[str, AlertRecord] = {}

    def add_alerts(self, alerts: list[AlertRecord]) -> int:
        inserted = 0
        for a in alerts:
            if a.alert_id in self._alerts:
                continue
            self._alerts[a.alert_id] = a
            inserted += 1
        return inserted

    def list_alerts(self, *, unacknowledged_only: bool = False, symbol: str | None = None, limit: int = 50) -> list[AlertRecord]:
        items = list(self._alerts.values())
        if unacknowledged_only:
            items = [a for a in items if not a.acknowledged]
        if symbol:
            sym = symbol.upper()
            items = [a for a in items if a.symbol == sym]
        items.sort(key=lambda a: a.created_at, reverse=True)
        return items[:limit]

    def acknowledge(self, alert_id: str) -> bool:
        a = self._alerts.get(alert_id)
        if not a:
            return False
        self._alerts[alert_id] = AlertRecord(**{**a.to_dict(), "acknowledged": True})
        return True

    def unread_count(self) -> int:
        return sum(1 for a in self._alerts.values() if not a.acknowledged)


class PostgresAlertStore:
    def __init__(self, dsn: str) -> None:
        self.dsn = dsn

    def _connect(self):
        import psycopg
        con = psycopg.connect(self.dsn)
        con.execute(ALERTS_SCHEMA)
        con.commit()
        return con

    def add_alerts(self, alerts: list[AlertRecord]) -> int:
        if not alerts:
            return 0
        sql = """
            INSERT INTO mp_alerts (
                alert_id, symbol, alert_type, severity, title, message,
                previous_state, new_state, model_version, as_of_date, acknowledged
            ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
            ON CONFLICT (alert_id) DO NOTHING
        """
        rows = [
            (
                a.alert_id, a.symbol, a.alert_type, a.severity, a.title, a.message,
                a.previous_state, a.new_state, a.model_version, a.as_of_date, a.acknowledged,
            )
            for a in alerts
        ]
        con = self._connect()
        try:
            with con.cursor() as cur:
                cur.executemany(sql, rows)
                inserted = cur.rowcount
            con.commit()
            return max(inserted, 0)
        finally:
            con.close()

    def list_alerts(self, *, unacknowledged_only: bool = False, symbol: str | None = None, limit: int = 50) -> list[AlertRecord]:
        sql = """
            SELECT alert_id, symbol, alert_type, severity, title, message,
                   previous_state, new_state, model_version, as_of_date, created_at, acknowledged
            FROM mp_alerts WHERE TRUE
        """
        params: list = []
        if unacknowledged_only:
            sql += " AND acknowledged = FALSE"
        if symbol:
            sql += " AND symbol = %s"
            params.append(symbol.upper())
        sql += " ORDER BY created_at DESC LIMIT %s"
        params.append(limit)
        con = self._connect()
        try:
            rows = con.execute(sql, params).fetchall()
            return [
                AlertRecord(
                    alert_id=r[0], symbol=r[1], alert_type=r[2], severity=r[3],
                    title=r[4], message=r[5], previous_state=r[6], new_state=r[7],
                    model_version=r[8], as_of_date=r[9], created_at=r[10].isoformat(),
                    acknowledged=bool(r[11]),
                )
                for r in rows
            ]
        finally:
            con.close()

    def acknowledge(self, alert_id: str) -> bool:
        con = self._connect()
        try:
            with con.cursor() as cur:
                cur.execute("UPDATE mp_alerts SET acknowledged = TRUE WHERE alert_id = %s", (alert_id,))
                changed = cur.rowcount > 0
            con.commit()
            return changed
        finally:
            con.close()

    def unread_count(self) -> int:
        con = self._connect()
        try:
            row = con.execute("SELECT COUNT(*) FROM mp_alerts WHERE acknowledged = FALSE").fetchone()
            return int(row[0]) if row else 0
        finally:
            con.close()


class AlertEvaluator:
    """Compares new prediction contracts against previous state to emit alerts."""

    def __init__(self, store: AlertStore, *, high_conf_threshold: float = 0.60) -> None:
        self.store = store
        self.high_conf_threshold = high_conf_threshold
        self._last_signal: dict[str, str] = {}
        self._last_data_status: dict[str, str] = {}

    def evaluate(self, predictions: list[PredictionContract]) -> list[AlertRecord]:
        now_iso = dt.datetime.now(dt.timezone.utc).isoformat()
        emitted: list[AlertRecord] = []

        for p in predictions:
            sym = p.instrument_id
            as_of = str(p.as_of_date)
            prev_sig = self._last_signal.get(sym)
            prev_ds = self._last_data_status.get(sym)

            if prev_sig is not None and prev_sig != p.signal:
                sev = "info" if p.signal in ("Neutral", "No-signal") else "warning"
                emitted.append(
                    AlertRecord(
                        alert_id=_alert_id(sym, "signal_change", prev_sig, p.signal, as_of, p.model_version),
                        symbol=sym,
                        alert_type="signal_change",
                        severity=sev,
                        title=f"{sym}: {prev_sig} → {p.signal}",
                        message=(
                            f"Model {p.model_version} changed signal from {prev_sig} to {p.signal} "
                            f"(top prob {p.uncertainty.top_probability:.1%}, score {p.opportunity_score:.1f})."
                        ),
                        previous_state=prev_sig,
                        new_state=p.signal,
                        model_version=p.model_version,
                        as_of_date=as_of,
                        created_at=now_iso,
                    )
                )

            if p.data_status in ("stale", "unavailable") and prev_ds != p.data_status:
                emitted.append(
                    AlertRecord(
                        alert_id=_alert_id(sym, "data_quality_drop", prev_ds, p.data_status, as_of, p.model_version),
                        symbol=sym,
                        alert_type="data_quality_drop",
                        severity="critical",
                        title=f"{sym}: Data status {p.data_status}",
                        message=f"Feed/DB quality gate triggered: {p.data_status_reason}",
                        previous_state=prev_ds,
                        new_state=p.data_status,
                        model_version=p.model_version,
                        as_of_date=as_of,
                        created_at=now_iso,
                    )
                )

            if p.uncertainty.top_probability >= self.high_conf_threshold and p.signal != "No-signal":
                emitted.append(
                    AlertRecord(
                        alert_id=_alert_id(sym, "high_confidence", None, f"{p.signal}>={self.high_conf_threshold}", as_of, p.model_version),
                        symbol=sym,
                        alert_type="high_confidence",
                        severity="info",
                        title=f"{sym}: High confidence ({p.uncertainty.top_probability:.0%})",
                        message=(
                            f"{p.signal} estimate with {p.uncertainty.top_probability:.1%} calibrated "
                            f"probability and margin {p.uncertainty.margin:.1%}."
                        ),
                        previous_state=None,
                        new_state=p.signal,
                        model_version=p.model_version,
                        as_of_date=as_of,
                        created_at=now_iso,
                    )
                )

            self._last_signal[sym] = p.signal
            self._last_data_status[sym] = p.data_status

        if emitted:
            self.store.add_alerts(emitted)
        return emitted
