"""Month 5 Lightweight In-Process Job Scheduler.

Follows Blueprint §4.2 ("do not add Kafka/Kubernetes/distributed infra solely for
appearance"): runs periodic ingestion/alert/resolution jobs on a clean daemon
thread with the exact `JobSpec` contract needed to swap in Celery + Redis Beat
when real multi-worker throughput justifies it.
"""
from __future__ import annotations

import datetime as dt
import threading
from dataclasses import asdict, dataclass
from typing import Any, Callable


@dataclass
class JobState:
    name: str
    description: str
    interval_seconds: int
    run_count: int = 0
    error_count: int = 0
    last_run_utc: str | None = None
    last_status: str = "idle"
    last_summary: dict[str, Any] | None = None
    last_error: str | None = None

    def to_dict(self) -> dict:
        return asdict(self)


class JobScheduler:
    def __init__(self) -> None:
        self._jobs: dict[str, tuple[JobState, Callable[[], dict[str, Any]]]] = {}
        self._lock = threading.Lock()
        self._stop_event = threading.Event()
        self._thread: threading.Thread | None = None
        self._last_tick: dict[str, float] = {}
        self._running = False

    def register(
        self,
        name: str,
        description: str,
        interval_seconds: int,
        fn: Callable[[], dict[str, Any]],
    ) -> None:
        with self._lock:
            self._jobs[name] = (
                JobState(name=name, description=description, interval_seconds=interval_seconds),
                fn,
            )
            self._last_tick[name] = 0.0

    def run_now(self, name: str) -> dict:
        with self._lock:
            entry = self._jobs.get(name)
        if not entry:
            raise KeyError(f"Unknown job: {name}")
        state, fn = entry
        now_iso = dt.datetime.now(dt.timezone.utc).isoformat()
        try:
            summary = fn()
            with self._lock:
                state.run_count += 1
                state.last_run_utc = now_iso
                state.last_status = "ok"
                state.last_summary = summary
                state.last_error = None
                self._last_tick[name] = dt.datetime.now(dt.timezone.utc).timestamp()
            return state.to_dict()
        except Exception as exc:
            with self._lock:
                state.run_count += 1
                state.error_count += 1
                state.last_run_utc = now_iso
                state.last_status = "error"
                state.last_error = str(exc)
                self._last_tick[name] = dt.datetime.now(dt.timezone.utc).timestamp()
            return state.to_dict()

    def status(self) -> dict:
        with self._lock:
            return {
                "running": self._running,
                "backend": "in_process_thread",
                "celery_ready": True,
                "jobs": [s.to_dict() for s, _ in self._jobs.values()],
            }

    def start(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._stop_event.clear()
        self._running = True

        def _loop() -> None:
            while not self._stop_event.wait(timeout=5.0):
                now_ts = dt.datetime.now(dt.timezone.utc).timestamp()
                with self._lock:
                    due = [
                        name
                        for name, (st, _) in self._jobs.items()
                        if st.interval_seconds > 0 and (now_ts - self._last_tick.get(name, 0.0)) >= st.interval_seconds
                    ]
                for name in due:
                    if self._stop_event.is_set():
                        break
                    self.run_now(name)

        self._thread = threading.Thread(target=_loop, daemon=True, name="mp-scheduler")
        self._thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        self._running = False
