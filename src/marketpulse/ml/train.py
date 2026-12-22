"""The Month 2 orchestrator: prices in -> honest verdict out.

    python -m marketpulse.ml.train                       # your database
    python -m marketpulse.ml.train --source synthetic    # test the machinery
    python -m marketpulse.ml.train --fast --no-save      # quick run

Steps (all in run_pipeline):
 1. build_dataset        features + labels, one row per stock per day
 2. chronological_split  oldest 60% train / next 20% validation / newest 20% test (purged)
 3. holdout evaluation   baselines + Random Forest + XGBoost, calibrated on validation,
                         scored once on the untouched test set
 4. walk-forward         repeated train-on-past / test-on-next-quarter evaluation
 5. verdict              edge only if improvement over the majority baseline is
                         statistically distinguishable from luck
"""
from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
import pandas as pd

from marketpulse.ml.baselines import LastMoveBaseline, MajorityBaseline
from marketpulse.ml.calibration import ProbabilityCalibrator
from marketpulse.ml.cli import add_source_args, load_from_args
from marketpulse.ml.config import (FEATURE_VERSION, LABEL_VERSION, LabelConfig, SplitConfig,
                                   WalkForwardConfig)
from marketpulse.ml.dataset import build_dataset, fingerprint
from marketpulse.ml.evaluate import (abstention_table, add_regime, classification_metrics,
                                     paired_block_bootstrap, reliability_table, row_log_loss,
                                     signal_returns)
from marketpulse.ml.features import FEATURE_COLUMNS
from marketpulse.ml.labels import class_balance
from marketpulse.ml.models import (MODEL_NAMES, feature_importance, fit_model, make_model,
                                   predict_proba)
from marketpulse.ml.registry import new_version, save_model_bundle
from marketpulse.ml.splits import chronological_split
from marketpulse.ml.walkforward import get_proba, run_walk_forward


def _records(df: pd.DataFrame) -> list:
    return df.round(6).to_dict("records")


def verdict_from(acc_gain: dict, ll_gain: dict) -> str:
    """The strict rule. EDGE needs BOTH the accuracy gain and the log-loss gain over the
    majority baseline to have a 95% interval entirely above zero."""
    if acc_gain["ci_low"] > 0 and ll_gain["ci_low"] > 0:
        return "EDGE DETECTED (statistically distinguishable from luck)"
    if acc_gain["mean"] > 0 and ll_gain["mean"] > 0:
        return "WEAK / UNPROVEN (positive on average but could be luck)"
    return "NO EDGE (does not beat the simple baseline)"


def summarize_walk_forward(oos: pd.DataFrame, folds: list, n_boot: int = 2000, seed: int = 0) -> dict:
    """Turn the out-of-sample predictions of one model into metrics, confidence intervals,
    regime / abstention / return tables and a verdict."""
    y, dates = oos["label"].to_numpy().astype(int), oos["date"].to_numpy()
    raw, cal = get_proba(oos, "raw"), get_proba(oos, "cal")
    maj, last = get_proba(oos, "maj"), get_proba(oos, "last")
    hit = lambda p: (p.argmax(axis=1) == y).astype(float)

    acc_gain = paired_block_bootstrap(hit(cal) - hit(maj), dates, n_boot=n_boot, seed=seed)
    ll_gain = paired_block_bootstrap(row_log_loss(y, maj) - row_log_loss(y, cal), dates,
                                     n_boot=n_boot, seed=seed)
    acc_gain_last = paired_block_bootstrap(hit(cal) - hit(last), dates, n_boot=n_boot, seed=seed)

    reg = add_regime(oos)
    regimes = []
    for name in ("calm", "normal", "volatile"):
        m = (reg == name).to_numpy()
        if m.any():
            regimes.append({"regime": name, "n": int(m.sum()),
                            "model_accuracy": float(hit(cal)[m].mean()),
                            "majority_accuracy": float(hit(maj)[m].mean()),
                            "model_log_loss": float(row_log_loss(y[m], cal[m]).mean()),
                            "majority_log_loss": float(row_log_loss(y[m], maj[m]).mean())})
    return {
        "n_folds": len(folds), "n_oos_rows": int(len(oos)),
        "oos_start": str(pd.Timestamp(oos["date"].min()).date()),
        "oos_end": str(pd.Timestamp(oos["date"].max()).date()),
        "folds": folds,
        "metrics": {"raw": classification_metrics(y, raw), "cal": classification_metrics(y, cal),
                    "majority": classification_metrics(y, maj), "last_move": classification_metrics(y, last)},
        "accuracy_gain_vs_majority": acc_gain, "logloss_gain_vs_majority": ll_gain,
        "accuracy_gain_vs_last_move": acc_gain_last,
        "regimes": regimes,
        "abstention": _records(abstention_table(y, cal)),
        "signal_returns": _records(signal_returns(oos["fwd_ret"].to_numpy(), cal)),
        "reliability_up": _records(reliability_table(y, cal, cls=2)),
        "verdict": verdict_from(acc_gain, ll_gain),
    }


def run_pipeline(prices: pd.DataFrame, label_cfg: LabelConfig | None = None,
                 split_cfg: SplitConfig | None = None, wf_cfg: WalkForwardConfig | None = None,
                 seed: int = 42, fast: bool = False, models=MODEL_NAMES,
                 calibration: str = "sigmoid", n_boot: int = 2000) -> dict:
    """Run steps 1-5 and return one big results dictionary (see module docstring).
    Keys starting with '_' hold Python objects (trained models) and are not written to JSON."""
    label_cfg = label_cfg or LabelConfig()
    split_cfg = split_cfg or SplitConfig()
    wf_cfg = wf_cfg or WalkForwardConfig()
    ds = build_dataset(prices, label_cfg)
    split = chronological_split(ds, split_cfg, horizon=label_cfg.horizon)

    result = {
        "config": {"label": label_cfg.to_dict(), "split": split.info, "walk_forward": wf_cfg.to_dict(),
                   "seed": seed, "calibration": calibration, "fast": fast,
                   "feature_version": FEATURE_VERSION, "label_version": LABEL_VERSION,
                   "features": FEATURE_COLUMNS},
        "data": {"rows": int(len(ds)), "symbols": sorted(ds["symbol"].unique().tolist()),
                 "n_dates": int(ds["date"].nunique()),
                 "date_min": str(ds["date"].min().date()), "date_max": str(ds["date"].max().date()),
                 "class_balance": _records(class_balance(ds["label"])), "fingerprint": fingerprint(ds)},
        "holdout": {"split": split.info, "models": {}, "top_features": {}},
        "walk_forward": {}, "verdicts": {}, "_artifacts": {},
    }

    # ---- holdout: baselines fitted on train, scored on the untouched test set
    Xtr, ytr = split.train[FEATURE_COLUMNS], split.train["label"].to_numpy()
    Xva, yva = split.val[FEATURE_COLUMNS], split.val["label"].to_numpy()
    Xte, yte = split.test[FEATURE_COLUMNS], split.test["label"].to_numpy()
    result["holdout"]["baselines"] = {
        "majority": classification_metrics(yte, MajorityBaseline().fit(split.train).predict_proba(split.test)),
        "last_move": classification_metrics(yte, LastMoveBaseline().fit(split.train).predict_proba(split.test))}

    for name in models:
        model = make_model(name, seed, fast)
        fit_model(name, model, Xtr, ytr, Xva, yva)
        calibrator = ProbabilityCalibrator(calibration).fit(predict_proba(model, Xva), yva)
        raw_te = predict_proba(model, Xte)
        result["holdout"]["models"][name] = {
            "raw": classification_metrics(yte, raw_te),
            "cal": classification_metrics(yte, calibrator.transform(raw_te))}
        result["holdout"]["top_features"][name] = feature_importance(model, FEATURE_COLUMNS).head(10).round(4).to_dict()
        result["_artifacts"][name] = (model, calibrator)

        # ---- walk-forward for the same model
        oos, folds = run_walk_forward(ds, name, wf_cfg, label_cfg.horizon, seed, fast, calibration)
        summary = summarize_walk_forward(oos, folds, n_boot=n_boot, seed=seed)
        result["walk_forward"][name] = summary
        result["verdicts"][name] = summary["verdict"]
        result.setdefault("_oos", {})[name] = oos
    return result


def save_artifacts(result: dict, root: Path | str = "models") -> list:
    """Save each trained model (+ calibrator + metadata incl. verdict) into the registry."""
    version, paths = new_version(), []
    for name, (model, calibrator) in result["_artifacts"].items():
        meta = {"status": "research", "verdict": result["verdicts"][name],
                "feature_version": FEATURE_VERSION, "label_version": LABEL_VERSION,
                "label_config": result["config"]["label"], "split": result["holdout"]["split"],
                "dataset_fingerprint": result["data"]["fingerprint"], "seed": result["config"]["seed"],
                "calibration": result["config"]["calibration"],
                "holdout_test_metrics_calibrated": result["holdout"]["models"][name]["cal"]}
        paths.append(str(save_model_bundle(name, version, model, calibrator, FEATURE_COLUMNS, meta, root)))
    return paths


def main() -> None:
    from marketpulse.ml.reporting import print_summary, write_reports
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    add_source_args(ap)
    ap.add_argument("--horizon", type=int, default=1, help="trading days ahead to predict")
    ap.add_argument("--label-mode", choices=["vol_scaled", "fixed"], default="vol_scaled")
    ap.add_argument("--label-multiplier", type=float, default=0.5)
    ap.add_argument("--fixed-threshold", type=float, default=0.005)
    ap.add_argument("--models", nargs="*", default=list(MODEL_NAMES), choices=list(MODEL_NAMES))
    ap.add_argument("--calibration", choices=["sigmoid", "isotonic"], default="sigmoid")
    ap.add_argument("--n-boot", type=int, default=2000)
    ap.add_argument("--fast", action="store_true", help="smaller models, for quick checks")
    ap.add_argument("--out-dir", default="reports")
    ap.add_argument("--models-dir", default="models")
    ap.add_argument("--no-save", action="store_true", help="do not write models to the registry")
    args = ap.parse_args()

    prices = load_from_args(args)
    label_cfg = LabelConfig(horizon=args.horizon, mode=args.label_mode,
                            vol_multiplier=args.label_multiplier, fixed_threshold=args.fixed_threshold)
    try:
        result = run_pipeline(prices, label_cfg, seed=args.seed, fast=args.fast, models=args.models,
                              calibration=args.calibration, n_boot=args.n_boot)
    except ValueError as e:      # e.g. too little history: explain instead of a traceback
        raise SystemExit(f"Cannot run: {e}\nHint: Month 2 needs several years of history for "
                         "several stocks (run: python -m marketpulse.history_load).")
    print_summary(result)
    paths = write_reports(result, args.out_dir)
    print("Reports written:", *paths, sep="\n  ")
    if not args.no_save:
        print("Models saved:", *save_artifacts(result, args.models_dir), sep="\n  ")


if __name__ == "__main__":
    main()
