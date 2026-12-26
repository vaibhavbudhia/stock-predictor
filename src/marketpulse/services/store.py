"""Immutable prediction log & outcome store (Blueprint §3.5 & §9.1).

Two implementations share the same interface:
  * PostgresPredictionStore  - PostgreSQL + TimescaleDB with append-only triggers
                               preventing UPDATE/DELETE on `predictions` and
                               `prediction_outcomes`.
  * InMemoryPredictionStore  - Exact same contract for unit tests & offline runs.

Design rule: historical predictions are NEVER overwritten or deleted. Corrections
and outcomes are stored as separate append-only records referencing prediction_id.
"""
from __future__ import annotations

import json
from typing import Protocol

from marketpulse.services.contracts import (
    PredictionContract,
    PredictionLogEntry,
    PredictionOutcome,
)

PREDICTION_SCHEMA = """
CREATE TABLE IF NOT EXISTS predictions (
    prediction_id TEXT NOT NULL,
    instrument_id TEXT NOT NULL,
    timeframe TEXT NOT NULL,
    prediction_timestamp TIMESTAMPTZ NOT NULL,
    as_of_date DATE NOT NULL,
    target_date DATE NOT NULL,
    target_horizon TEXT NOT NULL,
    horizon_days INTEGER NOT NULL,
    p_down DOUBLE PRECISION NOT NULL,
    p_sideways DOUBLE PRECISION NOT NULL,
    p_up DOUBLE PRECISION NOT NULL,
    predicted_class TEXT NOT NULL,
    expected_return DOUBLE PRECISION,
    uncertainty_json JSONB NOT NULL,
    signal TEXT NOT NULL,
    signal_reason TEXT NOT NULL,
    opportunity_score DOUBLE PRECISION NOT NULL,
    opportunity_breakdown_json JSONB,
    model_name TEXT NOT NULL,
    model_version TEXT NOT NULL,
    model_verdict TEXT NOT NULL,
    feature_version TEXT NOT NULL,
    label_version TEXT NOT NULL,
    dataset_fingerprint TEXT,
    data_status TEXT NOT NULL,
    data_status_reason TEXT NOT NULL,
    expiry TIMESTAMPTZ NOT NULL,
    research_only BOOLEAN NOT NULL DEFAULT TRUE,
    key_features_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    logged_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (prediction_id, prediction_timestamp)
);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'timescaledb') THEN
        PERFORM create_hypertable(
            'predictions', 'prediction_timestamp',
            chunk_time_interval => INTERVAL '30 days',
            if_not_exists => TRUE
        );
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_predictions_lookup
    ON predictions (instrument_id, target_date, model_version);

CREATE TABLE IF NOT EXISTS prediction_outcomes (
    prediction_id TEXT PRIMARY KEY,
    instrument_id TEXT NOT NULL,
    target_date DATE NOT NULL,
    base_close DOUBLE PRECISION NOT NULL,
    actual_close DOUBLE PRECISION NOT NULL,
    realized_return DOUBLE PRECISION NOT NULL,
    threshold_used DOUBLE PRECISION NOT NULL,
    actual_class TEXT NOT NULL,
    is_class_correct BOOLEAN NOT NULL,
    is_signal_hit BOOLEAN,
    log_loss DOUBLE PRECISION NOT NULL,
    resolved_at TIMESTAMPTZ NOT NULL
);

CREATE OR REPLACE FUNCTION marketpulse_prevent_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Table % is append-only (immutable prediction history). % is forbidden.',
        TG_TABLE_NAME, TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_predictions_immutable ON predictions;
CREATE TRIGGER trg_predictions_immutable
    BEFORE UPDATE OR DELETE ON predictions
    FOR EACH ROW EXECUTE FUNCTION marketpulse_prevent_mutation();

DROP TRIGGER IF EXISTS trg_outcomes_immutable ON prediction_outcomes;
CREATE TRIGGER trg_outcomes_immutable
    BEFORE UPDATE OR DELETE ON prediction_outcomes
    FOR EACH ROW EXECUTE FUNCTION marketpulse_prevent_mutation();
"""


class PredictionStore(Protocol):
    def append_predictions(self, predictions: list[PredictionContract]) -> int: ...

    def list_predictions(
        self,
        *,
        symbol: str | None = None,
        model_version: str | None = None,
        signal: str | None = None,
        timeframe: str | None = None,
        limit: int = 100,
        offset: int = 0,
    ) -> list[PredictionLogEntry]: ...

    def list_unresolved(self, *, max_target_date=None) -> list[PredictionContract]: ...

    def append_outcomes(self, outcomes: list[PredictionOutcome]) -> int: ...

    def list_resolved(
        self,
        *,
        symbol: str | None = None,
        model_version: str | None = None,
        timeframe: str | None = None,
    ) -> list[PredictionLogEntry]: ...


class InMemoryPredictionStore:
    """Append-only in-memory store with the exact same immutability semantics."""

    def __init__(self) -> None:
        self._predictions: dict[str, PredictionContract] = {}
        self._outcomes: dict[str, PredictionOutcome] = {}

    def append_predictions(self, predictions: list[PredictionContract]) -> int:
        inserted = 0
        for p in predictions:
            if p.prediction_id in self._predictions:
                continue  # ON CONFLICT DO NOTHING
            # Deep copy so external caller mutation cannot alter stored history
            self._predictions[p.prediction_id] = p.model_copy(deep=True)
            inserted += 1
        return inserted

    def list_predictions(
        self,
        *,
        symbol: str | None = None,
        model_version: str | None = None,
        signal: str | None = None,
        timeframe: str | None = None,
        limit: int = 100,
        offset: int = 0,
    ) -> list[PredictionLogEntry]:
        items = list(self._predictions.values())
        if symbol:
            items = [p for p in items if p.instrument_id == symbol]
        if model_version:
            items = [p for p in items if p.model_version == model_version]
        if signal:
            items = [p for p in items if p.signal == signal]
        if timeframe:
            items = [p for p in items if p.timeframe == timeframe]
        items.sort(key=lambda p: (p.prediction_timestamp, p.instrument_id), reverse=True)
        sliced = items[offset : offset + limit]
        return [
            PredictionLogEntry(
                prediction=p.model_copy(deep=True),
                outcome=self._outcomes[p.prediction_id].model_copy(deep=True)
                if p.prediction_id in self._outcomes else None,
            )
            for p in sliced
        ]

    def list_unresolved(self, *, max_target_date=None) -> list[PredictionContract]:
        out = []
        for pid, p in self._predictions.items():
            if pid in self._outcomes:
                continue
            if max_target_date is not None and p.target_date > max_target_date:
                continue
            out.append(p.model_copy(deep=True))
        out.sort(key=lambda p: (p.target_date, p.instrument_id))
        return out

    def append_outcomes(self, outcomes: list[PredictionOutcome]) -> int:
        inserted = 0
        for o in outcomes:
            if o.prediction_id not in self._predictions:
                raise KeyError(f"Unknown prediction_id: {o.prediction_id}")
            if o.prediction_id in self._outcomes:
                continue  # ON CONFLICT DO NOTHING
            self._outcomes[o.prediction_id] = o.model_copy(deep=True)
            inserted += 1
        return inserted

    def list_resolved(
        self,
        *,
        symbol: str | None = None,
        model_version: str | None = None,
        timeframe: str | None = None,
    ) -> list[PredictionLogEntry]:
        out = []
        for pid, outcome in self._outcomes.items():
            p = self._predictions[pid]
            if symbol and p.instrument_id != symbol:
                continue
            if model_version and p.model_version != model_version:
                continue
            if timeframe and p.timeframe != timeframe:
                continue
            out.append(PredictionLogEntry(
                prediction=p.model_copy(deep=True),
                outcome=outcome.model_copy(deep=True),
            ))
        out.sort(key=lambda e: (e.prediction.target_date, e.prediction.instrument_id))
        return out


class PostgresPredictionStore:
    """PostgreSQL + TimescaleDB append-only prediction log."""

    def __init__(self, dsn: str) -> None:
        self.dsn = dsn

    def _connect(self):
        import psycopg  # lazy import so tests without psycopg/Postgres remain decoupled
        con = psycopg.connect(self.dsn)
        con.execute(PREDICTION_SCHEMA)
        con.commit()
        return con

    def append_predictions(self, predictions: list[PredictionContract]) -> int:
        if not predictions:
            return 0
        rows = [
            (
                p.prediction_id,
                p.instrument_id,
                p.timeframe,
                p.prediction_timestamp,
                p.as_of_date,
                p.target_date,
                p.target_horizon,
                p.horizon_days,
                p.direction_probabilities.down,
                p.direction_probabilities.sideways,
                p.direction_probabilities.up,
                p.predicted_class,
                p.expected_return,
                json.dumps(p.uncertainty.model_dump()),
                p.signal,
                p.signal_reason,
                p.opportunity_score,
                json.dumps(p.opportunity_breakdown.model_dump()) if p.opportunity_breakdown else None,
                p.model_name,
                p.model_version,
                p.model_verdict,
                p.feature_version,
                p.label_version,
                p.dataset_fingerprint,
                p.data_status,
                p.data_status_reason,
                p.expiry,
                p.research_only,
                json.dumps(p.key_features),
            )
            for p in predictions
        ]
        sql = """
            INSERT INTO predictions (
                prediction_id, instrument_id, timeframe, prediction_timestamp,
                as_of_date, target_date, target_horizon, horizon_days,
                p_down, p_sideways, p_up, predicted_class, expected_return,
                uncertainty_json, signal, signal_reason, opportunity_score,
                opportunity_breakdown_json, model_name, model_version, model_verdict,
                feature_version, label_version, dataset_fingerprint, data_status,
                data_status_reason, expiry, research_only, key_features_json
            ) VALUES (
                %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                %s::jsonb, %s, %s, %s, %s::jsonb, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb
            )
            ON CONFLICT (prediction_id, prediction_timestamp) DO NOTHING
        """
        con = self._connect()
        try:
            with con.cursor() as cur:
                cur.executemany(sql, rows)
                inserted = cur.rowcount
            con.commit()
            return max(inserted, 0)
        finally:
            con.close()

    @staticmethod
    def _row_to_contract(r) -> PredictionContract:
        return PredictionContract(
            prediction_id=r[0],
            instrument_id=r[1],
            timeframe=r[2],
            prediction_timestamp=r[3],
            as_of_date=r[4],
            target_date=r[5],
            target_horizon=r[6],
            horizon_days=r[7],
            direction_probabilities={"down": r[8], "sideways": r[9], "up": r[10]},
            predicted_class=r[11],
            expected_return=r[12],
            uncertainty=r[13],
            signal=r[14],
            signal_reason=r[15],
            opportunity_score=r[16],
            opportunity_breakdown=r[17],
            model_name=r[18],
            model_version=r[19],
            model_verdict=r[20],
            feature_version=r[21],
            label_version=r[22],
            dataset_fingerprint=r[23],
            data_status=r[24],
            data_status_reason=r[25],
            expiry=r[26],
            research_only=r[27],
            key_features=r[28] or {},
        )

    @staticmethod
    def _row_to_outcome(r, offset: int) -> PredictionOutcome | None:
        if r[offset] is None:
            return None
        return PredictionOutcome(
            prediction_id=r[offset],
            instrument_id=r[offset + 1],
            target_date=r[offset + 2],
            base_close=r[offset + 3],
            actual_close=r[offset + 4],
            realized_return=r[offset + 5],
            threshold_used=r[offset + 6],
            actual_class=r[offset + 7],
            is_class_correct=r[offset + 8],
            is_signal_hit=r[offset + 9],
            log_loss=r[offset + 10],
            resolved_at=r[offset + 11],
        )

    _PRED_COLS = """
        p.prediction_id, p.instrument_id, p.timeframe, p.prediction_timestamp,
        p.as_of_date, p.target_date, p.target_horizon, p.horizon_days,
        p.p_down, p.p_sideways, p.p_up, p.predicted_class, p.expected_return,
        p.uncertainty_json, p.signal, p.signal_reason, p.opportunity_score,
        p.opportunity_breakdown_json, p.model_name, p.model_version, p.model_verdict,
        p.feature_version, p.label_version, p.dataset_fingerprint, p.data_status,
        p.data_status_reason, p.expiry, p.research_only, p.key_features_json
    """

    _OUT_COLS = """
        o.prediction_id, o.instrument_id, o.target_date, o.base_close, o.actual_close,
        o.realized_return, o.threshold_used, o.actual_class, o.is_class_correct,
        o.is_signal_hit, o.log_loss, o.resolved_at
    """

    def list_predictions(
        self,
        *,
        symbol: str | None = None,
        model_version: str | None = None,
        signal: str | None = None,
        timeframe: str | None = None,
        limit: int = 100,
        offset: int = 0,
    ) -> list[PredictionLogEntry]:
        sql = f"""
            SELECT {self._PRED_COLS}, {self._OUT_COLS}
            FROM predictions p
            LEFT JOIN prediction_outcomes o ON o.prediction_id = p.prediction_id
            WHERE TRUE
        """
        params: list = []
        if symbol:
            sql += " AND p.instrument_id = %s"
            params.append(symbol)
        if model_version:
            sql += " AND p.model_version = %s"
            params.append(model_version)
        if signal:
            sql += " AND p.signal = %s"
            params.append(signal)
        if timeframe:
            sql += " AND p.timeframe = %s"
            params.append(timeframe)
        sql += " ORDER BY p.prediction_timestamp DESC, p.instrument_id ASC LIMIT %s OFFSET %s"
        params.extend([limit, offset])

        con = self._connect()
        try:
            rows = con.execute(sql, params).fetchall()
            return [
                PredictionLogEntry(
                    prediction=self._row_to_contract(r),
                    outcome=self._row_to_outcome(r, 29),
                )
                for r in rows
            ]
        finally:
            con.close()

    def list_unresolved(self, *, max_target_date=None) -> list[PredictionContract]:
        sql = f"""
            SELECT {self._PRED_COLS}
            FROM predictions p
            LEFT JOIN prediction_outcomes o ON o.prediction_id = p.prediction_id
            WHERE o.prediction_id IS NULL
        """
        params: list = []
        if max_target_date is not None:
            sql += " AND p.target_date <= %s"
            params.append(max_target_date)
        sql += " ORDER BY p.target_date ASC, p.instrument_id ASC"

        con = self._connect()
        try:
            rows = con.execute(sql, params).fetchall()
            return [self._row_to_contract(r) for r in rows]
        finally:
            con.close()

    def append_outcomes(self, outcomes: list[PredictionOutcome]) -> int:
        if not outcomes:
            return 0
        rows = [
            (
                o.prediction_id,
                o.instrument_id,
                o.target_date,
                o.base_close,
                o.actual_close,
                o.realized_return,
                o.threshold_used,
                o.actual_class,
                o.is_class_correct,
                o.is_signal_hit,
                o.log_loss,
                o.resolved_at,
            )
            for o in outcomes
        ]
        sql = """
            INSERT INTO prediction_outcomes (
                prediction_id, instrument_id, target_date, base_close, actual_close,
                realized_return, threshold_used, actual_class, is_class_correct,
                is_signal_hit, log_loss, resolved_at
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            ON CONFLICT (prediction_id) DO NOTHING
        """
        con = self._connect()
        try:
            with con.cursor() as cur:
                cur.executemany(sql, rows)
                inserted = cur.rowcount
            con.commit()
            return max(inserted, 0)
        finally:
            con.close()

    def list_resolved(
        self,
        *,
        symbol: str | None = None,
        model_version: str | None = None,
        timeframe: str | None = None,
    ) -> list[PredictionLogEntry]:
        sql = f"""
            SELECT {self._PRED_COLS}, {self._OUT_COLS}
            FROM predictions p
            INNER JOIN prediction_outcomes o ON o.prediction_id = p.prediction_id
            WHERE TRUE
        """
        params: list = []
        if symbol:
            sql += " AND p.instrument_id = %s"
            params.append(symbol)
        if model_version:
            sql += " AND p.model_version = %s"
            params.append(model_version)
        if timeframe:
            sql += " AND p.timeframe = %s"
            params.append(timeframe)
        sql += " ORDER BY p.target_date ASC, p.instrument_id ASC"

        con = self._connect()
        try:
            rows = con.execute(sql, params).fetchall()
            return [
                PredictionLogEntry(
                    prediction=self._row_to_contract(r),
                    outcome=self._row_to_outcome(r, 29),
                )
                for r in rows
            ]
        finally:
            con.close()
