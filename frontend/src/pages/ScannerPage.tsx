import { useEffect, useMemo, useState } from "react";
import { RefreshCw, Search, Star, Save } from "lucide-react";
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
    setLogMsg("Logging...");
    try {
      const res = await api.generatePredictions({
        abstain_threshold: threshold,
        min_margin: minMargin,
        allow_delayed: allowDelayed,
      });
      setLogMsg(`Checked ${res.count} • inserted ${res.inserted_into_log} new record(s) into immutable log.`);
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
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Market Scanner</h2>
          <p className="text-xs text-slate-400">
            Ranked by transparent Opportunity Score (prioritisation measure, not probability of profit).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => void load()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
          <button
            onClick={() => void handleGenerateAndLog()}
            disabled={timeframe !== "1d"}
            title={timeframe !== "1d" ? "Only 1-day predictions can be logged" : undefined}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
          >
            <Save className="h-3.5 w-3.5" /> Generate &amp; Log Snapshot
          </button>
        </div>
      </div>

      {logMsg && (
        <div className="rounded-lg border border-sky-500/30 bg-sky-950/30 px-3.5 py-2 text-xs text-sky-200">
          {logMsg}
        </div>
      )}

      {/* Controls */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4 md:grid-cols-7">
        <label className="text-xs text-slate-400">
          Timeframe
          <select
            value={timeframe}
            onChange={(e) => setTimeframe(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
          >
            <option value="5m">5 min</option>
            <option value="15m">15 min</option>
            <option value="1h">1 hour</option>
            <option value="1d">1 day</option>
          </select>
        </label>

        <label className="text-xs text-slate-400">
          Sort by
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "score_desc" | "symbol_asc" | "exp_ret_desc")}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
          >
            <option value="score_desc">Score (high–low)</option>
            <option value="symbol_asc">Symbol (A–Z)</option>
            <option value="exp_ret_desc">Exp. return</option>
          </select>
        </label>

        <label className="text-xs text-slate-400">
          Min confidence ({threshold.toFixed(2)})
          <input
            type="range"
            min={0.33}
            max={0.65}
            step={0.01}
            value={threshold}
            onChange={(e) => setThreshold(Number(e.target.value))}
            className="mt-2.5 w-full accent-sky-500"
          />
        </label>

        <label className="text-xs text-slate-400">
          Min margin ({minMargin.toFixed(2)})
          <input
            type="range"
            min={0}
            max={0.25}
            step={0.01}
            value={minMargin}
            onChange={(e) => setMinMargin(Number(e.target.value))}
            className="mt-2.5 w-full accent-sky-500"
          />
        </label>

        <label className="text-xs text-slate-400">
          Signal
          <select
            value={signalFilter}
            onChange={(e) => setSignalFilter(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
          >
            <option value="ALL">All signals</option>
            <option value="Bullish">Bullish</option>
            <option value="Bearish">Bearish</option>
            <option value="Neutral">Neutral</option>
            <option value="No-signal">No-signal</option>
          </select>
        </label>

        <label className="text-xs text-slate-400">
          Search symbol
          <div className="relative mt-1">
            <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="RELIANCE..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 py-1.5 pr-2 pl-8 text-xs text-slate-100"
            />
          </div>
        </label>

        <div className="flex flex-col justify-end gap-1.5 text-xs text-slate-300">
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={onlyWatchlist}
              onChange={(e) => setOnlyWatchlist(e.target.checked)}
              className="accent-amber-400"
            />
            Watchlist only ({watchlist.length})
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={allowDelayed}
              onChange={(e) => setAllowDelayed(e.target.checked)}
              className="accent-sky-500"
            />
            Allow delayed data
          </label>
        </div>
      </div>

      {/* Summary pills */}
      {data && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Universe scored" value={String(data.count)} />
          <Stat label="Actionable signals" value={String(data.actionable_count)} accent="text-emerald-300" />
          <Stat label="Abstained (No-signal)" value={String(data.abstained_count)} accent="text-amber-300" />
          <Stat label="Model version" value={data.model_version} mono />
        </div>
      )}

      {loading && <LoadingCard label="Running calibrated inference across universe..." />}
      {!loading && error && <ErrorCard title="Scanner unavailable" message={error} />}
      {!loading && !error && rows.length === 0 && (
        <EmptyCard title="No symbols match filters" message="Try relaxing the signal filter, search box, or watchlist toggle." />
      )}

      {!loading && !error && rows.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-900 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-3 py-3">Watch</th>
                <th className="px-3 py-3">Symbol</th>
                <th className="px-3 py-3 text-right">Score</th>
                <th className="px-3 py-3">Signal &amp; Gate</th>
                <th className="px-3 py-3">Probabilities (D / S / U)</th>
                <th className="px-3 py-3 text-right">Exp. Ret*</th>
                <th className="px-3 py-3">Uncertainty</th>
                <th className="px-3 py-3">Data</th>
                <th className="px-3 py-3">Target</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {rows.map((p) => {
                const starred = watchlist.includes(p.instrument_id);
                return (
                  <tr
                    key={p.prediction_id}
                    className="transition hover:bg-slate-800/40"
                  >
                    <td className="px-3 py-3">
                      <button
                        onClick={() => onToggleWatch(p.instrument_id)}
                        className="cursor-pointer text-slate-500 hover:text-amber-300"
                        title={starred ? "Remove from watchlist" : "Add to watchlist"}
                      >
                        <Star className={`h-4 w-4 ${starred ? "fill-amber-400 text-amber-400" : ""}`} />
                      </button>
                    </td>
                    <td className="px-3 py-3">
                      <button
                        onClick={() => onSelectStock(p.instrument_id)}
                        className="cursor-pointer font-semibold text-sky-300 hover:underline"
                      >
                        {p.instrument_id}
                      </button>
                      <BigMoveBadge report={bigMove(p.instrument_id)} />
                      {p.research_only && (
                        <div className="text-[10px] text-amber-400/90">research-only</div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-sm font-bold text-white">
                      {p.opportunity_score.toFixed(1)}
                    </td>
                    <td className="px-3 py-3">
                      <SignalBadge signal={p.signal} reason={p.signal_reason} />
                      <div className="mt-1 font-mono text-[10px] text-slate-500">
                        {p.signal_reason}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <ProbabilityBar probs={p.direction_probabilities} compact />
                    </td>
                    <td className="px-3 py-3 text-right font-mono">
                      {p.expected_return !== null ? (
                        <span className={p.expected_return >= 0 ? "text-emerald-300" : "text-rose-300"}>
                          {p.expected_return >= 0 ? "+" : ""}
                          {(p.expected_return * 100).toFixed(2)}%
                        </span>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px] text-slate-300">
                      <div className="capitalize">{p.uncertainty.level}</div>
                      <div className="text-[10px] text-slate-500">
                        H={p.uncertainty.entropy_normalized.toFixed(2)} m={p.uncertainty.margin.toFixed(2)}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <DataStatusBadge status={p.data_status} title={p.data_status_reason} />
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px] text-slate-400">
                      {p.target_date}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="border-t border-slate-800 px-4 py-2 text-[10px] text-slate-500">
            *Expected return is a directional volatility-scaled heuristic, not a calibrated regression target.
          </p>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, accent = "text-white", mono = false }: { label: string; value: string; accent?: string; mono?: boolean }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3">
      <div className="text-[11px] text-slate-400">{label}</div>
      <div className={`mt-1 truncate text-base font-bold ${accent} ${mono ? "font-mono text-xs" : ""}`}>
        {value}
      </div>
    </div>
  );
}
