"""Prediction service orchestrator for Month 3.

Bridges Month 1 storage (`daily_prices`, `quarantine`), Month 2 models & features
(`ml.dataset`, `ml.features`, `ml.registry`, `ml.models`), and Month 3 gates,
immutable prediction logging, outcome resolution, and performance tracking.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
from pathlib import Path
from typing import Callable

import numpy as np
import pandas as pd

from marketpulse.ml.config import LabelConfig
from marketpulse.ml.data import clean_prices, load_prices_from_db
from marketpulse.ml.dataset import build_inference_frame
from marketpulse.ml.models import predict_proba
from marketpulse.ml.registry import latest_version_path, list_versions, load_model_bundle
from marketpulse.services.config import FreshnessConfig, SignalConfig
from marketpulse.services.contracts import (
    DirectionProbabilities,
    ModelBundleSummary,
    PredictionContract,
    SymbolDataStatus,
)
from marketpulse.services.freshness import (
    assess_symbol_freshness,
    compute_expiry,
    ensure_ist,
    last_expected_trading_day,
    next_trading_day,
)
from marketpulse.services.performance import compute_performance_report
from marketpulse.services.resolver import resolve_predictions
from marketpulse.services.signals import (
    compute_opportunity_score,
    decide_signal,
    estimate_expected_return,
    normalize_proba,
)
from marketpulse.services.store import PredictionStore

_KEY_FEATURE_NAMES = (
    "ret_1", "ret_5", "sma_ratio_20", "rsi_14", "macd_hist_pct",
    "vol_20", "vol_ratio_20", "mkt_ret_1", "mkt_vol_20", "breadth_1",
)


def make_prediction_id(symbol: str, timeframe: str, as_of_date: dt.date, model_version: str) -> str:
    """Deterministic id so re-running inference for the same (symbol, timeframe, day, model)
    is idempotent in the immutable prediction log."""
    raw = f"{symbol}|{timeframe}|{as_of_date.isoformat()}|{model_version}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:24]


def _default_price_loader(dsn: str) -> Callable[..., pd.DataFrame]:
    def _loader(symbols=None, start=None, end=None) -> pd.DataFrame:
        import psycopg
        con = psycopg.connect(dsn)
        try:
            return load_prices_from_db(symbols=symbols, start=start, end=end, con=con)
        finally:
            con.close()
    return _loader


def _default_quarantine_loader(dsn: str) -> Callable[[], dict[str, int]]:
    def _loader() -> dict[str, int]:
        import psycopg
        con = psycopg.connect(dsn)
        try:
            rows = con.execute(
                "SELECT symbol, COUNT(*) FROM quarantine GROUP BY symbol"
            ).fetchall()
            return {str(sym): int(cnt) for sym, cnt in rows}
        finally:
            con.close()
    return _loader


class MarketPulseService:
    """High-level facade consumed by both the FastAPI app and Month 3 CLIs."""

    def __init__(
        self,
        *,
        models_dir: Path | str = "models",
        reports_dir: Path | str = "reports/month3",
        store: PredictionStore | None = None,
        dsn: str | None = None,
        price_loader: Callable[..., pd.DataFrame] | None = None,
        quarantine_loader: Callable[[], dict[str, int]] | None = None,
        default_model: str = "xgboost",
        freshness_cfg: FreshnessConfig | None = None,
        signal_cfg: SignalConfig | None = None,
    ) -> None:
        self.models_dir = Path(models_dir)
        self.reports_dir = Path(reports_dir)
        self.store = store
        self.dsn = dsn
        self._price_loader = price_loader or (_default_price_loader(dsn) if dsn else None)
        self._quarantine_loader = quarantine_loader or (_default_quarantine_loader(dsn) if dsn else None)
        self.default_model = default_model
        self.freshness_cfg = freshness_cfg or FreshnessConfig()
        self.signal_cfg = signal_cfg or SignalConfig()
        self._bundle_cache: dict[tuple[str, str], dict] = {}

    # ------------------------------------------------------------------ models
    def list_models(self) -> list[ModelBundleSummary]:
        summaries: list[ModelBundleSummary] = []
        if not self.models_dir.exists():
            return summaries
        for model_dir in sorted(p for p in self.models_dir.iterdir() if p.is_dir()):
            name = model_dir.name
            for version in reversed(list_versions(name, self.models_dir)):
                meta_path = model_dir / version / "metadata.json"
                if not meta_path.exists():
                    continue
                meta = json.loads(meta_path.read_text(encoding="utf-8"))
                summaries.append(
                    ModelBundleSummary(
                        model_name=meta.get("model_name", name),
                        version=meta.get("version", version),
                        model_version=f"{meta.get('model_name', name)}:{meta.get('version', version)}",
                        status=meta.get("status", "research"),
                        verdict=meta.get("verdict", "UNKNOWN"),
                        feature_version=meta.get("feature_version"),
                        label_version=meta.get("label_version"),
                        dataset_fingerprint=meta.get("dataset_fingerprint"),
                        calibration=meta.get("calibration"),
                        created_utc=meta.get("created_utc"),
                        holdout_test_metrics_calibrated=meta.get("holdout_test_metrics_calibrated", {}),
                        label_config=meta.get("label_config", {}),
                    )
                )
        return summaries

    def load_bundle(self, model_name: str | None = None, version: str | None = None) -> dict:
        name = model_name or self.default_model
        if version is None:
            path = latest_version_path(name, self.models_dir)
            if path is None:
                raise FileNotFoundError(f"No saved model bundles found for '{name}' in {self.models_dir}")
            version = path.name
        else:
            path = self.models_dir / name / version
            if not path.exists():
                raise FileNotFoundError(f"Model bundle not found: {path}")

        key = (name, version)
        if key not in self._bundle_cache:
            self._bundle_cache[key] = load_model_bundle(path)
        return self._bundle_cache[key]

    # ------------------------------------------------------------- data status
    def _load_clean_prices(self, symbols: list[str] | None = None) -> pd.DataFrame:
        if self._price_loader is None:
            raise RuntimeError("No price loader configured (set MARKETPULSE_DSN or pass price_loader)")
        raw = self._price_loader(symbols=symbols)
        if raw.empty:
            return raw
        clean, _ = clean_prices(raw)
        return clean

    def get_data_status(
        self,
        *,
        symbols: list[str] | None = None,
        now: dt.datetime | pd.Timestamp | None = None,
    ) -> list[SymbolDataStatus]:
        prices = self._load_clean_prices()
        q_counts: dict[str, int] = {}
        if self._quarantine_loader is not None:
            try:
                q_counts = self._quarantine_loader()
            except Exception:
                q_counts = {}

        if prices.empty:
            universe = symbols or []
            return [
                assess_symbol_freshness(sym, None, 0, q_counts.get(sym, 0), now=now, cfg=self.freshness_cfg)
                for sym in universe
            ]

        all_syms = symbols or sorted(prices["symbol"].astype(str).unique().tolist())
        by_sym = prices.groupby("symbol")["date"]
        counts = by_sym.size().to_dict()
        latests = by_sym.max().to_dict()

        out: list[SymbolDataStatus] = []
        for sym in all_syms:
            latest_ts = latests.get(sym)
            latest_d = pd.Timestamp(latest_ts).date() if latest_ts is not None else None
            out.append(
                assess_symbol_freshness(
                    sym,
                    latest_d,
                    int(counts.get(sym, 0)),
                    q_counts.get(sym, 0),
                    now=now,
                    cfg=self.freshness_cfg,
                )
            )
        return out

    # -------------------------------------------------------------- inference
    def _avg_daily_values(self, prices: pd.DataFrame, window: int = 20) -> dict[str, float]:
        out: dict[str, float] = {}
        for sym, g in prices.sort_values(["symbol", "date"]).groupby("symbol", sort=True):
            tail = g.tail(window)
            adv = float((tail["close"].astype(float) * tail["volume"].astype(float)).mean())
            if np.isfinite(adv):
                out[str(sym)] = adv
        return out

    def _unavailable_prediction(
        self,
        symbol: str,
        timeframe: str,
        bundle: dict,
        reason: str,
        now_ist: dt.datetime,
        expected_date: dt.date,
    ) -> PredictionContract:
        meta = bundle["metadata"]
        label_cfg = meta.get("label_config", {})
        horizon = int(label_cfg.get("horizon", 1))
        target_d = next_trading_day(expected_date, horizon)
        mv = f"{meta['model_name']}:{meta['version']}"
        p = np.array([1.0 / 3.0, 1.0 / 3.0, 1.0 / 3.0])
        signal, sig_reason, pred_cls, unc = decide_signal(
            p, "unavailable", self.signal_cfg, model_verdict=meta.get("verdict", "")
        )
        score, brk = compute_opportunity_score(p, "unavailable", signal)
        return PredictionContract(
            prediction_id=make_prediction_id(symbol, timeframe, expected_date, mv),
            instrument_id=symbol,
            timeframe=timeframe,
            prediction_timestamp=now_ist,
            as_of_date=expected_date,
            target_date=target_d,
            target_horizon=f"next_{horizon}_trading_day" if horizon == 1 else f"next_{horizon}_trading_days",
            horizon_days=horizon,
            direction_probabilities=DirectionProbabilities(down=1/3, sideways=1/3, up=1/3),
            predicted_class=pred_cls,
            expected_return=None,
            uncertainty=unc,
            signal=signal,
            signal_reason=sig_reason,
            opportunity_score=score,
            opportunity_breakdown=brk,
            model_name=meta["model_name"],
            model_version=mv,
            model_verdict=meta.get("verdict", "UNKNOWN"),
            feature_version=meta.get("feature_version", "unknown"),
            label_version=meta.get("label_version", "unknown"),
            dataset_fingerprint=meta.get("dataset_fingerprint"),
            data_status="unavailable",
            data_status_reason=reason,
            expiry=compute_expiry(target_d, timeframe),
            research_only=not str(meta.get("verdict", "")).startswith("EDGE"),
            key_features={},
        )

    def predict(
        self,
        *,
        symbols: list[str] | None = None,
        model_name: str | None = None,
        version: str | None = None,
        timeframe: str = "1d",
        signal_cfg: SignalConfig | None = None,
        log: bool = False,
        now: dt.datetime | pd.Timestamp | None = None,
    ) -> list[PredictionContract]:
        """Generate calibrated, gate-checked PredictionContract records for one or more symbols.

        IMPORTANT: Market-context features (`mkt_ret_1`, `breadth_1`, etc.) require the
        full loaded universe on each date, so we ALWAYS load all symbols first, compute
        features across the universe, and only filter to `symbols` at the output step.
        """
        if timeframe != "1d":
            raise ValueError(
                f"Timeframe '{timeframe}' is not yet enabled for live inference "
                "(only '1d' has sufficient licensed/historical depth from Month 2)."
            )
        cfg = signal_cfg or self.signal_cfg
        now_ist = ensure_ist(now)
        expected_date = last_expected_trading_day(now_ist, self.freshness_cfg)
        bundle = self.load_bundle(model_name, version)
        meta = bundle["metadata"]
        label_cfg = meta.get("label_config", {})
        horizon = int(label_cfg.get("horizon", 1))
        model_verdict = str(meta.get("verdict", "UNKNOWN"))
        mv = f"{meta['model_name']}:{meta['version']}"
        feature_cols = meta["feature_columns"]

        prices = self._load_clean_prices()
        if prices.empty:
            targets = symbols or []
            return [
                self._unavailable_prediction(s, timeframe, bundle, "no stored price data", now_ist, expected_date)
                for s in targets
            ]

        all_syms = sorted(prices["symbol"].astype(str).unique().tolist())
        requested = symbols or all_syms
        status_map = {
            st.symbol: st
            for st in self.get_data_status(symbols=requested, now=now_ist)
        }
        adv_map = self._avg_daily_values(prices)

        # Build inference features across the FULL universe so market context is honest
        inf_frame = build_inference_frame(prices)
        inf_by_sym = {str(r["symbol"]): r for _, r in inf_frame.iterrows()}

        # Score every stock in one model call; one call per stock is far too slow for 500
        proba_by_sym = {}
        scorable = [s for s in requested if s in inf_by_sym]
        if scorable:
            X_all = pd.DataFrame([inf_by_sym[s][feature_cols].to_dict() for s in scorable]).astype(float)
            cal_all = bundle["calibrator"].transform(predict_proba(bundle["model"], X_all))
            proba_by_sym = dict(zip(scorable, cal_all))

        results: list[PredictionContract] = []
        for sym in requested:
            st = status_map.get(sym)
            row = inf_by_sym.get(sym)
            if row is None or st is None or st.data_status == "unavailable":
                reason = st.reason if st else f"insufficient feature history for {sym}"
                results.append(self._unavailable_prediction(sym, timeframe, bundle, reason, now_ist, expected_date))
                continue

            cal_proba = normalize_proba(proba_by_sym[sym])

            signal, sig_reason, pred_cls, unc = decide_signal(
                cal_proba,
                st.data_status,
                cfg,
                avg_daily_value_inr=adv_map.get(sym),
                model_verdict=model_verdict,
            )
            vol_20 = float(row["vol_20"]) if "vol_20" in row and pd.notna(row["vol_20"]) else None
            exp_ret = estimate_expected_return(
                cal_proba, vol_20, horizon_days=horizon, scale=cfg.expected_move_scale
            )
            score, brk = compute_opportunity_score(cal_proba, st.data_status, signal)

            as_of_d = pd.Timestamp(row["date"]).date()
            target_d = next_trading_day(as_of_d, horizon)
            key_feats = {
                k: round(float(row[k]), 6)
                for k in _KEY_FEATURE_NAMES
                if k in row and pd.notna(row[k])
            }

            results.append(
                PredictionContract(
                    prediction_id=make_prediction_id(sym, timeframe, as_of_d, mv),
                    instrument_id=sym,
                    timeframe=timeframe,
                    prediction_timestamp=now_ist,
                    as_of_date=as_of_d,
                    target_date=target_d,
                    target_horizon=f"next_{horizon}_trading_day" if horizon == 1 else f"next_{horizon}_trading_days",
                    horizon_days=horizon,
                    direction_probabilities=DirectionProbabilities(
                        down=round(float(cal_proba[0]), 6),
                        sideways=round(float(cal_proba[1]), 6),
                        up=round(float(cal_proba[2]), 6),
                    ),
                    predicted_class=pred_cls,
                    expected_return=exp_ret,
                    uncertainty=unc,
                    signal=signal,
                    signal_reason=sig_reason,
                    opportunity_score=score,
                    opportunity_breakdown=brk,
                    model_name=meta["model_name"],
                    model_version=mv,
                    model_verdict=model_verdict,
                    feature_version=meta.get("feature_version", "unknown"),
                    label_version=meta.get("label_version", "unknown"),
                    dataset_fingerprint=meta.get("dataset_fingerprint"),
                    data_status=st.data_status,
                    data_status_reason=st.reason,
                    expiry=compute_expiry(target_d, timeframe),
                    research_only=not model_verdict.startswith("EDGE"),
                    key_features=key_feats,
                )
            )

        # Rank highest opportunity first
        results.sort(key=lambda p: (p.opportunity_score, p.uncertainty.top_probability), reverse=True)

        if log:
            if self.store is None:
                raise RuntimeError("No prediction store configured")
            self.store.append_predictions(results)
        return results

    # ---------------------------------------------------- log / resolve / perf
    def resolve_pending(
        self,
        *,
        label_cfg: LabelConfig | None = None,
        now: dt.datetime | pd.Timestamp | None = None,
    ) -> dict:
        if self.store is None:
            raise RuntimeError("No prediction store configured")
        prices = self._load_clean_prices()
        return resolve_predictions(self.store, prices, label_cfg=label_cfg, now=now)

    def performance(
        self,
        *,
        symbol: str | None = None,
        model_version: str | None = None,
        timeframe: str | None = None,
    ) -> dict:
        if self.store is None:
            raise RuntimeError("No prediction store configured")
        return compute_performance_report(
            self.store, symbol=symbol, model_version=model_version, timeframe=timeframe
        )

    # --------------------------------------------------------------- backtests
    def list_backtests(self) -> list[dict]:
        if not self.reports_dir.exists():
            return []
        items = []
        for path in sorted(self.reports_dir.glob("bt_*.json"), reverse=True):
            data = json.loads(path.read_text(encoding="utf-8"))
            items.append({
                "run_id": data.get("run_id", path.stem),
                "model_name": data.get("model_name"),
                "period_start": data.get("period_start"),
                "period_end": data.get("period_end"),
                "cost_preset": data.get("cost_model", {}).get("name"),
                "net_total_return": data.get("strategies", {}).get("net", {}).get("total_return"),
                "net_sharpe": data.get("strategies", {}).get("net", {}).get("sharpe"),
                "verdict": data.get("verdict"),
                "created_utc": data.get("created_utc"),
            })
        return items

    def get_backtest(self, run_id: str) -> dict:
        path = self.reports_dir / f"{run_id}.json"
        if not path.exists():
            raise FileNotFoundError(f"Backtest report not found: {run_id}")
        return json.loads(path.read_text(encoding="utf-8"))
