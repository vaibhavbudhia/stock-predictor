import { useEffect, useState } from "react";
import { CheckCircle2, RefreshCw } from "lucide-react";
import { api } from "../api/client";
import type { PredictionLogEntry } from "../types/api";
import { SignalBadge } from "../components/SignalBadge";
import { EmptyCard, ErrorCard, LoadingCard } from "../components/StatusBanner";

export function PredictionLogPage({ onSelectStock }: { onSelectStock: (s: string) => void }) {
  const [symbol, setSymbol] = useState("");
  const [signal, setSignal] = useState("");
  const [items, setItems] = useState<PredictionLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.predictionHistory({
        symbol: symbol.trim().toUpperCase() || undefined,
        signal: signal || undefined,
        limit: 200,
      });
      setItems(res.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [signal]);

  const handleResolve = async () => {
    setMsg("Resolving pending predictions...");
    try {
      const res = await api.resolvePredictions();
      setMsg(`Checked ${res.checked} • resolved ${res.resolved} • pending ${res.skipped_pending}.`);
      await load();
    } catch (e) {
      setMsg(`Resolve failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Immutable Prediction Log</h2>
          <p className="text-xs text-slate-400">
            Append-only history enforced by PostgreSQL triggers. Outcomes are stored separately.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => void handleResolve()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
          >
            <CheckCircle2 className="h-3.5 w-3.5" /> Resolve Pending
          </button>
          <button
            onClick={() => void load()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      </div>

      {msg && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/30 px-3.5 py-2 text-xs text-emerald-200">
          {msg}
        </div>
      )}

      <div className="flex flex-wrap gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-3">
        <input
          value={symbol}
          onChange={(e) => setSymbol(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void load()}
          placeholder="Filter symbol (Enter)"
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100"
        />
        <select
          value={signal}
          onChange={(e) => setSignal(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100"
        >
          <option value="">All signals</option>
          <option value="Bullish">Bullish</option>
          <option value="Bearish">Bearish</option>
          <option value="Neutral">Neutral</option>
          <option value="No-signal">No-signal</option>
        </select>
      </div>

      {loading && <LoadingCard label="Loading immutable prediction log..." />}
      {!loading && error && <ErrorCard title="Prediction log unavailable" message={error} />}
      {!loading && !error && items.length === 0 && (
        <EmptyCard
          title="No logged predictions yet"
          message="Open the Scanner tab and click 'Generate & Log Snapshot' to record your first immutable predictions."
        />
      )}

      {!loading && !error && items.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-900 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-3 py-3">Symbol</th>
                <th className="px-3 py-3">As-of &rarr; Target</th>
                <th className="px-3 py-3">Signal</th>
                <th className="px-3 py-3">Pred Class</th>
                <th className="px-3 py-3">Actual</th>
                <th className="px-3 py-3 text-right">Realized</th>
                <th className="px-3 py-3">Outcome</th>
                <th className="px-3 py-3">Model</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {items.map(({ prediction: p, outcome: o }) => (
                <tr key={p.prediction_id} className="hover:bg-slate-800/40">
                  <td className="px-3 py-2.5">
                    <button
                      onClick={() => onSelectStock(p.instrument_id)}
                      className="cursor-pointer font-semibold text-sky-300 hover:underline"
                    >
                      {p.instrument_id}
                    </button>
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[11px] text-slate-300">
                    {p.as_of_date} &rarr; {p.target_date}
                  </td>
                  <td className="px-3 py-2.5">
                    <SignalBadge signal={p.signal} reason={p.signal_reason} />
                  </td>
                  <td className="px-3 py-2.5 font-mono capitalize text-slate-300">{p.predicted_class}</td>
                  <td className="px-3 py-2.5 font-mono capitalize text-slate-300">
                    {o ? o.actual_class : <span className="text-slate-500">pending</span>}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono">
                    {o ? (
                      <span className={o.realized_return >= 0 ? "text-emerald-300" : "text-rose-300"}>
                        {o.realized_return >= 0 ? "+" : ""}
                        {(o.realized_return * 100).toFixed(2)}%
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[11px]">
                    {!o ? (
                      <span className="text-slate-500">pending</span>
                    ) : o.is_signal_hit === null ? (
                      <span className="text-slate-400">abstained</span>
                    ) : o.is_signal_hit ? (
                      <span className="text-emerald-300">HIT</span>
                    ) : (
                      <span className="text-rose-300">MISS</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[10px] text-slate-400">
                    {p.model_version}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
