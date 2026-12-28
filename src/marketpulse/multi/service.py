"""Makes every tab use the Nifty 500 models.

The refresh in engine.py already scores all stocks. This service only reads those saved
results for the demo stocks (universe.SYMBOLS), so all tabs show the same numbers.
"""
import datetime as dt
import time

import joblib
import pandas as pd

from marketpulse.api.deps import build_default_service
from marketpulse.ml.config import CLASS_NAMES, LabelConfig
from marketpulse.multi import engine
from marketpulse.services.contracts import (DirectionProbabilities, ModelBundleSummary,
                                            PredictionContract)
from marketpulse.services.freshness import compute_expiry, ensure_ist, next_trading_day
from marketpulse.services.predictor import MarketPulseService, make_prediction_id
from marketpulse.services.signals import (compute_opportunity_score, decide_signal,
                                          estimate_expected_return, normalize_proba)
from marketpulse.universe import SYMBOLS

_CACHE = {}


def model_info(tf):
    """(bundle, metadata) for one timeframe's Nifty 500 model."""
    path = engine.OUT / f"{tf}.joblib"
    if not path.exists():
        raise FileNotFoundError(f"No Nifty 500 model for {tf}: run python -m marketpulse.multi.engine train")
    stamp = path.stat().st_mtime
    if _CACHE.get(tf, (None,))[0] != stamp:
        bundle = joblib.load(path)
        acc, base = bundle["report"]["accuracy"], bundle["report"]["baseline"]
        word = "NO EDGE" if acc - base < 0.01 else "UNPROVEN"
        version = dt.datetime.fromtimestamp(stamp, dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        meta = {"model_name": f"nifty500-{tf}", "version": version,
                "verdict": f"{word} (test {acc:.1%}, simple guess {base:.1%})",
                "feature_columns": list(engine.FEATURE_COLUMNS),
                "metrics": {"accuracy": acc, "baseline": base}}
        _CACHE[tf] = (stamp, bundle, meta)
    return _CACHE[tf][1], _CACHE[tf][2]


_PRICES = {}  # symbols -> (time read, prices)


class Nifty500Service(MarketPulseService):
    def _load_clean_prices(self, symbols=None):
        """Daily prices change once a day, but /health asks for them every 30 seconds."""
        key = tuple(symbols or ())
        if key not in _PRICES or time.time() - _PRICES[key][0] > 900:
            _PRICES[key] = (time.time(), super()._load_clean_prices(symbols))
        return _PRICES[key][1].copy()

    def list_models(self):
        out = []
        for tf in engine.TF:
            try:
                _, m = model_info(tf)
            except FileNotFoundError:
                continue
            out.append(ModelBundleSummary(
                model_name=m["model_name"], version=m["version"],
                model_version=f"{m['model_name']}:{m['version']}", status="research",
                verdict=m["verdict"], feature_version="f1", label_version=f"next-{tf}-candle",
                dataset_fingerprint=None, calibration="sigmoid", created_utc=None,
                holdout_test_metrics_calibrated=m["metrics"], label_config={"horizon": 1}))
        return out

    def predict(self, *, symbols=None, model_name=None, version=None, timeframe="1d",
                signal_cfg=None, log=False, now=None):
        if timeframe not in engine.TF:
            raise ValueError(f"Unknown timeframe '{timeframe}'")
        if log and timeframe != "1d":
            raise ValueError("Only 1-day predictions can be logged: outcomes are scored on daily closes")
        _, meta = model_info(timeframe)
        cfg = signal_cfg or self.signal_cfg
        now_ist = ensure_ist(now)
        naive_now = pd.Timestamp(now_ist).tz_localize(None)
        cells = engine.latest()["signals"].get(timeframe, {})
        mv = f"{meta['model_name']}:{meta['version']}"

        results = []
        for sym in symbols or SYMBOLS:
            cell = cells.get(sym)
            if not cell or "features" not in cell:
                status, why = "unavailable", "waiting for the Nifty 500 refresh"
                candle, probs, feats = naive_now, [1 / 3] * 3, {}
            else:
                candle, probs, feats = pd.Timestamp(cell["candle"]), cell["probs"], cell["features"]
                if engine.too_old(timeframe, candle, naive_now):
                    status, why = "stale", f"last candle {candle} is old (market closed or feed delayed)"
                else:
                    status, why = "fresh", f"candle {candle}"
            p = normalize_proba(probs)
            signal, reason, cls, unc = decide_signal(p, status, cfg, model_verdict=meta["verdict"])
            score, breakdown = compute_opportunity_score(p, status, signal)
            day = candle.date()
            if timeframe == "1d":
                target = next_trading_day(day, 1)
                expiry = compute_expiry(target, "1d")
                key = timeframe
            else:
                target = day
                minutes = 2 * engine.TF[timeframe][0]
                expiry = ensure_ist((candle + pd.Timedelta(minutes=minutes))
                                    .tz_localize("Asia/Kolkata"))
                key = f"{timeframe}@{candle:%H%M}"
            results.append(PredictionContract(
                prediction_id=make_prediction_id(sym, key, day, mv), instrument_id=sym,
                timeframe=timeframe, prediction_timestamp=now_ist, as_of_date=day,
                target_date=target, target_horizon=f"next_{timeframe}_candle", horizon_days=1,
                direction_probabilities=DirectionProbabilities(
                    **{n: round(float(v), 6) for n, v in zip(CLASS_NAMES, p)}),
                predicted_class=cls,
                expected_return=estimate_expected_return(p, feats.get("vol_20"),
                                                         scale=cfg.expected_move_scale),
                uncertainty=unc, signal=signal, signal_reason=reason, opportunity_score=score,
                opportunity_breakdown=breakdown, model_name=meta["model_name"], model_version=mv,
                model_verdict=meta["verdict"], feature_version="f1",
                label_version=f"next-{timeframe}-candle", dataset_fingerprint=None,
                data_status=status, data_status_reason=why, expiry=expiry, research_only=True,
                key_features={k: round(v, 6) for k, v in feats.items()}))
        results.sort(key=lambda r: (r.opportunity_score, r.uncertainty.top_probability), reverse=True)
        if log:
            if self.store is None:
                raise RuntimeError("No prediction store configured")
            self.store.append_predictions([r for r in results if r.data_status == "fresh"])
        return results

    def explain_inputs(self, sym, timeframe):
        bundle, meta = model_info(timeframe)
        cell = engine.latest()["signals"].get(timeframe, {}).get(sym)
        if not cell or "features" not in cell:
            raise FileNotFoundError(f"No {timeframe} signal for {sym} yet: wait for the refresh")
        row = pd.Series({**cell["features"], "date": pd.Timestamp(cell["candle"])})
        return ({"model": bundle["model"], "calibrator": bundle["calibrator"], "metadata": meta},
                row, pd.Series(dtype=float))

    def resolve_pending(self, *, label_cfg=None, now=None):
        floor = engine.TF["1d"][3]  # same "sideways" floor the 1-day model was trained with
        return super().resolve_pending(label_cfg=label_cfg or LabelConfig(min_threshold=floor), now=now)


def build_service():
    service = build_default_service()
    service.__class__ = Nifty500Service  # same stores and settings, new prediction source
    return service
