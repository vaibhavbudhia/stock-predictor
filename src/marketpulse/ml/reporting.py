"""Turn the results dictionary into files and console text a human can read."""
from __future__ import annotations

import json
import math
from datetime import datetime, timezone
from pathlib import Path

import numpy as np


def to_jsonable(obj):
    """Recursively convert numpy types / NaN so the structure can be written as JSON.
    Keys starting with '_' (trained model objects) are skipped."""
    if isinstance(obj, dict):
        return {str(k): to_jsonable(v) for k, v in obj.items() if not str(k).startswith("_")}
    if isinstance(obj, (list, tuple)):
        return [to_jsonable(v) for v in obj]
    if isinstance(obj, (np.integer,)):
        return int(obj)
    if isinstance(obj, (np.floating, float)):
        return None if (math.isnan(obj) or math.isinf(obj)) else float(obj)
    return obj


def _pct(x) -> str:
    return "n/a" if x is None or (isinstance(x, float) and math.isnan(x)) else f"{x * 100:.1f}%"


def format_markdown(result: dict) -> str:
    """The full human-readable report."""
    d, c, h = result["data"], result["config"], result["holdout"]
    L = ["# MarketPulse AI - Month 2 modelling report", "",
         f"Data: {d['rows']} rows, {len(d['symbols'])} stocks, {d['date_min']} to {d['date_max']} "
         f"(fingerprint `{d['fingerprint']}`).",
         f"Label: {c['label']}", "", "## Class balance (the target)", "",
         "| class | count | share |", "|---|---|---|"]
    L += [f"| {r['class']} | {r['count']} | {_pct(r['share'])} |" for r in d["class_balance"]]
    L += ["", f"The laziest model (always guess the most common class) is right about "
              f"{_pct(max(r['share'] for r in d['class_balance']))} of the time. Everything is judged against that.", "",
          "## Holdout test (single chronological split, test set touched once)", "",
          f"Split: {h['split']}", "", "| model | accuracy | macro F1 | log loss | ECE |", "|---|---|---|---|---|"]
    for nm, m in h["baselines"].items():
        L.append(f"| baseline: {nm} | {_pct(m['accuracy'])} | {m['macro_f1']:.3f} | {m['log_loss']:.4f} | {m['ece']:.3f} |")
    for nm, mm in h["models"].items():
        for kind in ("raw", "cal"):
            m = mm[kind]
            L.append(f"| {nm} ({'raw' if kind == 'raw' else 'calibrated'}) | {_pct(m['accuracy'])} | "
                     f"{m['macro_f1']:.3f} | {m['log_loss']:.4f} | {m['ece']:.3f} |")
    L += ["", "## Walk-forward (retrain on the past, test on the next quarter, repeat)", ""]
    for nm, w in result["walk_forward"].items():
        mt, ag, lg = w["metrics"], w["accuracy_gain_vs_majority"], w["logloss_gain_vs_majority"]
        L += [f"### {nm}", "",
              f"{w['n_folds']} folds, {w['n_oos_rows']} out-of-sample predictions, {w['oos_start']} to {w['oos_end']}.", "",
              "| | accuracy | macro F1 | log loss | ECE |", "|---|---|---|---|---|"]
        for lab, k in (("majority baseline", "majority"), ("last-move baseline", "last_move"),
                       ("model raw", "raw"), ("model calibrated", "cal")):
            m = mt[k]
            L.append(f"| {lab} | {_pct(m['accuracy'])} | {m['macro_f1']:.3f} | {m['log_loss']:.4f} | {m['ece']:.3f} |")
        L += ["", f"- Accuracy gain over majority baseline: {ag['mean'] * 100:+.2f} points "
                  f"(95% interval {ag['ci_low'] * 100:+.2f} to {ag['ci_high'] * 100:+.2f}).",
              f"- Log-loss gain over majority baseline: {lg['mean']:+.4f} "
              f"(95% interval {lg['ci_low']:+.4f} to {lg['ci_high']:+.4f}). Positive = better.",
              f"- **Verdict: {w['verdict']}**", "", "By market regime (calibrated model vs majority baseline):", "",
              "| regime | rows | model acc | majority acc |", "|---|---|---|---|"]
        L += [f"| {r['regime']} | {r['n']} | {_pct(r['model_accuracy'])} | {_pct(r['majority_accuracy'])} |"
              for r in w["regimes"]]
        L += ["", "If the model only speaks when confident:", "", "| min confidence | coverage | accuracy |", "|---|---|---|"]
        L += [f"| {r['threshold']:.2f} | {_pct(r['coverage'])} | {_pct(r['accuracy'])} |" for r in w["abstention"]]
        L += ["", "Average next-day return after each predicted class (before any costs):", "",
              "| predicted | n | mean return |", "|---|---|---|"]
        L += [f"| {r['predicted']} | {r['n']} | {_pct(r['mean_fwd_ret'])} |" for r in w["signal_returns"]]
        L += [""]
    L += ["## Most used features (holdout models; a rough guide, not a cause)", ""]
    for nm, f in h["top_features"].items():
        L.append(f"- {nm}: " + ", ".join(f"{k} ({v:.3f})" for k, v in f.items()))
    L += ["", "## How to read this honestly", "",
          "- Beat the majority baseline first; accuracy alone can mislead when classes are unbalanced.",
          "- 'EDGE DETECTED' means unlikely to be luck on past data. It does not mean profitable after "
          "brokerage, tax and slippage; that is tested in Month 3.",
          "- If the verdict is 'NO EDGE', that is a valid and common result for daily data. "
          "The product's value then comes from data quality, explanations and honesty, not from a hidden oracle.",
          "- All data here may come from a free source that is not licensed for commercial use.", ""]
    return "\n".join(L)


def print_summary(result: dict) -> None:
    """Short console summary printed at the end of a run."""
    d = result["data"]
    print(f"\nData: {d['rows']} rows | {len(d['symbols'])} stocks | {d['date_min']} to {d['date_max']}")
    for r in d["class_balance"]:
        print(f"  {r['class']:<9} {_pct(r['share'])}")
    base = result["holdout"]["baselines"]["majority"]
    print(f"Holdout majority-baseline accuracy: {_pct(base['accuracy'])}")
    for nm, w in result["walk_forward"].items():
        m, ag = w["metrics"], w["accuracy_gain_vs_majority"]
        print(f"\n[{nm}] walk-forward over {w['n_folds']} folds")
        print(f"  accuracy  model {_pct(m['cal']['accuracy'])}  vs majority {_pct(m['majority']['accuracy'])}"
              f"  (gain {ag['mean'] * 100:+.2f} pts, 95% {ag['ci_low'] * 100:+.2f}..{ag['ci_high'] * 100:+.2f})")
        print(f"  log loss  model {m['cal']['log_loss']:.4f}  vs majority {m['majority']['log_loss']:.4f}")
        print(f"  VERDICT: {w['verdict']}")


def write_reports(result: dict, out_dir: Path | str = "reports") -> list:
    """Write <out_dir>/month2_<timestamp>.json and .md; return both paths."""
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    jp, mp = out / f"month2_{stamp}.json", out / f"month2_{stamp}.md"
    jp.write_text(json.dumps(to_jsonable(result), indent=2), encoding="utf-8")
    mp.write_text(format_markdown(to_jsonable(result)), encoding="utf-8")
    return [str(jp), str(mp)]
