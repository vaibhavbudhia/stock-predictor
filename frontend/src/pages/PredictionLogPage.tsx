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
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Immutable Prediction Log
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Append-only history enforced by PostgreSQL triggers. Outcomes are stored separately.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => void handleResolve()} className="btn-primary">
            <CheckCircle2 className="h-3.5 w-3.5" /> Resolve Pending
          </button>
          <button onClick={() => void load()} className="btn-secondary">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      </div>

      {msg && (
        <div className="rounded-2xl bg-up-soft px-4 py-2.5 text-xs font-medium text-up">{msg}</div>
      )}

      <div className="card flex flex-wrap gap-3 p-4">
        <input
          value={symbol}
          onChange={(e) => setSymbol(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void load()}
          placeholder="Filter symbol (Enter)"
          className="control rounded-full px-4 py-2 text-xs"
        />
        <select
          value={signal}
          onChange={(e) => setSignal(e.target.value)}
          className="control rounded-full px-4 py-2 text-xs"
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
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-hairline">
                <tr>
                  <th className="th-cell">Symbol</th>
                  <th className="th-cell">As-of &rarr; Target</th>
                  <th className="th-cell">Signal</th>
                  <th className="th-cell">Pred Class</th>
                  <th className="th-cell">Actual</th>
                  <th className="th-cell text-right">Realized</th>
                  <th className="th-cell">Outcome</th>
                  <th className="th-cell">Model</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {items.map(({ prediction: p, outcome: o }) => (
                  <tr key={p.prediction_id} className="transition hover:bg-surface-hover">
                    <td className="px-5 py-3.5">
                      <button
                        onClick={() => onSelectStock(p.instrument_id)}
                        className="cursor-pointer font-semibold text-accent hover:underline"
                      >
                        {p.instrument_id}
                      </button>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-[11px] text-ink-secondary tabular whitespace-nowrap">
                      {p.as_of_date} &rarr; {p.target_date}
                    </td>
                    <td className="px-5 py-3.5">
                      <SignalBadge signal={p.signal} reason={p.signal_reason} />
                    </td>
                    <td className="px-5 py-3.5 font-mono capitalize text-ink-secondary">
                      {p.predicted_class}
                    </td>
                    <td className="px-5 py-3.5 font-mono capitalize text-ink-secondary">
                      {o ? o.actual_class : <span className="text-ink-muted">pending</span>}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono font-medium tabular">
                      {o ? (
                        <span className={o.realized_return >= 0 ? "text-up" : "text-down"}>
                          {o.realized_return >= 0 ? "+" : ""}
                          {(o.realized_return * 100).toFixed(2)}%
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-[11px]">
                      {!o ? (
                        <span className="text-ink-muted">pending</span>
                      ) : o.is_signal_hit === null ? (
                        <span className="text-ink-secondary">abstained</span>
                      ) : o.is_signal_hit ? (
                        <span className="font-semibold text-up">HIT</span>
                      ) : (
                        <span className="font-semibold text-down">MISS</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-[10px] text-ink-muted">
                      {p.model_version}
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
