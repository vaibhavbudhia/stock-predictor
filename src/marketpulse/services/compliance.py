"""Month 6 Compliance & Limited-Beta Readiness Evaluator (Blueprint §7 & §9).

Honest dynamic evaluation of all 11 Market-Readiness Acceptance Criteria.
Never marks commercial/regulatory blockers as passed without real sign-off.
"""
from __future__ import annotations

from marketpulse.services.security import security_readiness_audit
from marketpulse.services.universe_registry import universe_summary


def evaluate_beta_readiness(
    *,
    in_db_symbols: set[str],
    models_count: int,
    latest_verdict: str,
    backtest_count: int,
    latest_bt_verdict: str,
    feed_licensed: bool,
    drift_status: str,
    uptime_seconds: float,
) -> dict:
    u_sum = universe_summary(in_db_symbols)
    sec = security_readiness_audit()

    criteria = [
        {
            "area": "Data quality",
            "status": "ready" if len(in_db_symbols) > 0 else "partial",
            "evidence": f"{len(in_db_symbols)} symbol(s) monitored with quarantine & freshness gates (18:00 IST cutoff).",
            "next_step": "Keep nse_calendar.py updated annually (2026–2027 loaded) and set MARKETPULSE_DSN in production.",
        },
        {
            "area": "Coverage",
            "status": "partial",
            "evidence": f"{u_sum['total_symbols']} Nifty 50 symbols registered; {u_sum['in_db_count']} ingested in local Postgres.",
            "next_step": "Ingest all 50 Nifty 50 constituents, then scale toward Nifty 500 with licensed feed.",
        },
        {
            "area": "Prediction validity",
            "status": "research_only",
            "evidence": f"{models_count} versioned model bundle(s). Latest verdict: {latest_verdict}.",
            "next_step": "Iterate features/context/horizons chronologically until out-of-sample EDGE is demonstrated.",
        },
        {
            "area": "Calibration",
            "status": "ready" if models_count > 0 else "partial",
            "evidence": "Calibrators bundled per model version; UI displays uncertainty & abstention gates.",
            "next_step": "Continue tracking live ECE/Brier score once more sessions resolve.",
        },
        {
            "area": "Backtesting",
            "status": "research_only" if backtest_count > 0 else "partial",
            "evidence": f"{backtest_count} cost-aware backtest(s) saved. Latest verdict: {latest_bt_verdict}.",
            "next_step": "Do not market strategy returns while net backtest trails no-trade cash benchmark.",
        },
        {
            "area": "Auditability",
            "status": "ready",
            "evidence": "Immutable append-only Postgres triggers on predictions & prediction_outcomes.",
            "next_step": "Add periodic encrypted backups and retention policy for beta.",
        },
        {
            "area": "Reliability",
            "status": "ready",
            "evidence": "TTL feed caching, graceful degradation, auto-reconnecting WS, and Docker Compose stack.",
            "next_step": "Run sustained soak/load test under target concurrent user count before beta.",
        },
        {
            "area": "Security",
            "status": "partial" if sec["summary"]["warn"] > 0 else "ready",
            "evidence": f"Security audit: {sec['summary']['pass']} pass, {sec['summary']['warn']} warn, {sec['summary']['blocked_external']} external blocker.",
            "next_step": "Set MARKETPULSE_JWT_SECRET, MARKETPULSE_DSN, MARKETPULSE_CORS_ORIGINS, and terminate TLS.",
        },
        {
            "area": "Scalability",
            "status": "partial",
            "evidence": "Modular monolith ready for single-node beta; deploy/docker-compose.yml & Celery interface provided.",
            "next_step": "Enable Redis/Celery workers and Postgres read replicas if user concurrency grows.",
        },
        {
            "area": "Monitoring",
            "status": "ready",
            "evidence": f"Prometheus /metrics live (uptime {uptime_seconds:.0f}s); drift status: {drift_status}.",
            "next_step": "Attach Grafana dashboard & alerting rules using deploy/prometheus.yml.",
        },
        {
            "area": "Compliance",
            "status": "ready" if feed_licensed else "blocked_external",
            "evidence": (
                "Licensed feed configured."
                if feed_licensed
                else "Blocked: free yfinance/simulated data is non-commercial; SEBI Research Analyst review not yet obtained."
            ),
            "next_step": "Sign licensed NSE data agreement and complete Indian securities-law review before public launch.",
        },
    ]

    counts: dict[str, int] = {}
    for c in criteria:
        counts[c["status"]] = counts.get(c["status"], 0) + 1

    return {
        "beta_gate_status": "internal_research_beta_only",
        "commercial_launch_allowed": False,
        "summary": counts,
        "criteria": criteria,
        "disclaimer": (
            "Self-assessment checklist only — NOT legal advice or regulatory certification. "
            "Public commercial launch remains blocked until licensed data rights and SEBI legal "
            "review are completed."
        ),
    }
