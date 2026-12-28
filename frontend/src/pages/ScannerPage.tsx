import { useEffect, useMemo, useState } from "react";
import { RefreshCw, Save, Search, SlidersHorizontal, Star } from "lucide-react";
import { api } from "../api/client";
import type { PredictionContract, ScannerResponse } from "../types/api";
import { BigMoveBadge, useBigMoves } from "../components/BigMove";
import { ProbabilityBar } from "../components/ProbabilityBar";
import { DataStatusBadge, SignalBadge } from "../components/SignalBadge";
import { EmptyCard, ErrorCard, LoadingCard } from "../components/StatusBanner";

export function ScannerPage({
  watchlist,
  onToggleWatch,
  onSelectStock,
}: {
  watchlist: string[];
  onToggleWatch: (symbol: string) => void;
  onSelectStock: (symbol: string) => void;
}) {
  const bigMove = useBigMoves();
  const [timeframe, setTimeframe] = useState("1d");
  const [sortBy, setSortBy] = useState<"score_desc" | "symbol_asc" | "exp_ret_desc">("score_desc");
  const [threshold, setThreshold] = useState(0.45);
  const [minMargin, setMinMargin] = useState(0.05);
  const [allowDelayed, setAllowDelayed] = useState(false);
  const [signalFilter, setSignalFilter] = useState("ALL");
  const [onlyWatchlist, setOnlyWatchlist] = useState(false);
  const [search, setSearch] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [data, setData] = useState<ScannerResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [logMsg, setLogMsg] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.scanner({
        timeframe,
        abstain_threshold: threshold,
        min_margin: minMargin,
        allow_delayed: allowDelayed,
      });
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [timeframe, threshold, minMargin, allowDelayed]);

  const handleGenerateAndLog = async () => {
    setLogMsg("Logging snapshot...");
    try {
      const res = await api.generatePredictions({
        abstain_threshold: threshold,
        min_margin: minMargin,
        allow_delayed: allowDelayed,
      });
      setLogMsg(`Checked ${res.count} • inserted ${res.inserted_into_log} new record(s) into log.`);
    } catch (e) {
      setLogMsg(`Failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const rows: PredictionContract[] = useMemo(() => {
    if (!data) return [];
    const filtered = data.items.filter((item) => {
      if (signalFilter !== "ALL" && item.signal !== signalFilter) return false;
      if (onlyWatchlist && !watchlist.includes(item.instrument_id)) return false;
      if (search && !item.instrument_id.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
    return [...filtered].sort((a, b) => {
      if (sortBy === "symbol_asc") return a.instrument_id.localeCompare(b.instrument_id);
      if (sortBy === "exp_ret_desc") return (b.expected_return ?? -999) - (a.expected_return ?? -999);
      return b.opportunity_score - a.opportunity_score;
    });
  }, [data, signalFilter, onlyWatchlist, watchlist, search, sortBy]);

  return (
    <div className="space-y-5">
      {/* KPI strip */}
      {data && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Universe scored" value={String(data.count)} />
          <Stat label="Actionable signals" value={String(data.actionable_count)} accent="text-up" />
          <Stat label="Abstained" value={String(data.abstained_count)} accent="text-warn" />
          <Stat label="Model version" value={data.model_version} mono />
        </div>
      )}

      {/* Action & Filter Card */}
      <div className="card space-y-3.5 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Segmented timeframe switcher */}
          <div className="inline-flex rounded-xl bg-canvas/75 p-1">
            {[
              { id: "5m", label: "5m" },
              { id: "15m", label: "15m" },
              { id: "1h", label: "1h" },
              { id: "1d", label: "1d" },
            ].map((tf) => (
              <button
                key={tf.id}
                onClick={() => setTimeframe(tf.id)}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  timeframe === tf.id
                    ? "bg-surface-raised text-ink shadow-xs"
                    : "text-ink-muted hover:text-ink-secondary"
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => void load()} className="btn-secondary">
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
            <button
              onClick={() => void handleGenerateAndLog()}
              disabled={timeframe !== "1d"}
              title={timeframe !== "1d" ? "Only 1-day predictions can be logged" : undefined}
              className="btn-primary"
            >
              <Save className="h-3.5 w-3.5" /> Log Snapshot
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative flex-1 sm:min-w-[200px] sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search symbol..."
              className="control w-full py-2 pr-3 pl-9 text-xs"
            />
          </div>

          <select
            value={signalFilter}
            onChange={(e) => setSignalFilter(e.target.value)}
            aria-label="Filter by signal"
            className="control px-3 py-2 text-xs"
          >
            <option value="ALL">All signals</option>
            <option value="Bullish">Bullish</option>
            <option value="Bearish">Bearish</option>
            <option value="Neutral">Neutral</option>
            <option value="No-signal">No-signal</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "score_desc" | "symbol_asc" | "exp_ret_desc")}
            aria-label="Sort results"
            className="control px-3 py-2 text-xs"
          >
            <option value="score_desc">Sort: Score</option>
            <option value="symbol_asc">Sort: Symbol</option>
            <option value="exp_ret_desc">Sort: Exp. return</option>
          </select>

          <button
            type="button"
            onClick={() => setOnlyWatchlist((v) => !v)}
            aria-pressed={onlyWatchlist}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition ${
              onlyWatchlist
                ? "border-warn/40 bg-warn-soft text-warn"
                : "border-hairline-strong bg-canvas/50 text-ink-secondary hover:text-ink"
            }`}
          >
            <Star className={`h-3.5 w-3.5 ${onlyWatchlist ? "fill-warn" : ""}`} />
            Watchlist ({watchlist.length})
          </button>

          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            aria-expanded={showAdvanced}
            className={`btn-ghost sm:ml-auto ${showAdvanced ? "bg-white/[0.06] text-ink" : ""}`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Gates
          </button>
        </div>

        {/* Collapsible Advanced Threshold Controls */}
        {showAdvanced && (
          <div className="grid grid-cols-1 gap-4 border-t border-hairline pt-3.5 sm:grid-cols-3">
            <label className="text-xs text-ink-secondary">
              <div className="mb-1.5 flex items-center justify-between">
                <span>Min confidence</span>
                <span className="font-mono text-ink tabular">{threshold.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.33}
                max={0.65}
                step={0.01}
                value={threshold}
                onChange={(e) => setThreshold(Number(e.target.value))}
                className="w-full accent-accent"
              />
            </label>

            <label className="text-xs text-ink-secondary">
              <div className="mb-1.5 flex items-center justify-between">
                <span>Min margin</span>
                <span className="font-mono text-ink tabular">{minMargin.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0}
                max={0.25}
                step={0.01}
                value={minMargin}
                onChange={(e) => setMinMargin(Number(e.target.value))}
                className="w-full accent-accent"
              />
            </label>

            <label className="flex cursor-pointer items-center gap-2.5 self-end pb-1 text-xs text-ink-secondary">
              <input
                type="checkbox"
                checked={allowDelayed}
                onChange={(e) => setAllowDelayed(e.target.checked)}
                className="h-4 w-4 rounded accent-accent"
              />
              Allow delayed market data
            </label>
          </div>
        )}
      </div>

      {logMsg && (
        <div className="rounded-xl border border-accent/20 bg-accent-soft/60 px-4 py-2.5 text-xs text-ink">
          {logMsg}
        </div>
      )}

      {loading && <LoadingCard label="Running calibrated inference across universe..." />}
      {!loading && error && <ErrorCard title="Scanner unavailable" message={error} />}
      {!loading && !error && rows.length === 0 && (
        <EmptyCard
          title="No symbols match your filters"
          message="Try relaxing the signal filter, search query, or watchlist toggle."
        />
      )}

      {!loading && !error && rows.length > 0 && (
        <>
          {/* Desktop Table */}
          <div className="card hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-hairline bg-white/[0.015]">
                  <tr>
                    <th className="th-cell w-10"></th>
                    <th className="th-cell">Symbol</th>
                    <th className="th-cell text-right">Score</th>
                    <th className="th-cell">Signal</th>
                    <th className="th-cell">Probabilities</th>
                    <th className="th-cell text-right">Exp. Ret*</th>
                    <th className="th-cell">Uncertainty</th>
                    <th className="th-cell">Data</th>
                    <th className="th-cell">Target</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {rows.map((p) => {
                    const starred = watchlist.includes(p.instrument_id);
                    return (
                      <tr key={p.prediction_id} className="transition hover:bg-white/[0.025]">
                        <td className="px-4 py-3.5 pr-1">
                          <button
                            onClick={() => onToggleWatch(p.instrument_id)}
                            className="cursor-pointer text-ink-muted transition hover:text-warn"
                            title={starred ? "Remove from watchlist" : "Add to watchlist"}
                          >
                            <Star className={`h-4 w-4 ${starred ? "fill-warn text-warn" : ""}`} />
                          </button>
                        </td>
                        <td className="px-4 py-3.5">
                          <button
                            onClick={() => onSelectStock(p.instrument_id)}
                            className="cursor-pointer font-semibold text-ink transition hover:text-accent"
                          >
                            {p.instrument_id}
                          </button>
                          <BigMoveBadge report={bigMove(p.instrument_id)} />
                          {p.research_only && (
                            <div className="mt-0.5 text-[10px] text-ink-muted">research-only</div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-sm font-semibold text-ink tabular">
                          {p.opportunity_score.toFixed(1)}
                        </td>
                        <td className="px-4 py-3.5">
                          <SignalBadge signal={p.signal} reason={p.signal_reason} />
                          <div className="mt-1 max-w-[160px] truncate text-[10px] text-ink-muted" title={p.signal_reason}>
                            {p.signal_reason}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <ProbabilityBar probs={p.direction_probabilities} compact />
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular">
                          {p.expected_return !== null ? (
                            <span className={p.expected_return >= 0 ? "text-up" : "text-down"}>
                              {p.expected_return >= 0 ? "+" : ""}
                              {(p.expected_return * 100).toFixed(2)}%
                            </span>
                          ) : (
                            <span className="text-ink-muted">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-ink-secondary">
                          <div className="capitalize">{p.uncertainty.level}</div>
                          <div className="font-mono text-[10px] text-ink-muted tabular">
                            H={p.uncertainty.entropy_normalized.toFixed(2)} m={p.uncertainty.margin.toFixed(2)}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <DataStatusBadge status={p.data_status} title={p.data_status_reason} />
                        </td>
                        <td className="px-4 py-3.5 font-mono text-[11px] text-ink-muted tabular whitespace-nowrap">
                          {p.target_date}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="border-t border-hairline px-4 py-2.5 text-[11px] text-ink-muted">
              *Expected return is a directional volatility-scaled heuristic, not a calibrated regression target.
            </p>
          </div>

          {/* Mobile Card List */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {rows.map((p) => {
              const starred = watchlist.includes(p.instrument_id);
              return (
                <div key={p.prediction_id} className="card space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <button
                        onClick={() => onToggleWatch(p.instrument_id)}
                        className="mt-0.5 cursor-pointer text-ink-muted hover:text-warn"
                      >
                        <Star className={`h-4 w-4 ${starred ? "fill-warn text-warn" : ""}`} />
                      </button>
                      <div>
                        <button
                          onClick={() => onSelectStock(p.instrument_id)}
                          className="cursor-pointer text-sm font-semibold text-ink hover:text-accent"
                        >
                          {p.instrument_id}
                        </button>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <SignalBadge signal={p.signal} reason={p.signal_reason} />
                          <DataStatusBadge status={p.data_status} />
                        </div>
                        <BigMoveBadge report={bigMove(p.instrument_id)} />
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-ink-muted">Score</div>
                      <div className="font-mono text-lg font-semibold text-ink tabular">
                        {p.opportunity_score.toFixed(1)}
                      </div>
                    </div>
                  </div>
                  <ProbabilityBar probs={p.direction_probabilities} />
                  <div className="flex items-center justify-between border-t border-hairline pt-2.5 text-[11px] text-ink-muted">
                    <span>
                      Exp. ret:{" "}
                      {p.expected_return !== null ? (
                        <span className={`font-mono ${p.expected_return >= 0 ? "text-up" : "text-down"}`}>
                          {p.expected_return >= 0 ? "+" : ""}
                          {(p.expected_return * 100).toFixed(2)}%
                        </span>
                      ) : (
                        "—"
                      )}
                    </span>
                    <span className="font-mono">{p.target_date}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, accent = "text-ink", mono = false }: { label: string; value: string; accent?: string; mono?: boolean }) {
  return (
    <div className="card px-4 py-3.5">
      <div className="text-[11px] text-ink-muted">{label}</div>
      <div className={`mt-1 truncate font-semibold ${accent} ${mono ? "font-mono text-xs pt-1" : "font-mono text-xl tabular"}`}>
        {value}
      </div>
    </div>
  );
}
