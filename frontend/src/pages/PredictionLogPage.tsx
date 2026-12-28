import { useEffect, useState } from "react";
import { CheckCircle2, RefreshCw, Search } from "lucide-react";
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
      {/* Filters & Actions */}
      <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-full sm:w-52">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
            <input
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void load()}
              placeholder="Filter symbol (Enter)"
              className="control w-full py-2 pr-3 pl-9 text-xs"
            />
          </div>
          <select
            value={signal}
            onChange={(e) => setSignal(e.target.value)}
            aria-label="Filter by signal"
            className="control px-3 py-2 text-xs"
          >
            <option value="">All signals</option>
            <option value="Bullish">Bullish</option>
            <option value="Bearish">Bearish</option>
            <option value="Neutral">Neutral</option>
            <option value="No-signal">No-signal</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => void load()} className="btn-secondary">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
          <button onClick={() => void handleResolve()} className="btn-primary">
            <CheckCircle2 className="h-3.5 w-3.5" /> Resolve pending
          </button>
        </div>
      </div>

      {msg && (
        <div className="rounded-xl border border-up/20 bg-up-soft px-4 py-2.5 text-xs text-up">
          {msg}
        </div>
      )}

      {loading && <LoadingCard label="Loading immutable prediction log..." />}
      {!loading && error && <ErrorCard title="Prediction log unavailable" message={error} />}
      {!loading && !error && items.length === 0 && (
        <EmptyCard
          title="No logged predictions yet"
          message="Open the Scanner view and click 'Log Snapshot' to record your first immutable daily predictions."
        />
      )}

      {!loading && !error && items.length > 0 && (
        <>
          {/* Desktop Table */}
          <div className="card hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-hairline bg-white/[0.015]">
                  <tr>
                    <th className="th-cell">Symbol</th>
                    <th className="th-cell">Period</th>
                    <th className="th-cell">Signal</th>
                    <th className="th-cell">Predicted</th>
                    <th className="th-cell">Actual</th>
                    <th className="th-cell text-right">Realized</th>
                    <th className="th-cell">Outcome</th>
                    <th className="th-cell">Model</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {items.map(({ prediction: p, outcome: o }) => (
                    <tr key={p.prediction_id} className="transition hover:bg-white/[0.025]">
                      <td className="px-4 py-3">
                        <button
                          onClick={() => onSelectStock(p.instrument_id)}
                          className="cursor-pointer font-semibold text-ink transition hover:text-accent"
                        >
                          {p.instrument_id}
                        </button>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-ink-secondary tabular whitespace-nowrap">
                        {p.as_of_date} &rarr; {p.target_date}
                      </td>
                      <td className="px-4 py-3">
                        <SignalBadge signal={p.signal} reason={p.signal_reason} />
                      </td>
                      <td className="px-4 py-3 capitalize text-ink-secondary">
                        {p.predicted_class}
                      </td>
                      <td className="px-4 py-3 capitalize text-ink-secondary">
                        {o ? o.actual_class : <span className="text-ink-muted">Pending</span>}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular">
                        {o ? (
                          <span className={o.realized_return >= 0 ? "text-up" : "text-down"}>
                            {o.realized_return >= 0 ? "+" : ""}
                            {(o.realized_return * 100).toFixed(2)}%
                          </span>
                        ) : (
                          <span className="text-ink-muted">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {!o ? (
                          <span className="rounded-md bg-white/[0.05] px-2 py-0.5 text-[10px] font-medium text-ink-muted">
                            Pending
                          </span>
                        ) : o.is_signal_hit === null ? (
                          <span className="rounded-md bg-white/[0.05] px-2 py-0.5 text-[10px] font-medium text-ink-secondary">
                            Abstained
                          </span>
                        ) : o.is_signal_hit ? (
                          <span className="rounded-md bg-up-soft px-2 py-0.5 text-[10px] font-semibold text-up">
                            HIT
                          </span>
                        ) : (
                          <span className="rounded-md bg-down-soft px-2 py-0.5 text-[10px] font-semibold text-down">
                            MISS
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-[10px] text-ink-muted">
                        {p.model_version}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="grid grid-cols-1 gap-2.5 md:hidden">
            {items.map(({ prediction: p, outcome: o }) => (
              <div key={p.prediction_id} className="card space-y-2.5 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <button
                      onClick={() => onSelectStock(p.instrument_id)}
                      className="cursor-pointer text-sm font-semibold text-ink hover:text-accent"
                    >
                      {p.instrument_id}
                    </button>
                    <div className="mt-0.5 font-mono text-[11px] text-ink-muted">
                      {p.as_of_date} &rarr; {p.target_date}
                    </div>
                  </div>
                  <SignalBadge signal={p.signal} reason={p.signal_reason} />
                </div>
                <div className="flex items-center justify-between border-t border-hairline pt-2.5 text-xs">
                  <span className="text-ink-secondary capitalize">
                    Pred: <span className="text-ink">{p.predicted_class}</span>
                    {o && (
                      <>
                        {" "}
                        • Actual: <span className="text-ink">{o.actual_class}</span>
                      </>
                    )}
                  </span>
                  <span className="font-mono">
                    {!o ? (
                      <span className="text-ink-muted">Pending</span>
                    ) : o.is_signal_hit === null ? (
                      <span className="text-ink-secondary">Abstained</span>
                    ) : o.is_signal_hit ? (
                      <span className="font-semibold text-up">HIT</span>
                    ) : (
                      <span className="font-semibold text-down">MISS</span>
                    )}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
