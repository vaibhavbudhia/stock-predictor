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
    setMsg("Resolving pending…");
    try {
      const res = await api.resolvePredictions();
      setMsg(`Resolved ${res.resolved} of ${res.checked} · ${res.skipped_pending} still pending.`);
      await load();
    } catch (e) {
      setMsg(`Resolve failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Prediction Log
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Append-only history of daily calls vs actual results
          </p>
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

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative w-full sm:w-56">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
          <input
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void load()}
            placeholder="Filter symbol (Enter)"
            className="control w-full rounded-full py-2 pr-3 pl-9"
          />
        </div>
        <select
          value={signal}
          onChange={(e) => setSignal(e.target.value)}
          className="control rounded-full px-3.5 py-2"
        >
          <option value="">All signals</option>
          <option value="Bullish">Bullish</option>
          <option value="Bearish">Bearish</option>
          <option value="Neutral">Neutral</option>
          <option value="No-signal">No-signal</option>
        </select>
      </div>

      {msg && (
        <div className="rounded-2xl bg-up-soft px-4 py-2.5 text-xs font-semibold text-up">
          {msg}
        </div>
      )}

      {loading && <LoadingCard label="Loading history…" />}
      {!loading && error && <ErrorCard title="Log unavailable" message={error} />}
      {!loading && !error && items.length === 0 && (
        <EmptyCard
          title="No logged predictions yet"
          message="Open Scanner and click 'Log snapshot' to save your first daily predictions."
        />
      )}

      {!loading && !error && items.length > 0 && (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-hairline">
                <tr>
                  <th className="th-cell">Stock</th>
                  <th className="th-cell">Target</th>
                  <th className="th-cell">Signal</th>
                  <th className="th-cell">Call &rarr; Actual</th>
                  <th className="th-cell text-right">Return</th>
                  <th className="th-cell text-right">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {items.map(({ prediction: p, outcome: o }) => (
                  <tr
                    key={p.prediction_id}
                    onClick={() => onSelectStock(p.instrument_id)}
                    className="cursor-pointer transition hover:bg-surface-hover"
                  >
                    <td className="px-5 py-3.5 text-sm font-semibold text-ink">
                      {p.instrument_id.replace(".NS", "")}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-ink-muted tabular whitespace-nowrap">
                      {p.target_date}
                    </td>
                    <td className="px-5 py-3.5">
                      <SignalBadge signal={p.signal} reason={p.signal_reason} />
                    </td>
                    <td className="px-5 py-3.5 capitalize text-ink-secondary whitespace-nowrap">
                      {p.predicted_class} &rarr;{" "}
                      {o ? <span className="font-medium text-ink">{o.actual_class}</span> : "Pending"}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono font-semibold tabular">
                      {o ? (
                        <span className={o.realized_return >= 0 ? "text-up" : "text-down"}>
                          {o.realized_return >= 0 ? "+" : ""}
                          {(o.realized_return * 100).toFixed(2)}%
                        </span>
                      ) : (
                        <span className="text-ink-muted">—</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {!o ? (
                        <span className="text-ink-muted">Pending</span>
                      ) : o.is_signal_hit === null ? (
                        <span className="text-ink-muted">Abstained</span>
                      ) : o.is_signal_hit ? (
                        <span className="rounded-full bg-up-soft px-2.5 py-0.5 text-[11px] font-semibold text-up">
                          Hit
                        </span>
                      ) : (
                        <span className="rounded-full bg-down-soft px-2.5 py-0.5 text-[11px] font-semibold text-down">
                          Miss
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
