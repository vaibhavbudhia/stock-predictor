"""Helps decide the label threshold: for a grid of thresholds, shows how the three classes
split. Run it, pick the setting whose 'sideways' share looks sensible (often 30-45%),
then pass that setting to train.py.

    python -m marketpulse.ml.label_explore --source db
"""
from __future__ import annotations

import argparse

import numpy as np
import pandas as pd

from marketpulse.ml.cli import add_source_args, load_from_args
from marketpulse.ml.config import LabelConfig
from marketpulse.ml.labels import make_labels


def explore(prices: pd.DataFrame) -> pd.DataFrame:
    """One row per candidate label setting with the share of each class."""
    candidates = [("fixed", t, None) for t in (0.0025, 0.005, 0.0075, 0.01)] + \
                 [("vol_scaled", None, m) for m in (0.25, 0.5, 0.75, 1.0)]
    rows = []
    for mode, fixed, mult in candidates:
        cfg = LabelConfig(mode=mode, fixed_threshold=fixed or 0.005, vol_multiplier=mult or 0.5)
        lab = make_labels(prices, cfg).dropna(subset=["label"])
        share = lab["label"].astype(int).value_counts(normalize=True).reindex([0, 1, 2], fill_value=0)
        rows.append({"setting": f"fixed {fixed:.2%}" if mode == "fixed" else f"vol_scaled x{mult}",
                     "down": share[0], "sideways": share[1], "up": share[2],
                     "avg_threshold": lab["threshold"].mean(), "rows": len(lab)})
    return pd.DataFrame(rows)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    add_source_args(ap)
    args = ap.parse_args()
    table = explore(load_from_args(args))
    pd.set_option("display.width", 160)
    for c in ("down", "sideways", "up", "avg_threshold"):
        table[c] = (table[c] * 100).round(1).astype(str) + "%"
    print(table.to_string(index=False))
    print("\nThe default used by train.py is vol_scaled x0.5. "
          "Change it with --label-mode / --label-multiplier / --fixed-threshold.")


if __name__ == "__main__":
    main()
