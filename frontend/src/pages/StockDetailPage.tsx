import { useEffect, useState } from "react";
import { ArrowLeft, ChevronDown, Save, Search } from "lucide-react";
import { api } from "../api/client";
import type { ExplanationResponse, PredictionContract } from "../types/api";
import { DataStatusBadge, SignalBadge } from "../components/SignalBadge";
import { BigMoveBadge, useBigMoves } from "../components/BigMove";
import { ProbabilityBar } from "../components/ProbabilityBar";
import { ExplanationChart } from "../components/ExplanationChart";
import { ErrorCard, LoadingCard } from "../components/StatusBanner";

const TIMEFRAMES = [
  { id: "5m", label: "5m" },
  { id: "15m", label: "15m" },
  { id: "1h", label: "1h" },
  { id: "1d", label: "1d" },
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
  const [showDetails, setShowDetails] = useState(false);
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
      api.explanation(symbol, { timeframe, target_class: targetClass || undefined, top_k: 10 }),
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
    <div className="space-y-6">
      {/* Crisp Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="btn-secondary h-9 w-9 p-0"
            aria-label="Back"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
                {symbol.replace(".NS", "")}
              </h1>
              {pred && <SignalBadge signal={pred.signal} reason={pred.signal_reason} />}
              {pred && <DataStatusBadge status={pred.data_status} title={pred.data_status_reason} />}
            </div>
            <p className="mt-0.5 text-xs text-ink-muted">{symbol} · Calibrated outlook</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
            <input
              value={jumpText}
              onChange={(e) => setJumpText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  const v = jumpText.trim().toUpperCase();
                  if (v) onChangeSymbol(v);
                }
              }}
              placeholder="Jump ticker…"
              className="control w-36 rounded-full py-2 pr-3 pl-8 font-mono text-xs"
            />
          </div>
          <button
            disabled={timeframe !== "1d"}
            onClick={async () => {
              setLogMsg("Logging…");
              try {
                const res = await api.generatePredictions({ symbols: [symbol] });
                setLogMsg(`Logged ${res.inserted_into_log} new forecast(s) for ${symbol}.`);
              } catch (err) {
                setLogMsg(`Log failed: ${err instanceof Error ? err.message : String(err)}`);
              }
            }}
            className="btn-primary"
          >
            <Save className="h-3.5 w-3.5" />
            Log
          </button>
        </div>
      </div>

      {logMsg && (
        <div className="rounded-2xl bg-accent-soft px-4 py-2.5 text-xs font-medium text-accent">
          {logMsg}
        </div>
      )}

      {/* Timeframe Switcher */}
      <div className="inline-flex rounded-full bg-surface-raised p-1">
        {TIMEFRAMES.map((tf) => (
          <button
            key={tf.id}
            onClick={() => setTimeframe(tf.id)}
            className={`cursor-pointer rounded-full px-4 py-1.5 text-xs font-semibold transition ${
              timeframe === tf.id ? "bg-surface text-ink shadow-xs" : "text-ink-muted hover:text-ink"
            }`}
          >
            {tf.label}
          </button>
        ))}
      </div>

      {loading && <LoadingCard label={`Loading ${symbol}…`} />}
      {!loading && error && <ErrorCard title={`Could not load ${symbol}`} message={error} />}

      {!loading && !error && pred && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Clean Forecast Card */}
          <div className="card space-y-6 p-6 lg:col-span-4">
            <div>
              <div className="text-xs font-medium text-ink-muted">Opportunity Score</div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-display text-5xl font-extrabold tracking-tight text-ink tabular">
                  {pred.opportunity_score.toFixed(0)}
                </span>
                <span className="text-sm font-medium text-ink-muted">/ 100</span>
              </div>
              <BigMoveBadge report={bigMove(pred.instrument_id)} explain />
            </div>

            <div className="border-t border-hairline pt-5">
              <div className="mb-3 text-xs font-semibold text-ink-secondary">
                Probability split
              </div>
              <ProbabilityBar probs={pred.direction_probabilities} />
            </div>

            <dl className="divide-y divide-hairline border-t border-hairline text-xs">
              <div className="flex justify-between py-2.5">
                <dt className="text-ink-muted">Expected move*</dt>
                <dd
                  className={`font-mono font-semibold tabular ${
                    pred.expected_return === null
                      ? "text-ink-muted"
                      : pred.expected_return >= 0
                        ? "text-up"
                        : "text-down"
                  }`}
                >
                  {pred.expected_return !== null
                    ? `${pred.expected_return >= 0 ? "+" : ""}${(pred.expected_return * 100).toFixed(2)}%`
                    : "—"}
                </dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-ink-muted">Confidence</dt>
                <dd className="font-medium capitalize text-ink">{pred.uncertainty.level}</dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-ink-muted">Target date</dt>
                <dd className="font-mono text-ink tabular">{pred.target_date}</dd>
              </div>
            </dl>

            {/* Technical metadata tucked behind clean toggle */}
            <div className="border-t border-hairline pt-4">
              <button
                type="button"
                onClick={() => setShowDetails((v) => !v)}
                className="flex w-full cursor-pointer items-center justify-between text-xs font-medium text-ink-secondary hover:text-ink"
              >
                <span>Model &amp; provenance</span>
                <ChevronDown
                  className={`h-4 w-4 transition ${showDetails ? "rotate-180" : ""}`}
                />
              </button>

              {showDetails && (
                <div className="mt-3 space-y-2 text-[11px] text-ink-muted">
                  <div className="flex justify-between gap-2">
                    <span>Reason</span>
                    <span className="text-right text-ink-secondary">{pred.signal_reason}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span>As-of</span>
                    <span className="font-mono text-ink-secondary">{pred.as_of_date}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span>Model</span>
                    <span className="truncate font-mono text-ink-secondary">{pred.model_version}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span>Entropy / Margin</span>
                    <span className="font-mono text-ink-secondary">
                      {pred.uncertainty.entropy_normalized.toFixed(2)} / {pred.uncertainty.margin.toFixed(2)}
                    </span>
                  </div>
                  <div className="rounded-xl bg-warn-soft px-3 py-2 text-warn">
                    {pred.model_verdict}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right: Clean Feature Drivers */}
          <div className="card space-y-5 p-6 lg:col-span-8">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-ink">What drove this call</h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Model feature influence — not market causation.
                </p>
              </div>
              <select
                value={targetClass}
                onChange={(e) => setTargetClass(e.target.value)}
                aria-label="Target class"
                className="control self-start rounded-full px-3.5 py-1.5 text-xs sm:self-auto"
              >
                <option value="">Predicted class</option>
                <option value="up">Explain: Up</option>
                <option value="sideways">Explain: Flat</option>
                <option value="down">Explain: Down</option>
              </select>
            </div>

            {expl && (
              <>
                <p className="rounded-2xl bg-surface-raised/65 px-4 py-3.5 text-xs leading-relaxed text-ink-secondary">
                  {expl.summary}
                </p>
                <ExplanationChart items={expl.contributions} unit={expl.unit} />
                <p className="text-[11px] text-ink-muted">{expl.caveat}</p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
