import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { InfoTip } from "../components/InfoTip";
import { api } from "../api/client";
import type { ExplanationResponse, PredictionContract } from "../types/api";
import { DataStatusBadge, SignalBadge } from "../components/SignalBadge";
import { BigMoveBadge, useBigMoves } from "../components/BigMove";
import { ProbabilityBar } from "../components/ProbabilityBar";
import { TrendOutlook } from "../components/TrendOutlook";
import { ExplanationChart } from "../components/ExplanationChart";
import { ErrorCard, LoadingCard } from "../components/StatusBanner";

const TIMEFRAMES = [
  { id: "5m", label: "5 min" },
  { id: "15m", label: "15 min" },
  { id: "1h", label: "1 hour" },
  { id: "1d", label: "1 day" },
];

export function StockDetailPage({
  symbol,
  onBack,
  onChangeSymbol,
}: {
  symbol: string;
  onBack: () => void;
  onChangeSymbol: (s: string) => void;
}) {
  const bigMove = useBigMoves();
  const [timeframe, setTimeframe] = useState("1d");
  const [targetClass, setTargetClass] = useState<string>("");
  const [jumpText, setJumpText] = useState(symbol);
  const [pred, setPred] = useState<PredictionContract | null>(null);
  const [expl, setExpl] = useState<ExplanationResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [logMsg, setLogMsg] = useState<string | null>(null);

  useEffect(() => {
    setJumpText(symbol);
  }, [symbol]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([
      api.prediction(symbol, { timeframe }),
      api.explanation(symbol, { timeframe, target_class: targetClass || undefined, top_k: 12 }),
    ])
      .then(([p, e]) => {
        if (cancelled) return;
        setPred(p.prediction);
        setExpl(e);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [symbol, timeframe, targetClass]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <button onClick={onBack} className="btn-secondary px-3 py-1.5">
            <ArrowLeft className="h-3.5 w-3.5" /> Scanner
          </button>
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-ink">{symbol}</h1>
            <p className="text-xs text-ink-muted">Calibrated forecast, provenance, and Explainable AI</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            value={jumpText}
            onChange={(e) => setJumpText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                const v = jumpText.trim().toUpperCase();
                if (v) onChangeSymbol(v);
              }
            }}
            placeholder="Jump to ticker..."
            className="control w-36 rounded-full px-3.5 py-2 font-mono text-xs"
          />
          <button
            disabled={timeframe !== "1d"}
            onClick={async () => {
              setLogMsg("Logging...");
              try {
                const res = await api.generatePredictions({ symbols: [symbol] });
                setLogMsg(
                  `Logged ${res.inserted_into_log} new record(s) for ${symbol} (checked ${res.count}).`
                );
              } catch (err) {
                setLogMsg(`Log failed: ${err instanceof Error ? err.message : String(err)}`);
              }
            }}
            className="btn-primary"
          >
            Log Prediction
          </button>
        </div>
      </div>

      {logMsg && (
        <div className="rounded-2xl bg-accent-soft px-4 py-2.5 text-xs font-medium text-accent">
          {logMsg}
        </div>
      )}

      {/* Timeframe selector */}
      <div className="inline-flex flex-wrap items-center gap-1 rounded-full bg-surface-raised p-1">
        <span className="px-3 text-xs font-medium text-ink-muted">Timeframe:</span>
        {TIMEFRAMES.map((tf) => (
          <button
            key={tf.id}
            onClick={() => setTimeframe(tf.id)}
            className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              timeframe === tf.id ? "bg-surface text-ink shadow-xs" : "text-ink-muted hover:text-ink"
            }`}
          >
            {tf.label}
          </button>
        ))}
      </div>

      {loading && <LoadingCard label={`Loading ${symbol} forecast and feature attributions...`} />}
      {!loading && error && <ErrorCard title={`Could not load ${symbol}`} message={error} />}

      {!loading && !error && pred && <TrendOutlook pred={pred} />}

      {!loading && !error && pred && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Output contract */}
          <div className="card space-y-5 p-6 lg:col-span-4">
            <div className="flex items-center justify-between gap-2">
              <SignalBadge signal={pred.signal} reason={pred.signal_reason} />
              <DataStatusBadge status={pred.data_status} title={pred.data_status_reason} />
            </div>

            <div>
              <div className="flex items-center text-xs font-medium text-ink-muted">
                <span>Opportunity Score (0–100)</span>
                <InfoTip
                  label="Opportunity Score"
                  text="A prioritisation score combining model confidence, probability margin, direction, and data quality. It is NOT a probability of making money."
                  align="left"
                />
              </div>
              <div className="mt-1 font-display text-4xl font-extrabold text-ink tabular">
                {pred.opportunity_score.toFixed(1)}
              </div>
              {pred.opportunity_breakdown && (
                <div className="mt-3 grid grid-cols-2 gap-2 font-mono text-[11px] text-ink-secondary tabular">
                  <span className="rounded-xl bg-surface-raised/70 px-2.5 py-1.5">
                    Conf: {pred.opportunity_breakdown.confidence}
                  </span>
                  <span className="rounded-xl bg-surface-raised/70 px-2.5 py-1.5">
                    Margin: {pred.opportunity_breakdown.margin}
                  </span>
                  <span className="rounded-xl bg-surface-raised/70 px-2.5 py-1.5">
                    Dir: {pred.opportunity_breakdown.directional}
                  </span>
                  <span className="rounded-xl bg-surface-raised/70 px-2.5 py-1.5">
                    Data: {pred.opportunity_breakdown.data_quality}
                  </span>
                </div>
              )}
            </div>

            <div className="border-t border-hairline pt-4">
              <div className="mb-2 text-xs font-medium text-ink-muted">Calibrated Class Probabilities</div>
              <ProbabilityBar probs={pred.direction_probabilities} />
              <BigMoveBadge report={bigMove(pred.instrument_id)} explain />
            </div>

            <dl className="divide-y divide-hairline border-t border-hairline text-xs">
              <div className="flex justify-between gap-2 py-2.5">
                <dt className="text-ink-muted">Gate reason</dt>
                <dd className="text-right font-mono text-ink">{pred.signal_reason}</dd>
              </div>
              <div className="flex justify-between gap-2 py-2.5">
                <dt className="text-ink-muted">Expected return*</dt>
                <dd className="text-right font-mono text-ink tabular">
                  {pred.expected_return !== null ? `${(pred.expected_return * 100).toFixed(2)}%` : "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-2 py-2.5">
                <dt className="inline-flex items-center text-ink-muted">
                  Uncertainty
                  <InfoTip
                    label="Uncertainty (Entropy H)"
                    text="H ranges from 0 (very sure) to 1 (completely unsure). Higher H means probabilities are spread evenly across Up, Sideways, and Down."
                    align="left"
                  />
                </dt>
                <dd className="text-right capitalize text-ink">
                  {pred.uncertainty.level} (H={pred.uncertainty.entropy_normalized.toFixed(2)})
                </dd>
              </div>
              <div className="flex justify-between gap-2 py-2.5">
                <dt className="text-ink-muted">As-of date</dt>
                <dd className="text-right font-mono text-ink">{pred.as_of_date}</dd>
              </div>
              <div className="flex justify-between gap-2 py-2.5">
                <dt className="text-ink-muted">Target day</dt>
                <dd className="text-right font-mono text-ink">{pred.target_date}</dd>
              </div>
              <div className="flex justify-between gap-2 py-2.5">
                <dt className="text-ink-muted">Expiry (IST)</dt>
                <dd className="text-right font-mono text-[11px] text-ink-secondary">
                  {new Date(pred.expiry).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                </dd>
              </div>
              <div className="flex justify-between gap-2 py-2.5">
                <dt className="text-ink-muted">Model version</dt>
                <dd className="text-right font-mono text-[11px] text-ink-secondary">{pred.model_version}</dd>
              </div>
              <div className="flex justify-between gap-2 py-2.5">
                <dt className="text-ink-muted">Features / Label</dt>
                <dd className="text-right font-mono text-ink-secondary">
                  {pred.feature_version} / {pred.label_version}
                </dd>
              </div>
            </dl>

            <div>
              <div className="mb-1.5 text-xs text-ink-muted">Model test result</div>
              <div className="rounded-xl bg-warn-soft px-3 py-2 font-mono text-[11px] text-warn">
                {pred.model_verdict}
              </div>
            </div>

            {Object.keys(pred.key_features).length > 0 && (
              <div className="border-t border-hairline pt-4">
                <div className="mb-2 text-xs font-medium text-ink-muted">Key Input Snapshot</div>
                <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px]">
                  {Object.entries(pred.key_features).map(([k, v]) => (
                    <div
                      key={k}
                      className="flex justify-between gap-1 rounded-lg bg-surface-raised/70 px-2.5 py-1.5"
                    >
                      <span className="truncate text-ink-muted">{k}</span>
                      <span className="shrink-0 text-ink">{Number.isFinite(v) ? v.toFixed(4) : "n/a"}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right: Explainable AI */}
          <div className="card space-y-5 p-6 lg:col-span-8">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-ink">
                  Explainable AI — Feature Influence
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Explains how inputs shifted <strong className="font-semibold text-ink-secondary">this model&apos;s</strong> score, not why the market moved.
                </p>
              </div>
              <select
                value={targetClass}
                onChange={(e) => setTargetClass(e.target.value)}
                className="control self-start rounded-full px-3.5 py-1.5 text-xs sm:self-auto"
              >
                <option value="">Predicted class</option>
                <option value="up">Explain: up</option>
                <option value="sideways">Explain: sideways</option>
                <option value="down">Explain: down</option>
              </select>
            </div>

            {expl && (
              <>
                <div className="rounded-2xl bg-surface-raised/65 p-4 text-xs leading-relaxed text-ink-secondary">
                  <div className="mb-2 flex flex-wrap gap-1.5 font-mono text-[10px] text-ink-muted">
                    <span className="rounded-full bg-surface px-2.5 py-0.5">class: {expl.explained_class}</span>
                    <span className="rounded-full bg-surface px-2.5 py-0.5">method: {expl.method}</span>
                    <span className="rounded-full bg-up-soft px-2.5 py-0.5 text-up">supporting: {expl.supporting_count}</span>
                    <span className="rounded-full bg-down-soft px-2.5 py-0.5 text-down">opposing: {expl.opposing_count}</span>
                  </div>
                  {expl.summary}
                </div>
                <ExplanationChart items={expl.contributions} unit={expl.unit} />
                <p className="text-[11px] italic text-ink-muted">{expl.caveat}</p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
