"""CLI runner for generating predictions, logging them immutably, resolving
pending outcomes, and inspecting live performance.

Examples:
    python -m marketpulse.services.cli_predict scan --model xgboost
    python -m marketpulse.services.cli_predict generate --model xgboost
    python -m marketpulse.services.cli_predict resolve
    python -m marketpulse.services.cli_predict performance
    python -m marketpulse.services.cli_predict status
"""
from __future__ import annotations

import argparse
import json

from marketpulse.services.config import ServiceSettings, SignalConfig
from marketpulse.services.predictor import MarketPulseService
from marketpulse.services.store import PostgresPredictionStore


def _build_service(args) -> MarketPulseService:
    settings = ServiceSettings.from_env()
    store = PostgresPredictionStore(settings.dsn)
    sig_cfg = SignalConfig(
        abstain_threshold=getattr(args, "abstain_threshold", 0.45),
        min_margin=getattr(args, "min_margin", 0.05),
        allow_delayed=getattr(args, "allow_delayed", False),
    )
    return MarketPulseService(
        models_dir=settings.models_dir,
        reports_dir=settings.reports_dir,
        store=store,
        dsn=settings.dsn,
        default_model=settings.default_model,
        signal_cfg=sig_cfg,
    )


def _print_table(preds) -> None:
    if not preds:
        print("No predictions generated.")
        return
    header = (
        f"{'SYMBOL':<14} {'SCORE':>6} {'SIGNAL':<10} {'P_DN':>6} {'P_SW':>6} {'P_UP':>6} "
        f"{'STATUS':<11} {'REASON':<20} {'MODEL'}"
    )
    print(header)
    print("-" * len(header))
    for p in preds:
        dp = p.direction_probabilities
        print(
            f"{p.instrument_id:<14} {p.opportunity_score:>6.1f} {p.signal:<10} "
            f"{dp.down:>6.3f} {dp.sideways:>6.3f} {dp.up:>6.3f} "
            f"{p.data_status:<11} {p.signal_reason:<20} {p.model_version}"
        )


def main() -> None:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    sub = ap.add_subparsers(dest="command", required=True)

    for name in ("scan", "generate"):
        p = sub.add_parser(name, help="Score universe (generate also appends to immutable log)")
        p.add_argument("--model", default="xgboost")
        p.add_argument("--version", default=None)
        p.add_argument("--symbols", nargs="*", default=None)
        p.add_argument("--abstain-threshold", type=float, default=0.45)
        p.add_argument("--min-margin", type=float, default=0.05)
        p.add_argument("--allow-delayed", action="store_true")

    sub.add_parser("resolve", help="Resolve pending logged predictions against realized prices")
    perf = sub.add_parser("performance", help="Print live scorecard from resolved predictions")
    perf.add_argument("--symbol", default=None)
    perf.add_argument("--model-version", default=None)
    sub.add_parser("status", help="Show freshness / data_status for every stored symbol")

    args = ap.parse_args()
    svc = _build_service(args)

    if args.command == "scan":
        preds = svc.predict(
            symbols=args.symbols, model_name=args.model, version=args.version, log=False
        )
        _print_table(preds)
    elif args.command == "generate":
        preds = svc.predict(
            symbols=args.symbols, model_name=args.model, version=args.version, log=True
        )
        _print_table(preds)
        print(f"\nAppended/checked {len(preds)} predictions in immutable log.")
    elif args.command == "resolve":
        print(json.dumps(svc.resolve_pending(), indent=2))
    elif args.command == "performance":
        print(
            json.dumps(
                svc.performance(symbol=args.symbol, model_version=args.model_version),
                indent=2,
            )
        )
    elif args.command == "status":
        for st in svc.get_data_status():
            print(
                f"{st.symbol:<14} {st.data_status:<11} latest={st.latest_date} "
                f"expected={st.expected_date} rows={st.row_count} ({st.reason})"
            )


if __name__ == "__main__":
    main()
