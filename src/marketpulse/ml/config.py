"""Central settings for Month 2. Every tunable number lives here (or in a CLI flag),
so an experiment can be reproduced exactly from its saved configuration."""
from __future__ import annotations

from dataclasses import dataclass, asdict

# The three classes the model predicts. The integer codes are used everywhere
# (labels, probability columns, confusion matrices) and must never be reordered.
CLASS_NAMES = ("down", "sideways", "up")
DOWN, SIDEWAYS, UP = 0, 1, 2
N_CLASSES = 3

# Bump these when the feature or label definition changes, so saved models can
# be traced back to the exact definitions that produced them.
FEATURE_VERSION = "f1"
LABEL_VERSION = "l1"

# A prediction whose top probability is below this becomes "no-signal".
DEFAULT_ABSTAIN_THRESHOLD = 0.45


@dataclass(frozen=True)
class LabelConfig:
    """How the target ("what happens next") is defined.

    horizon          trading days ahead the label looks (1 = next trading day).
    mode             "vol_scaled": the up/down threshold is a fraction of the stock's
                     own recent volatility (adapts to calm vs wild stocks);
                     "fixed": the same percentage threshold for every stock and day.
    fixed_threshold  used when mode == "fixed" (0.005 = 0.5%).
    vol_window       days of history used to measure volatility (past data only).
    vol_multiplier   threshold = vol_multiplier x recent daily volatility.
    min_threshold    floor so the threshold can never collapse to ~0 on a quiet stretch.
    """
    horizon: int = 1
    mode: str = "vol_scaled"
    fixed_threshold: float = 0.005
    vol_window: int = 20
    vol_multiplier: float = 0.5
    min_threshold: float = 0.002

    def __post_init__(self):
        if self.mode not in ("vol_scaled", "fixed"):
            raise ValueError("mode must be 'vol_scaled' or 'fixed'")
        if self.horizon < 1:
            raise ValueError("horizon must be >= 1")

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass(frozen=True)
class SplitConfig:
    """Fractions of the *dates* (not rows) used for the one-shot chronological split."""
    train_frac: float = 0.6
    val_frac: float = 0.2     # the remainder is the untouched test set

    def __post_init__(self):
        if not (0 < self.train_frac < 1 and 0 < self.val_frac < 1
                and self.train_frac + self.val_frac < 1):
            raise ValueError("train_frac + val_frac must be below 1")


@dataclass(frozen=True)
class WalkForwardConfig:
    """Expanding-window walk-forward evaluation (all sizes are in trading dates)."""
    initial_train_days: int = 504    # about two years before the first test window
    test_days: int = 63              # about one quarter per test window
    step_days: int = 63              # how far the window moves each fold
    cal_frac: float = 0.2            # last part of each training window used to calibrate
    min_last_fold_days: int = 21     # keep a shorter final window only if it has this many dates

    def to_dict(self) -> dict:
        return asdict(self)
