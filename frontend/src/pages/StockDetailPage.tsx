import { useEffect, useState } from "react";
import { ArrowLeft, Save, Search } from "lucide-react";
import { api } from "../api/client";
import type { ExplanationResponse, PredictionContract } from "../types/api";
import { DataStatusBadge, SignalBadge } from "../components/SignalBadge";
import { BigMoveBadge, useBigMoves } from "../components/BigMove";
import { ProbabilityBar } from "../components/ProbabilityBar";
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
      {/* Focused Stock Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <button onClick={onBack} className="btn-secondary px-2.5 py-2" aria-label="Back to scanner">
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-mono text-xl font-semibold tracking-tight text-ink sm:text-2xl">
                {symbol}
              </h2>
              {pred && <SignalBadge signal={pred.signal} reason={pred.signal_reason} />}
              {pred && <DataStatusBadge status={pred.data_status} title={pred.data_status_reason} />}
            </div>
            <p className="mt-0.5 text-xs text-ink-muted">
              Calibrated forecast, provenance, and feature influence
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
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
              className="control w-40 py-2 pr-3 pl-8 font-mono text-xs"
            />
          </div>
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
            <Save className="h-3.5 w-3.5" />
            Log prediction
          </button>
        </div>
      </div>

      {logMsg && (
        <div className="rounded-xl border border-accent/20 bg-accent-soft/60 px-4 py-2.5 text-xs text-ink">
          {logMsg}
        </div>
      )}

      {/* Timeframe Segmented Control */}
      <div className="inline-flex rounded-xl border border-hairline bg-surface p-1">
        {TIMEFRAMES.map((tf) => (
          <button
            key={tf.id}
            onClick={() => setTimeframe(tf.id)}
            className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-medium transition ${
              timeframe === tf.id
                ? "bg-accent-soft text-accent shadow-[inset_0_0_0_1px_rgba(96,165,250,0.22)]"
                : "text-ink-secondary hover:text-ink"
            }`}
          >
            {tf.label}
          </button>
        ))}
      </div>

      {loading && <LoadingCard label={`Loading ${symbol} forecast and feature drivers...`} />}
      {!loading && error && <ErrorCard title={`Could not load ${symbol}`} message={error} />}

      {!loading && !error && pred && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left: Forecast Summary */}
          <div className="card space-y-5 p-5 lg:col-span-4">
            <div>
              <div className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                Opportunity Score
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-mono text-4xl font-semibold tracking-tight text-ink tabular">
                  {pred.opportunity_score.toFixed(1)}
                </span>
                <span className="text-xs text-ink-muted">/ 100</span>
              </div>
              {pred.opportunity_breakdown && (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {[
                    ["Confidence", pred.opportunity_breakdown.confidence],
                    ["Margin", pred.opportunity_breakdown.margin],
                    ["Directional", pred.opportunity_breakdown.directional],
                    ["Data quality", pred.opportunity_breakdown.data_quality],
                  ].map(([k, v]) => (
                    <div key={String(k)} className="rounded-lg bg-canvas/55 px-2.5 py-1.5">
                      <div className="text-[10px] text-ink-muted">{k}</div>
                      <div className="font-mono text-xs font-medium text-ink tabular">{v}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t border-hairline pt-4">
              <div className="mb-2 text-xs font-medium text-ink-secondary">
                Class probabilities
              </div>
              <ProbabilityBar probs={pred.direction_probabilities} />
              <BigMoveBadge report={bigMove(pred.instrument_id)} explain />
            </div>

            <dl className="divide-y divide-hairline border-t border-hairline text-xs">
              {[
                ["Gate reason", pred.signal_reason, false],
                [
                  "Expected return*",
                  pred.expected_return !== null ? `${(pred.expected_return * 100).toFixed(2)}%` : "—",
                  true,
                ],
                [
                  "Uncertainty",
                  `${pred.uncertainty.level} (H=${pred.uncertainty.entropy_normalized.toFixed(2)})`,
                  true,
                ],
                ["As-of date", pred.as_of_date, true],
                ["Target date", pred.target_date, true],
                [
                  "Expiry (IST)",
                  new Date(pred.expiry).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }),
                  true,
                ],
                ["Model version", pred.model_version, true],
                ["Features / Label", `${pred.feature_version} / ${pred.label_version}`, true],
              ].map(([label, value, mono]) => (
                <div key={String(label)} className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-ink-muted">{label}</dt>
                  <dd className={`text-right text-ink ${mono ? "font-mono text-[11px] tabular" : ""}`}>
                    {value}
                  </dd>
                </div>
              ))}
            </dl>

            <div className="rounded-xl bg-warn-soft/75 px-3 py-2 text-[11px] text-warn">
              <span className="font-medium">Test verdict:</span> {pred.model_verdict}
            </div>

            {Object.keys(pred.key_features).length > 0 && (
              <div className="border-t border-hairline pt-4">
                <div className="mb-2 text-xs font-medium text-ink-secondary">Key input snapshot</div>
                <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px]">
                  {Object.entries(pred.key_features).map(([k, v]) => (
                    <div
                      key={k}
                      className="flex items-center justify-between gap-1 rounded-lg bg-canvas/55 px-2.5 py-1.5"
                    >
                      <span className="truncate text-ink-muted">{k}</span>
                      <span className="shrink-0 text-ink tabular">
                        {Number.isFinite(v) ? v.toFixed(3) : "n/a"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right: Explainable AI */}
          <div className="card space-y-5 p-5 lg:col-span-8">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-semibold text-ink">Feature influence</h3>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Shows how inputs shifted <strong className="font-medium text-ink-secondary">this model&apos;s</strong> score — not market causation.
                </p>
              </div>
              <select
                value={targetClass}
                onChange={(e) => setTargetClass(e.target.value)}
                aria-label="Target class to explain"
                className="control px-3 py-1.5 text-xs self-start sm:self-auto"
              >
                <option value="">Predicted class</option>
                <option value="up">Explain: Up</option>
                <option value="sideways">Explain: Sideways</option>
                <option value="down">Explain: Down</option>
              </select>
            </div>

            {expl && (
              <>
                <div className="rounded-xl bg-canvas/55 p-4 text-xs leading-relaxed text-ink-secondary">
                  <div className="mb-2 flex flex-wrap gap-1.5 font-mono text-[10px] text-ink-muted">
                    <span className="rounded-md bg-white/[0.05] px-2 py-0.5">class: {expl.explained_class}</span>
                    <span className="rounded-md bg-white/[0.05] px-2 py-0.5">method: {expl.method}</span>
                    <span className="rounded-md bg-up-soft px-2 py-0.5 text-up">
                      +{expl.supporting_count} supporting
                    </span>
                    <span className="rounded-md bg-down-soft px-2 py-0.5 text-down">
                      −{expl.opposing_count} opposing
                    </span>
                  </div>
                  <p className="text-ink/90">{expl.summary}</p>
                </div>

                <ExplanationChart items={expl.contributions} unit={expl.unit} />

                <p className="border-t border-hairline pt-3 text-[11px] text-ink-muted">
                  {expl.caveat}
                </p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
