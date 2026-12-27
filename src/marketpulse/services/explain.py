"""Month 4 Explainable AI (XAI) module — completely segregated from Months 1–3.

Explains which features pushed a saved model's prediction up or down for the
predicted class. IMPORTANT (Blueprint §3.3): this explains MODEL behaviour, NOT
why the real-world market actually moved.

Method priority (zero mandatory extra packages):
  1. Native XGBoost `pred_contribs=True` (exact TreeSHAP log-odds contributions)
  2. `shap.TreeExplainer` if the optional `shap` package is installed
  3. Local sensitivity proxy for Random Forest (finite-difference impact vs 0/neutral)
"""
from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd

from marketpulse.ml.config import CLASS_NAMES, N_CLASSES
from marketpulse.ml.dataset import build_inference_frame
from marketpulse.ml.models import predict_proba
from marketpulse.services.config import DISCLAIMER
from marketpulse.services.predictor import MarketPulseService

FEATURE_LABELS: dict[str, str] = {
    "ret_1": "1-day return",
    "ret_2": "2-day return",
    "ret_3": "3-day return",
    "ret_5": "5-day return",
    "ret_10": "10-day return",
    "ret_20": "20-day return",
    "sma_ratio_5": "Price vs 5-day SMA",
    "sma_ratio_20": "Price vs 20-day SMA",
    "sma_ratio_50": "Price vs 50-day SMA",
    "rsi_14": "RSI (14-day)",
    "macd_hist_pct": "MACD histogram (%)",
    "vol_20": "20-day volatility",
    "atr_pct_14": "ATR 14-day (%)",
    "range_pct": "Intraday range (%)",
    "gap_pct": "Overnight gap (%)",
    "vol_ratio_20": "Volume vs 20-day avg",
    "dist_high_60": "Distance from 60-day high",
    "mkt_ret_1": "Market 1-day return",
    "mkt_ret_5": "Market 5-day return",
    "mkt_vol_20": "Market 20-day volatility",
    "breadth_1": "Market breadth (% up)",
    "rel_ret_5": "Relative 5-day return vs mkt",
}


def _xgboost_treeshap(model, X: pd.DataFrame, target_idx: int) -> tuple[np.ndarray, float, str] | None:
    """Use XGBoost's built-in exact TreeSHAP (`pred_contribs=True`) without extra packages."""
    try:
        import xgboost as xgb

        if not hasattr(model, "get_booster"):
            return None
        booster = model.get_booster()
        dmat = xgb.DMatrix(X.to_numpy(dtype=float), feature_names=list(X.columns))
        raw = booster.predict(dmat, pred_contribs=True)
        arr = np.asarray(raw, dtype=float)
        # Multi-class shape: (n_samples, n_classes, n_features + 1)
        if arr.ndim == 3 and arr.shape[1] == N_CLASSES:
            vec = arr[0, target_idx]
        elif arr.ndim == 2 and arr.shape[1] == (X.shape[1] + 1) * N_CLASSES:
            vec = arr[0].reshape(N_CLASSES, X.shape[1] + 1)[target_idx]
        else:
            return None
        return vec[:-1], float(vec[-1]), "xgboost_treeshap"
    except Exception:
        return None


def _shap_tree_explainer(model, X: pd.DataFrame, target_idx: int) -> tuple[np.ndarray, float, str] | None:
    """Optional `shap.TreeExplainer` path when the user installs `shap`."""
    try:
        import shap  # type: ignore

        explainer = shap.TreeExplainer(model)
        vals = explainer.shap_values(X)
        if isinstance(vals, list):
            contribs = np.asarray(vals[target_idx][0], dtype=float)
            base = float(np.asarray(explainer.expected_value)[target_idx])
        else:
            arr = np.asarray(vals, dtype=float)
            if arr.ndim == 3:
                contribs = arr[0, :, target_idx]
                base = float(np.asarray(explainer.expected_value)[target_idx])
            else:
                return None
        return contribs, base, "shap_tree"
    except Exception:
        return None


def _local_perturbation(
    model,
    X: pd.DataFrame,
    ref_means: pd.Series,
    target_idx: int,
) -> tuple[np.ndarray, float, str]:
    """Model-agnostic fallback: measure ΔP(target_class) when replacing each feature
    with the cross-sectional universe median/mean on the same date."""
    base_p = float(predict_proba(model, X)[0, target_idx])
    contribs = np.zeros(X.shape[1], dtype=float)
    for i, col in enumerate(X.columns):
        alt = X.copy()
        alt_val = float(ref_means.get(col, 0.0))
        if not math.isfinite(alt_val):
            alt_val = 0.0
        alt.iloc[0, i] = alt_val
        alt_p = float(predict_proba(model, alt)[0, target_idx])
        contribs[i] = base_p - alt_p
    return contribs, base_p, "local_perturbation"


def _compute_contributions(
    model,
    X: pd.DataFrame,
    ref_means: pd.Series,
    target_idx: int,
) -> tuple[np.ndarray, float, str]:
    res = _xgboost_treeshap(model, X, target_idx)
    if res is not None:
        return res
    res = _shap_tree_explainer(model, X, target_idx)
    if res is not None:
        return res
    return _local_perturbation(model, X, ref_means, target_idx)


def _label(col: str, timeframe: str) -> str:
    text = FEATURE_LABELS.get(col, col)
    if timeframe == "1d":
        return text
    text = {"range_pct": "Candle range (%)", "gap_pct": "Gap from last close (%)"}.get(col, text)
    return text.replace("-day", "-candle")


def explain_symbol(
    svc: MarketPulseService,
    symbol: str,
    *,
    model_name: str | None = None,
    version: str | None = None,
    target_class: str | None = None,
    top_k: int = 10,
    timeframe: str = "1d",
) -> dict[str, Any]:
    """Return structured feature attributions for `symbol`'s latest trading day."""
    sym = symbol.upper()
    if hasattr(svc, "explain_inputs"):  # Nifty 500 models: explain the saved signal
        bundle, row, ref_means = svc.explain_inputs(sym, timeframe)
        meta = bundle["metadata"]
        feature_cols: list[str] = list(meta["feature_columns"])
        mv = f"{meta['model_name']}:{meta['version']}"
        X = pd.DataFrame([row[feature_cols].to_dict()]).astype(float)
    else:
        bundle = svc.load_bundle(model_name, version)
        meta = bundle["metadata"]
        feature_cols: list[str] = list(meta["feature_columns"])
        mv = f"{meta['model_name']}:{meta['version']}"

        prices = svc._load_clean_prices()
        if prices.empty:
            raise FileNotFoundError("No price history available to explain.")

        # Full-universe context required for market-context features
        inf_frame = build_inference_frame(prices)
        matches = inf_frame[inf_frame["symbol"] == sym]
        if matches.empty:
            raise FileNotFoundError(f"No feature row available for symbol '{sym}'.")
        row = matches.iloc[0]
        X = pd.DataFrame([row[feature_cols].to_dict()])
        ref_means = inf_frame[feature_cols].mean(numeric_only=True)

    raw_p = predict_proba(bundle["model"], X)
    cal_p = bundle["calibrator"].transform(raw_p)[0]
    if target_class is not None:
        if target_class not in CLASS_NAMES:
            raise ValueError(f"target_class must be one of {CLASS_NAMES}")
        target_idx = CLASS_NAMES.index(target_class)
    else:
        target_idx = int(np.argmax(cal_p))
    explained_class = CLASS_NAMES[target_idx]

    contribs, base_value, method = _compute_contributions(
        bundle["model"], X, ref_means, target_idx
    )

    items = []
    for col, val, eff in zip(feature_cols, X.iloc[0].to_numpy(dtype=float), contribs):
        items.append({
            "feature": col,
            "label": _label(col, timeframe),
            "value": round(float(val), 6) if math.isfinite(float(val)) else None,
            "contribution": round(float(eff), 6),
            "direction": "supports" if eff > 0 else ("opposes" if eff < 0 else "neutral"),
        })

    items.sort(key=lambda d: abs(d["contribution"]), reverse=True)
    top_items = items[: max(1, min(top_k, len(items)))]
    supporting = [d for d in top_items if d["contribution"] > 0]
    opposing = [d for d in top_items if d["contribution"] < 0]

    top_pos_txt = (
        ", ".join(f"{d['label']} ({d['contribution']:+.4f})" for d in supporting[:2])
        if supporting else "none strongly supporting"
    )
    top_neg_txt = (
        ", ".join(f"{d['label']} ({d['contribution']:+.4f})" for d in opposing[:2])
        if opposing else "none strongly opposing"
    )
    unit = "log-odds" if method in ("xgboost_treeshap", "shap_tree") else "probability delta"
    summary = (
        f"For class '{explained_class}' ({mv}), top supporting model inputs: {top_pos_txt}. "
        f"Top opposing/contradictory inputs: {top_neg_txt}. "
        f"Units: {unit} ({method})."
    )

    return {
        "instrument_id": sym,
        "as_of_date": str(pd.Timestamp(row["date"]).date()),
        "model_name": meta["model_name"],
        "model_version": mv,
        "model_verdict": meta.get("verdict", "UNKNOWN"),
        "explained_class": explained_class,
        "method": method,
        "unit": unit,
        "base_value": round(base_value, 6),
        "direction_probabilities": {
            "down": round(float(cal_p[0]), 6),
            "sideways": round(float(cal_p[1]), 6),
            "up": round(float(cal_p[2]), 6),
        },
        "summary": summary,
        "contributions": top_items,
        "supporting_count": len(supporting),
        "opposing_count": len(opposing),
        "caveat": (
            "Feature attribution describes how inputs influenced THIS statistical model's output, "
            "NOT why the stock market actually moved."
        ),
        "disclaimer": DISCLAIMER,
    }
