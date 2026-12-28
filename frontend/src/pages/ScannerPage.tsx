import { useEffect, useMemo, useState } from "react";
import { ChevronRight, RefreshCw, Save, Search, SlidersHorizontal, Star } from "lucide-react";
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
    setLogMsg("Logging snapshot…");
    try {
      const res = await api.generatePredictions({
        abstain_threshold: threshold,
        min_margin: minMargin,
        allow_delayed: allowDelayed,
      });
      setLogMsg(`Logged ${res.inserted_into_log} new forecast(s) from ${res.count} checked.`);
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
    <div className="space-y-6">
      {/* Clean Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Scanner
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            {data
              ? `${data.actionable_count} actionable · ${data.abstained_count} abstained · ${data.count} total`
              : "Ranked by Opportunity Score"}
          </p>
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
            <Save className="h-3.5 w-3.5" /> Log snapshot
          </button>
        </div>
      </div>

      {/* Minimal Filter Row */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ticker…"
              className="control w-full rounded-full py-2 pr-3 pl-9"
            />
          </div>

          <select
            value={signalFilter}
            onChange={(e) => setSignalFilter(e.target.value)}
            aria-label="Filter by signal"
            className="control rounded-full px-3.5 py-2"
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
            aria-label="Sort"
            className="control rounded-full px-3.5 py-2"
          >
            <option value="score_desc">Sort: Score</option>
            <option value="symbol_asc">Sort: A–Z</option>
            <option value="exp_ret_desc">Sort: Exp. return</option>
          </select>

          <button
            type="button"
            onClick={() => setOnlyWatchlist((v) => !v)}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-medium transition ${
              onlyWatchlist
                ? "border-warn/30 bg-warn-soft text-warn"
                : "border-hairline-strong bg-surface text-ink-secondary hover:text-ink"
            }`}
          >
            <Star className={`h-3.5 w-3.5 ${onlyWatchlist ? "fill-current" : ""}`} />
            Watchlist
          </button>

          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className={`btn-ghost ${showAdvanced ? "bg-surface-raised text-ink" : ""}`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Gates
          </button>
        </div>

        <div className="inline-flex self-start rounded-full bg-surface-raised p-1 lg:self-auto">
          {["5m", "15m", "1h", "1d"].map((tf) => (
            <button
              key={tf}
              onClick={() => setTimeframe(tf)}
              className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                timeframe === tf ? "bg-surface text-ink shadow-xs" : "text-ink-muted hover:text-ink"
              }`}
            >
              {tf}
            </button>
          ))}
        </div>
      </div>

      {/* Collapsible Gate Controls */}
      {showAdvanced && (
        <div className="card grid grid-cols-1 gap-5 p-5 sm:grid-cols-3">
          <label className="text-xs font-medium text-ink-secondary">
            <div className="mb-2 flex justify-between">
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
          <label className="text-xs font-medium text-ink-secondary">
            <div className="mb-2 flex justify-between">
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
          <label className="flex cursor-pointer items-center gap-2.5 self-end pb-1 text-xs font-medium text-ink-secondary">
            <input
              type="checkbox"
              checked={allowDelayed}
              onChange={(e) => setAllowDelayed(e.target.checked)}
              className="h-4 w-4 rounded accent-accent"
            />
            Allow delayed data
          </label>
        </div>
      )}

      {logMsg && (
        <div className="rounded-2xl bg-accent-soft px-4 py-2.5 text-xs font-medium text-accent">
          {logMsg}
        </div>
      )}

      {loading && <LoadingCard label="Scoring universe…" />}
      {!loading && error && <ErrorCard title="Scanner unavailable" message={error} />}
      {!loading && !error && rows.length === 0 && (
        <EmptyCard title="No matching symbols" message="Try clearing a filter or search term." />
      )}

      {!loading && !error && rows.length > 0 && (
        <>
          <div className="card hidden overflow-hidden md:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-hairline">
                <tr>
                  <th className="th-cell w-10"></th>
                  <th className="th-cell">Stock</th>
                  <th className="th-cell text-right">Score</th>
                  <th className="th-cell">Signal</th>
                  <th className="th-cell">Split</th>
                  <th className="th-cell text-right">Exp. Ret*</th>
                  <th className="th-cell">Data</th>
                  <th className="th-cell w-10"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {rows.map((p) => {
                  const starred = watchlist.includes(p.instrument_id);
                  return (
                    <tr
                      key={p.prediction_id}
                      onClick={() => onSelectStock(p.instrument_id)}
                      className="group cursor-pointer transition hover:bg-surface-hover"
                    >
                      <td
                        className="px-4 py-4 pr-1"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleWatch(p.instrument_id);
                        }}
                      >
                        <button
                          className="cursor-pointer text-ink-muted hover:text-warn"
                          title={starred ? "Remove from watchlist" : "Add to watchlist"}
                        >
                          <Star className={`h-4 w-4 ${starred ? "fill-warn text-warn" : ""}`} />
                        </button>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-ink group-hover:text-accent">
                            {p.instrument_id.replace(".NS", "")}
                          </span>
                          <BigMoveBadge report={bigMove(p.instrument_id)} />
                        </div>
                      </td>
                      <td className="px-5 py-4 text-right font-mono text-sm font-semibold text-ink tabular">
                        {p.opportunity_score.toFixed(1)}
                      </td>
                      <td className="px-5 py-4">
                        <SignalBadge signal={p.signal} reason={p.signal_reason} />
                      </td>
                      <td className="px-5 py-4">
                        <ProbabilityBar probs={p.direction_probabilities} compact />
                      </td>
                      <td className="px-5 py-4 text-right font-mono text-xs font-semibold tabular">
                        {p.expected_return !== null ? (
                          <span className={p.expected_return >= 0 ? "text-up" : "text-down"}>
                            {p.expected_return >= 0 ? "+" : ""}
                            {(p.expected_return * 100).toFixed(2)}%
                          </span>
                        ) : (
                          <span className="text-ink-muted">—</span>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        <DataStatusBadge status={p.data_status} title={p.data_status_reason} />
                      </td>
                      <td className="px-4 py-4 text-right">
                        <ChevronRight className="ml-auto h-4 w-4 text-ink-muted opacity-0 transition group-hover:translate-x-0.5 group-hover:text-accent group-hover:opacity-100" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {rows.map((p) => {
              const starred = watchlist.includes(p.instrument_id);
              return (
                <div
                  key={p.prediction_id}
                  onClick={() => onSelectStock(p.instrument_id)}
                  className="card cursor-pointer space-y-3 p-4 transition active:scale-[0.99]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleWatch(p.instrument_id);
                        }}
                        className="mt-0.5 cursor-pointer text-ink-muted hover:text-warn"
                      >
                        <Star className={`h-4 w-4 ${starred ? "fill-warn text-warn" : ""}`} />
                      </button>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-ink">
                            {p.instrument_id.replace(".NS", "")}
                          </span>
                          <BigMoveBadge report={bigMove(p.instrument_id)} />
                        </div>
                        <div className="mt-1.5 flex items-center gap-1.5">
                          <SignalBadge signal={p.signal} reason={p.signal_reason} />
                          <DataStatusBadge status={p.data_status} />
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-ink-muted">Score</div>
                      <div className="font-mono text-lg font-bold text-ink tabular">
                        {p.opportunity_score.toFixed(1)}
                      </div>
                    </div>
                  </div>
                  <ProbabilityBar probs={p.direction_probabilities} />
                </div>
              );
            })}
          </div>
          <p className="text-[11px] text-ink-muted">
            *Volatility-scaled directional heuristic. Hover signals for gate reason and probability breakdown.
          </p>
        </>
      )}
    </div>
  );
}
