"""CLI runner for Month 3 cost-aware backtesting.

Reuses Month 2's CLI source loader, dataset builder, and walk-forward engine so
every simulated trade uses strictly out-of-sample, calibrated probabilities.

Examples:
    python -m marketpulse.services.cli_backtest --source db --model xgboost
    python -m marketpulse.services.cli_backtest --source synthetic --planted-signal 0.3 --fast
    python -m marketpulse.services.cli_backtest --source db --cost-preset india_intraday --allow-short
"""
from __future__ import annotations

import argparse

from marketpulse.ml.cli import add_source_args, load_from_args
from marketpulse.ml.config import LabelConfig, WalkForwardConfig
from marketpulse.ml.dataset import build_dataset
from marketpulse.ml.models import MODEL_NAMES
from marketpulse.ml.walkforward import run_walk_forward
from marketpulse.services.backtest import format_backtest_markdown, run_backtest, write_backtest_report
from marketpulse.services.config import COST_PRESETS, BacktestConfig


def main() -> None:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    add_source_args(ap)
    ap.add_argument("--model", choices=list(MODEL_NAMES), default="xgboost")
    ap.add_argument("--proba-prefix", choices=["cal", "raw", "maj", "last"], default="cal")
    ap.add_argument("--calibration", choices=["sigmoid", "isotonic"], default="sigmoid")
    ap.add_argument("--cost-preset", choices=list(COST_PRESETS), default="india_delivery")
    ap.add_argument("--initial-capital", type=float, default=100_000.0)
    ap.add_argument("--max-positions", type=int, default=5)
    ap.add_argument("--abstain-threshold", type=float, default=0.45)
    ap.add_argument("--min-margin", type=float, default=0.05)
    ap.add_argument("--allow-short", action="store_true")
    ap.add_argument("--max-adv-participation", type=float, default=0.01)
    ap.add_argument("--horizon", type=int, default=1)
    ap.add_argument("--label-mode", choices=["vol_scaled", "fixed"], default="vol_scaled")
    ap.add_argument("--label-multiplier", type=float, default=0.5)
    ap.add_argument("--fixed-threshold", type=float, default=0.005)
    ap.add_argument("--fast", action="store_true", help="smaller trees for quick checks")
    ap.add_argument("--out-dir", default="reports/month3")
    ap.add_argument("--no-save", action="store_true")
    args = ap.parse_args()

    prices = load_from_args(args)
    label_cfg = LabelConfig(
        horizon=args.horizon,
        mode=args.label_mode,
        vol_multiplier=args.label_multiplier,
        fixed_threshold=args.fixed_threshold,
    )
    ds = build_dataset(prices, label_cfg)
    oos, folds = run_walk_forward(
        ds,
        args.model,
        WalkForwardConfig(),
        horizon=label_cfg.horizon,
        seed=args.seed,
        fast=args.fast,
        calibration=args.calibration,
    )
    bt_cfg = BacktestConfig(
        initial_capital=args.initial_capital,
        max_positions=args.max_positions,
        abstain_threshold=args.abstain_threshold,
        min_margin=args.min_margin,
        allow_short=args.allow_short,
        max_adv_participation=args.max_adv_participation,
    )
    report = run_backtest(
        oos,
        model_name=args.model,
        cost_model=COST_PRESETS[args.cost_preset],
        cfg=bt_cfg,
        prices=prices,
        proba_prefix=args.proba_prefix,
    )
    report["walk_forward_folds"] = len(folds)
    report["label_config"] = label_cfg.to_dict()

    if args.no_save:
        report["run_id"] = "unsaved_preview"
        print(format_backtest_markdown(report))
    else:
        json_path, md_path = write_backtest_report(report, args.out_dir)
        print(md_path.read_text(encoding="utf-8"))
        print("Backtest reports written:")
        print(f"  {json_path}")
        print(f"  {md_path}")


if __name__ == "__main__":
    main()
