import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { api } from "../api/client";
import type { ExplanationResponse, PredictionContract } from "../types/api";
import { DataStatusBadge, SignalBadge } from "../components/SignalBadge";
import { ProbabilityBar } from "../components/ProbabilityBar";
import { ExplanationChart } from "../components/ExplanationChart";
import { ErrorCard, LoadingCard } from "../components/StatusBanner";

const TIMEFRAMES = [
  { id: "5m", label: "5 min", enabled: true },
  { id: "15m", label: "15 min", enabled: true },
  { id: "1h", label: "1 hour", enabled: true },
  { id: "1d", label: "1 day", enabled: true },
];

type IntradayCell = {
  signal: string;
  confidence: number;
  candle: string;
  probs?: number[];
  report?: { accuracy: number; baseline: number };
};
const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

function IntradayPanel({ symbol, timeframe }: { symbol: string; timeframe: string }) {
  const [cell, setCell] = useState<IntradayCell | null>(null);
  const [message, setMessage] = useState("Loading…");

  useEffect(() => {
    let cancelled = false;
    setCell(null);
    setMessage("Loading…");
    const load = () =>
      fetch(`${API_BASE}/api/v1/multi/stock/${encodeURIComponent(symbol)}`)
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d) => {
          if (cancelled) return;
          const next: IntradayCell | undefined = d.timeframes[timeframe];
          setCell(next ?? null);
          setMessage(
            next ? "" : d.refreshing ? "Signals are being calculated. This can take a few minutes." : "No data for this stock."
          );
        })
        .catch(() => !cancelled && setMessage("Could not reach the signals API (run marketpulse.multi.app)."));
    load();
    const id = window.setInterval(load, 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [symbol, timeframe]);

  if (!cell) return <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 text-xs">{message}</div>;

  return (
    <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-5 text-xs">
      <div className="text-lg font-bold text-white">{cell.signal}</div>
      {cell.signal === "Stale" && (
        <p className="text-amber-300">The last candle is old (market closed or feed delayed), so this is not a current signal.</p>
      )}
      {cell.probs && (
        <ProbabilityBar probs={{ down: cell.probs[0], sideways: cell.probs[1], up: cell.probs[2] }} />
      )}
      <p className="text-slate-400">Based on the {timeframe} candle starting {cell.candle} IST.</p>
      {cell.report && (
        <p className="text-slate-400">
          Test accuracy {(cell.report.accuracy * 100).toFixed(1)}%, simple guess {(cell.report.baseline * 100).toFixed(1)}%.
        </p>
      )}
    </div>
  );
}

export function StockDetailPage({
  symbol,
  onBack,
  onChangeSymbol,
}: {
  symbol: string;
  onBack: () => void;
  onChangeSymbol: (s: string) => void;
}) {
  const [model, setModel] = useState("xgboost");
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
    if (timeframe !== "1d") return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([
      api.prediction(symbol, { model }),
      api.explanation(symbol, { model, target_class: targetClass || undefined, top_k: 12 }),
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
  }, [symbol, model, timeframe, targetClass]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Scanner
          </button>
          <div>
            <h2 className="text-xl font-bold text-white">{symbol}</h2>
            <p className="text-xs text-slate-400">Calibrated forecast, provenance, and Explainable AI</p>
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
            className="w-36 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100"
          />
          <select
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100"
          >
            <option value="xgboost">xgboost</option>
            <option value="random_forest">random_forest</option>
          </select>
          <button
            onClick={async () => {
              setLogMsg("Logging...");
              try {
                const res = await api.generatePredictions({ model, symbols: [symbol] });
                setLogMsg(
                  `Logged ${res.inserted_into_log} new record(s) for ${symbol} (checked ${res.count}).`
                );
              } catch (err) {
                setLogMsg(`Log failed: ${err instanceof Error ? err.message : String(err)}`);
              }
            }}
            className="cursor-pointer rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
          >
            Log Prediction
          </button>
        </div>
      </div>

      {logMsg && (
        <div className="rounded-lg border border-sky-500/30 bg-sky-950/30 px-3.5 py-2 text-xs text-sky-200">
          {logMsg}
        </div>
      )}

      {/* Multi-timeframe comparison bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/70 p-3">
        <span className="mr-2 text-xs font-medium text-slate-400">Timeframe:</span>
        {TIMEFRAMES.map((tf) => (
          <button
            key={tf.id}
            onClick={() => setTimeframe(tf.id)}
            className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              timeframe === tf.id
                ? "bg-sky-600 text-white"
                : "bg-slate-800 text-slate-200 hover:bg-slate-700"
            }`}
          >
            {tf.label}
          </button>
        ))}
      </div>

      {timeframe !== "1d" && <IntradayPanel symbol={symbol} timeframe={timeframe} />}

      {timeframe === "1d" && loading && <LoadingCard label={`Loading ${symbol} forecast and feature attributions...`} />}
      {timeframe === "1d" && !loading && error && <ErrorCard title={`Could not load ${symbol}`} message={error} />}

      {timeframe === "1d" && !loading && !error && pred && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* Left: Output contract */}
          <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-5 lg:col-span-1">
            <div className="flex items-center justify-between">
              <SignalBadge signal={pred.signal} reason={pred.signal_reason} />
              <DataStatusBadge status={pred.data_status} title={pred.data_status_reason} />
            </div>

            <div>
              <div className="text-[11px] text-slate-400">Opportunity Score (0–100)</div>
              <div className="mt-0.5 font-mono text-3xl font-bold text-white">
                {pred.opportunity_score.toFixed(1)}
              </div>
              {pred.opportunity_breakdown && (
                <div className="mt-1 grid grid-cols-2 gap-1 text-[10px] font-mono text-slate-400">
                  <span>Conf: {pred.opportunity_breakdown.confidence}</span>
                  <span>Margin: {pred.opportunity_breakdown.margin}</span>
                  <span>Dir: {pred.opportunity_breakdown.directional}</span>
                  <span>Data: {pred.opportunity_breakdown.data_quality}</span>
                </div>
              )}
            </div>

            <div>
              <div className="mb-1.5 text-[11px] text-slate-400">Calibrated Class Probabilities</div>
              <ProbabilityBar probs={pred.direction_probabilities} />
            </div>

            <dl className="grid grid-cols-2 gap-y-2 border-t border-slate-800 pt-3 text-xs">
              <dt className="text-slate-400">Gate reason</dt>
              <dd className="text-right font-mono text-slate-200">{pred.signal_reason}</dd>
              <dt className="text-slate-400">Expected return*</dt>
              <dd className="text-right font-mono text-slate-200">
                {pred.expected_return !== null ? `${(pred.expected_return * 100).toFixed(2)}%` : "—"}
              </dd>
              <dt className="text-slate-400">Uncertainty</dt>
              <dd className="text-right capitalize text-slate-200">
                {pred.uncertainty.level} (H={pred.uncertainty.entropy_normalized.toFixed(2)})
              </dd>
              <dt className="text-slate-400">As-of date</dt>
              <dd className="text-right font-mono text-slate-200">{pred.as_of_date}</dd>
              <dt className="text-slate-400">Target day</dt>
              <dd className="text-right font-mono text-slate-200">{pred.target_date}</dd>
              <dt className="text-slate-400">Expiry (IST)</dt>
              <dd className="text-right font-mono text-[10px] text-slate-300">
                {new Date(pred.expiry).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
              </dd>
              <dt className="text-slate-400">Model version</dt>
              <dd className="text-right font-mono text-[10px] text-slate-300">{pred.model_version}</dd>
              <dt className="text-slate-400">Features / Label</dt>
              <dd className="text-right font-mono text-slate-300">
                {pred.feature_version} / {pred.label_version}
              </dd>
              <dt className="text-slate-400">Month 2 verdict</dt>
              <dd className="col-span-2 mt-1 rounded bg-slate-800 px-2 py-1 text-[10px] font-mono text-amber-300">
                {pred.model_verdict}
              </dd>
            </dl>

            {Object.keys(pred.key_features).length > 0 && (
              <div className="border-t border-slate-800 pt-3">
                <div className="mb-1.5 text-[11px] font-medium text-slate-400">Key Input Snapshot</div>
                <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px]">
                  {Object.entries(pred.key_features).map(([k, v]) => (
                    <div key={k} className="flex justify-between rounded bg-slate-950/70 px-2 py-1">
                      <span className="text-slate-400">{k}</span>
                      <span className="text-slate-200">{Number.isFinite(v) ? v.toFixed(4) : "n/a"}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right: Explainable AI */}
          <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-5 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-white">Explainable AI — Feature Influence</h3>
                <p className="text-[11px] text-slate-400">
                  Explains how inputs shifted <strong>this model&apos;s</strong> score, not why the market moved.
                </p>
              </div>
              <select
                value={targetClass}
                onChange={(e) => setTargetClass(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-200"
              >
                <option value="">Predicted class</option>
                <option value="up">Explain: up</option>
                <option value="sideways">Explain: sideways</option>
                <option value="down">Explain: down</option>
              </select>
            </div>

            {expl && (
              <>
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs leading-relaxed text-slate-300">
                  <div className="mb-1 flex flex-wrap gap-2 text-[10px] font-mono text-slate-400">
                    <span className="rounded bg-slate-800 px-1.5 py-0.5">class: {expl.explained_class}</span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5">method: {expl.method}</span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5">supporting: {expl.supporting_count}</span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5">opposing: {expl.opposing_count}</span>
                  </div>
                  {expl.summary}
                </div>
                <ExplanationChart items={expl.contributions} unit={expl.unit} />
                <p className="text-[10px] italic text-slate-500">{expl.caveat}</p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
