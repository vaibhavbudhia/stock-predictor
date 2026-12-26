"""Month 6 Observability, Prometheus Metrics & Model-Drift Monitor.

Zero external dependencies:
  * Thread-safe in-process request/latency/error registry
  * Prometheus exposition format (`text/plain; version=0.0.4`) on `/metrics`
  * Model-drift check comparing baseline vs recent resolved predictions
"""
from __future__ import annotations

import datetime as dt
import math
import threading
import time
from collections import deque

from marketpulse.services.store import PredictionStore


def _percentile(sorted_vals: list[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    if len(sorted_vals) == 1:
        return sorted_vals[0]
    idx = (pct / 100.0) * (len(sorted_vals) - 1)
    lo = math.floor(idx)
    hi = math.ceil(idx)
    if lo == hi:
        return sorted_vals[lo]
    return sorted_vals[lo] + (sorted_vals[hi] - sorted_vals[lo]) * (idx - lo)


class MetricsRegistry:
    def __init__(self, max_samples: int = 2000) -> None:
        self._lock = threading.Lock()
        self._started_at = time.time()
        self._started_utc = dt.datetime.now(dt.timezone.utc).isoformat()
        self._total_requests = 0
        self._error_requests = 0
        self._by_route: dict[tuple[str, str, int], int] = {}
        self._latencies_ms: deque[float] = deque(maxlen=max_samples)
        self._paper_orders = 0

    def record_request(self, method: str, path: str, status_code: int, duration_ms: float) -> None:
        with self._lock:
            self._total_requests += 1
            if status_code >= 400:
                self._error_requests += 1
            key = (method.upper(), path, int(status_code))
            self._by_route[key] = self._by_route.get(key, 0) + 1
            self._latencies_ms.append(float(duration_ms))

    def record_paper_order(self) -> None:
        with self._lock:
            self._paper_orders += 1

    def snapshot(self, *, ws_connections: int = 0) -> dict:
        with self._lock:
            lats = sorted(self._latencies_ms)
            uptime_s = round(max(0.0, time.time() - self._started_at), 1)
            avg_ms = round(sum(lats) / len(lats), 2) if lats else 0.0
            err_rate = round((self._error_requests / self._total_requests) * 100.0, 2) if self._total_requests else 0.0
            top_routes = sorted(
                (
                    {"method": m, "path": p, "status": s, "count": c}
                    for (m, p, s), c in self._by_route.items()
                ),
                key=lambda d: d["count"],
                reverse=True,
            )[:12]
            return {
                "started_utc": self._started_utc,
                "uptime_seconds": uptime_s,
                "total_requests": self._total_requests,
                "error_requests": self._error_requests,
                "error_rate_pct": err_rate,
                "paper_orders_filled": self._paper_orders,
                "ws_active_connections": ws_connections,
                "latency_ms": {
                    "samples": len(lats),
                    "avg": avg_ms,
                    "p50": round(_percentile(lats, 50), 2),
                    "p95": round(_percentile(lats, 95), 2),
                    "p99": round(_percentile(lats, 99), 2),
                    "max": round(max(lats), 2) if lats else 0.0,
                },
                "top_routes": top_routes,
            }

    def render_prometheus(self, *, ws_connections: int = 0) -> str:
        snap = self.snapshot(ws_connections=ws_connections)
        lines = [
            "# HELP marketpulse_uptime_seconds Process uptime in seconds.",
            "# TYPE marketpulse_uptime_seconds gauge",
            f"marketpulse_uptime_seconds {snap['uptime_seconds']}",
            "# HELP marketpulse_http_requests_total Total HTTP requests handled.",
            "# TYPE marketpulse_http_requests_total counter",
            f"marketpulse_http_requests_total {snap['total_requests']}",
            "# HELP marketpulse_http_errors_total Total HTTP 4xx/5xx responses.",
            "# TYPE marketpulse_http_errors_total counter",
            f"marketpulse_http_errors_total {snap['error_requests']}",
            "# HELP marketpulse_ws_active_connections Active WebSocket client connections.",
            "# TYPE marketpulse_ws_active_connections gauge",
            f"marketpulse_ws_active_connections {snap['ws_active_connections']}",
            "# HELP marketpulse_paper_orders_total Total simulated paper orders filled.",
            "# TYPE marketpulse_paper_orders_total counter",
            f"marketpulse_paper_orders_total {snap['paper_orders_filled']}",
            "# HELP marketpulse_http_latency_ms HTTP request latency percentiles in milliseconds.",
            "# TYPE marketpulse_http_latency_ms gauge",
            f'marketpulse_http_latency_ms{{quantile="0.5"}} {snap["latency_ms"]["p50"]}',
            f'marketpulse_http_latency_ms{{quantile="0.95"}} {snap["latency_ms"]["p95"]}',
            f'marketpulse_http_latency_ms{{quantile="0.99"}} {snap["latency_ms"]["p99"]}',
            "# HELP marketpulse_route_requests_total Requests by method, path, and status.",
            "# TYPE marketpulse_route_requests_total counter",
        ]
        with self._lock:
            for (method, path, status), count in sorted(self._by_route.items()):
                esc_path = path.replace("\\", "\\\\").replace('"', '\\"')
                lines.append(
                    f'marketpulse_route_requests_total{{method="{method}",path="{esc_path}",status="{status}"}} {count}'
                )
        return "\n".join(lines) + "\n"


def compute_drift_report(
    store: PredictionStore | None,
    *,
    min_resolved: int = 20,
    accuracy_drop_warn: float = 0.08,
    logloss_rise_warn: float = 0.10,
) -> dict:
    """Compare older baseline half vs newer recent half of resolved predictions."""
    if store is None:
        return {
            "status": "insufficient_data",
            "resolved_count": 0,
            "min_required": min_resolved,
            "message": "No prediction store configured.",
        }
    entries = sorted(
        store.list_resolved(),
        key=lambda e: (e.prediction.target_date, e.prediction.instrument_id),
    )
    n = len(entries)
    if n < min_resolved:
        return {
            "status": "insufficient_data",
            "resolved_count": n,
            "min_required": min_resolved,
            "message": (
                f"Only {n} resolved prediction(s) logged so far; need at least {min_resolved} "
                "to compare baseline vs recent performance reliably."
            ),
        }

    mid = n // 2
    base = entries[:mid]
    recent = entries[mid:]

    def _stats(chunk):
        acc = sum(1 for e in chunk if e.outcome and e.outcome.is_class_correct) / len(chunk)
        ll = sum(e.outcome.log_loss for e in chunk if e.outcome) / len(chunk)
        abst = sum(1 for e in chunk if e.prediction.signal == "No-signal") / len(chunk)
        return {"n": len(chunk), "accuracy": round(acc, 4), "log_loss": round(ll, 4), "abstention_rate": round(abst, 4)}

    b_s = _stats(base)
    r_s = _stats(recent)
    acc_delta = round(r_s["accuracy"] - b_s["accuracy"], 4)
    ll_delta = round(r_s["log_loss"] - b_s["log_loss"], 4)

    if acc_delta <= -accuracy_drop_warn or ll_delta >= logloss_rise_warn:
        status = "drift_detected"
        msg = "Recent accuracy fell or log-loss rose materially vs baseline window — review/retrain under controlled versioning."
    elif acc_delta <= -(accuracy_drop_warn / 2) or ll_delta >= (logloss_rise_warn / 2):
        status = "watch"
        msg = "Mild performance shift detected; monitor closely as more sessions resolve."
    else:
        status = "stable"
        msg = "No significant drift detected between baseline and recent resolved windows."

    return {
        "status": status,
        "resolved_count": n,
        "min_required": min_resolved,
        "baseline": b_s,
        "recent": r_s,
        "accuracy_delta": acc_delta,
        "log_loss_delta": ll_delta,
        "message": msg,
    }
