"""Central configuration for Month 3 prediction services.

Every threshold, transaction-cost rate, freshness rule, and environment-backed
database setting lives here so runs are reproducible and easy to audit.
"""
from __future__ import annotations

import os
from dataclasses import asdict, dataclass
from pathlib import Path

DEFAULT_DSN = "host=localhost port=5432 dbname=marketpulse user=postgres password=devpassword"

DISCLAIMER = (
    "Research & decision-support output only — NOT investment advice or a SEBI-registered "
    "research recommendation. Probabilities are statistical estimates with uncertainty; "
    "AI/ML models are used to generate them. Historical backtests exclude unmodelled "
    "market impact and use free learning data (yfinance), which is not commercially licensed."
)


@dataclass(frozen=True)
class FreshnessConfig:
    """Rules controlling whether stored market data is safe for inference."""
    safe_after_hour_ist: int = 18       # 6:00 PM IST (final daily close settled)
    safe_after_minute_ist: int = 0
    max_delayed_trading_days: int = 2   # 1..2 trading days behind => 'delayed'; older => 'stale'
    min_history_rows: int = 65          # features need up to a 60-day lookback window

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass(frozen=True)
class SignalConfig:
    """Rules turning calibrated probabilities + data status into an actionable signal or No-signal."""
    abstain_threshold: float = 0.45       # minimum top-class probability (matches Month 2 default)
    min_margin: float = 0.05              # minimum gap between top-1 and top-2 probability
    allow_delayed: bool = False           # blueprint §9.1: block signals when data is not fresh
    min_avg_daily_value_inr: float = 0.0  # optional liquidity gate (0 = disabled)
    require_edge_verdict: bool = False    # if True, gates out models whose Month 2 verdict != EDGE
    expected_move_scale: float = 0.8      # E[r] heuristic scale * vol_20 * sqrt(horizon)

    def __post_init__(self):
        if not (0.0 <= self.abstain_threshold <= 1.0):
            raise ValueError("abstain_threshold must be between 0 and 1")
        if not (0.0 <= self.min_margin <= 1.0):
            raise ValueError("min_margin must be between 0 and 1")

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass(frozen=True)
class CostModel:
    """Realistic Indian equity transaction-cost assumptions (in basis points; 1 bp = 0.01%).

    NOTE: Statutory Indian charges (STT, stamp duty, GST, exchange fees) change over time.
    Verify against NSE/SEBI/your broker before any real trading.
    """
    name: str = "india_delivery"
    brokerage_bps_per_side: float = 0.0        # e.g. Rs 0 delivery on discount brokers
    stt_bps_buy: float = 10.0                  # 0.10% delivery STT on buy
    stt_bps_sell: float = 10.0                 # 0.10% delivery STT on sell
    exchange_txn_bps_per_side: float = 0.30    # approx NSE cash turnover charge
    sebi_fee_bps_per_side: float = 0.01        # Rs 10 per crore
    stamp_duty_bps_buy: float = 1.5            # 0.015% on delivery buy (0.003% intraday)
    gst_rate: float = 0.18                     # 18% GST on brokerage + exchange + SEBI fee
    half_spread_bps_per_side: float = 2.5      # bid-ask half-spread impact
    slippage_bps_per_side: float = 2.5         # execution slippage

    def buy_cost_rate(self) -> float:
        """Total fractional cost on a buy leg (e.g. 0.00171 = 17.1 bps)."""
        taxable = self.brokerage_bps_per_side + self.exchange_txn_bps_per_side + self.sebi_fee_bps_per_side
        gst = taxable * self.gst_rate
        total_bps = (
            taxable + gst + self.stt_bps_buy + self.stamp_duty_bps_buy
            + self.half_spread_bps_per_side + self.slippage_bps_per_side
        )
        return total_bps / 10_000.0

    def sell_cost_rate(self) -> float:
        """Total fractional cost on a sell leg (e.g. 0.00156 = 15.6 bps)."""
        taxable = self.brokerage_bps_per_side + self.exchange_txn_bps_per_side + self.sebi_fee_bps_per_side
        gst = taxable * self.gst_rate
        total_bps = (
            taxable + gst + self.stt_bps_sell
            + self.half_spread_bps_per_side + self.slippage_bps_per_side
        )
        return total_bps / 10_000.0

    def round_trip_bps(self) -> float:
        return (self.buy_cost_rate() + self.sell_cost_rate()) * 10_000.0

    def to_dict(self) -> dict:
        d = asdict(self)
        d["buy_cost_bps"] = round(self.buy_cost_rate() * 10_000.0, 3)
        d["sell_cost_bps"] = round(self.sell_cost_rate() * 10_000.0, 3)
        d["round_trip_bps"] = round(self.round_trip_bps(), 3)
        return d


COST_PRESETS: dict[str, CostModel] = {
    "india_delivery": CostModel(name="india_delivery"),
    "india_intraday": CostModel(
        name="india_intraday",
        brokerage_bps_per_side=3.0,
        stt_bps_buy=0.0,
        stt_bps_sell=2.5,
        exchange_txn_bps_per_side=0.30,
        sebi_fee_bps_per_side=0.01,
        stamp_duty_bps_buy=0.3,
        gst_rate=0.18,
        half_spread_bps_per_side=2.0,
        slippage_bps_per_side=2.0,
    ),
    "zero": CostModel(
        name="zero",
        brokerage_bps_per_side=0.0,
        stt_bps_buy=0.0,
        stt_bps_sell=0.0,
        exchange_txn_bps_per_side=0.0,
        sebi_fee_bps_per_side=0.0,
        stamp_duty_bps_buy=0.0,
        gst_rate=0.0,
        half_spread_bps_per_side=0.0,
        slippage_bps_per_side=0.0,
    ),
}


@dataclass(frozen=True)
class BacktestConfig:
    """Simulation rules for the cost-aware backtester."""
    initial_capital: float = 100_000.0
    max_positions: int = 5                # equal-weight slots (each <= 1/max_positions of equity)
    abstain_threshold: float = 0.45       # only trade when top calibrated prob >= threshold
    min_margin: float = 0.05              # minimum top1 - top2 probability margin
    allow_short: bool = False             # retail cash delivery equities default to long-only
    max_adv_participation: float = 0.01   # cap single order at 1% of 20-day avg traded value
    trading_days_per_year: int = 252

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass(frozen=True)
class ServiceSettings:
    """Runtime settings sourced from environment variables (avoids hardcoded prod secrets)."""
    dsn: str
    models_dir: Path
    reports_dir: Path
    default_model: str
    default_timeframe: str

    @classmethod
    def from_env(cls) -> "ServiceSettings":
        return cls(
            dsn=os.environ.get("MARKETPULSE_DSN", DEFAULT_DSN),
            models_dir=Path(os.environ.get("MARKETPULSE_MODELS_DIR", "models")),
            reports_dir=Path(os.environ.get("MARKETPULSE_REPORTS_DIR", "reports/month3")),
            default_model=os.environ.get("MARKETPULSE_DEFAULT_MODEL", "xgboost"),
            default_timeframe=os.environ.get("MARKETPULSE_DEFAULT_TIMEFRAME", "1d"),
        )
