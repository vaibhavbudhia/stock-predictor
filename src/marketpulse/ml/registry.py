"""A small file-based model registry: every trained model is saved with the exact
information needed to trace and reproduce it (blueprint: versioned, reversible models).

Layout:  models/<model_name>/<version>/{model.joblib, calibrator.joblib, metadata.json}
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import joblib

DEFAULT_ROOT = Path("models")


def new_version() -> str:
    """UTC timestamp used as a version id, e.g. 20261221T093015Z."""
    return datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")


def save_model_bundle(name: str, version: str, model, calibrator, feature_cols, metadata: dict,
                      root: Path | str = DEFAULT_ROOT) -> Path:
    """Write model, calibrator and metadata.json; return the folder."""
    folder = Path(root) / name / version
    folder.mkdir(parents=True, exist_ok=True)
    joblib.dump(model, folder / "model.joblib")
    joblib.dump(calibrator, folder / "calibrator.joblib")
    meta = dict(metadata, model_name=name, version=version, feature_columns=list(feature_cols),
                created_utc=datetime.now(timezone.utc).isoformat())
    (folder / "metadata.json").write_text(json.dumps(meta, indent=2, default=str), encoding="utf-8")
    return folder


def load_model_bundle(folder: Path | str) -> dict:
    """Load a saved bundle -> {"model", "calibrator", "metadata"}."""
    folder = Path(folder)
    return {"model": joblib.load(folder / "model.joblib"),
            "calibrator": joblib.load(folder / "calibrator.joblib"),
            "metadata": json.loads((folder / "metadata.json").read_text(encoding="utf-8"))}


def list_versions(name: str, root: Path | str = DEFAULT_ROOT) -> list:
    """All saved versions of one model, oldest first."""
    base = Path(root) / name
    return sorted(p.name for p in base.iterdir() if p.is_dir()) if base.exists() else []


def latest_version_path(name: str, root: Path | str = DEFAULT_ROOT) -> Path | None:
    """Folder of the newest saved version, or None if there is none."""
    versions = list_versions(name, root)
    return Path(root) / name / versions[-1] if versions else None
