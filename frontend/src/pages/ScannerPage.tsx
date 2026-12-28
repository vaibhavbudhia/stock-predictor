import { TrendTag } from "../components/TrendOutlook";
import { useEffect, useMemo, useState } from "react";
import { RefreshCw, Save, Search, Star } from "lucide-react";
import { InfoTip } from "../components/InfoTip";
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
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Market Scanner
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Ranked by transparent Opportunity Score (prioritisation measure, not probability of profit).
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
            <Save className="h-3.5 w-3.5" /> Generate &amp; Log Snapshot
          </button>
        </div>
      </div>

      {logMsg && (
        <div className="rounded-2xl bg-accent-soft px-4 py-2.5 text-xs font-medium text-accent">
          {logMsg}
        </div>
      )}

      {/* Controls */}
      <div className="card grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 lg:grid-cols-7">
        <label className="text-xs font-medium text-ink-secondary">
          Timeframe
          <select
            value={timeframe}
            onChange={(e) => setTimeframe(e.target.value)}
            className="control mt-1.5 w-full px-3 py-2 text-xs"
          >
            <option value="5m">5 min</option>
            <option value="15m">15 min</option>
            <option value="1h">1 hour</option>
            <option value="1d">1 day</option>
          </select>
        </label>

        <label className="text-xs font-medium text-ink-secondary">
          Sort by
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "score_desc" | "symbol_asc" | "exp_ret_desc")}
            className="control mt-1.5 w-full px-3 py-2 text-xs"
          >
            <option value="score_desc">Score (high–low)</option>
            <option value="symbol_asc">Symbol (A–Z)</option>
            <option value="exp_ret_desc">Exp. return</option>
          </select>
        </label>

        <label className="text-xs font-medium text-ink-secondary">
          Min confidence ({threshold.toFixed(2)})
          <input
            type="range"
            min={0.33}
            max={0.65}
            step={0.01}
            value={threshold}
            onChange={(e) => setThreshold(Number(e.target.value))}
            className="mt-3 w-full accent-accent"
          />
        </label>

        <label className="text-xs font-medium text-ink-secondary">
          Min margin ({minMargin.toFixed(2)})
          <input
            type="range"
            min={0}
            max={0.25}
            step={0.01}
            value={minMargin}
            onChange={(e) => setMinMargin(Number(e.target.value))}
            className="mt-3 w-full accent-accent"
          />
        </label>

        <label className="text-xs font-medium text-ink-secondary">
          Signal
          <select
            value={signalFilter}
            onChange={(e) => setSignalFilter(e.target.value)}
            className="control mt-1.5 w-full px-3 py-2 text-xs"
          >
            <option value="ALL">All signals</option>
            <option value="Bullish">Bullish</option>
            <option value="Bearish">Bearish</option>
            <option value="Neutral">Neutral</option>
            <option value="No-signal">No-signal</option>
          </select>
        </label>

        <label className="text-xs font-medium text-ink-secondary">
          Search symbol
          <div className="relative mt-1.5">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="RELIANCE..."
              className="control w-full py-2 pr-2.5 pl-8 text-xs"
            />
          </div>
        </label>

        <div className="flex flex-col justify-end gap-2 text-xs text-ink-secondary">
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={onlyWatchlist}
              onChange={(e) => setOnlyWatchlist(e.target.checked)}
              className="accent-warn"
            />
            Watchlist only ({watchlist.length})
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={allowDelayed}
              onChange={(e) => setAllowDelayed(e.target.checked)}
              className="accent-accent"
            />
            Allow delayed data
          </label>
        </div>
      </div>

      {/* Summary pills */}
      {data && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Universe scored" value={String(data.count)} />
          <Stat label="Actionable signals" value={String(data.actionable_count)} accent="text-up" />
          <Stat label="Abstained (No-signal)" value={String(data.abstained_count)} accent="text-warn" />
          <Stat label="Model version" value={data.model_version} mono />
        </div>
      )}

      {loading && <LoadingCard label="Running calibrated inference across universe..." />}
      {!loading && error && <ErrorCard title="Scanner unavailable" message={error} />}
      {!loading && !error && rows.length === 0 && (
        <EmptyCard
          title="No symbols match filters"
          message="Try relaxing the signal filter, search box, or watchlist toggle."
        />
      )}

      {!loading && !error && rows.length > 0 && (
        <>
          <div className="card hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-hairline">
                  <tr>
                    <th className="th-cell">Watch</th>
                    <th className="th-cell">Symbol</th>
                    <th className="th-cell text-right">
                      Score
                      <InfoTip
                        label="Opportunity Score"
                        text="A 0–100 score that combines confidence, probability margin, direction, and data quality to rank stocks. It is NOT the probability of profit."
                      />
                    </th>
                    <th className="th-cell">
                      Signal &amp; Gate
                      <InfoTip
                        label="Signal & Gate"
                        text="The model's call (Bullish / Bearish / Neutral) or No-signal when confidence or margin falls below the minimum gate thresholds."
                      />
                    </th>
                    <th className="th-cell">Probabilities (D / S / U)</th>
                    <th className="th-cell text-right">
                      Exp. Ret*
                      <InfoTip
                        label="Expected Return*"
                        text="A volatility-scaled directional heuristic estimate — not a calibrated price target or guaranteed return."
                      />
                    </th>
                    <th className="th-cell">
                      Uncertainty
                      <InfoTip
                        label="Uncertainty (H & m)"
                        text="H = normalized entropy (lower means more confident). m = probability margin between the top two outcomes (higher means clearer call)."
                        align="right"
                      />
                    </th>
                    <th className="th-cell">Data</th>
                    <th className="th-cell">Target</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {rows.map((p) => {
                    const starred = watchlist.includes(p.instrument_id);
                    return (
                      <tr key={p.prediction_id} className="transition hover:bg-surface-hover">
                        <td className="px-4 py-3.5">
                          <button
                            onClick={() => onToggleWatch(p.instrument_id)}
                            className="cursor-pointer text-ink-muted hover:text-warn"
                            title={starred ? "Remove from watchlist" : "Add to watchlist"}
                          >
                            <Star className={`h-4 w-4 ${starred ? "fill-warn text-warn" : ""}`} />
                          </button>
                        </td>
                        <td className="px-4 py-3.5">
                          <button
                            onClick={() => onSelectStock(p.instrument_id)}
                            className="cursor-pointer text-sm font-semibold text-accent hover:underline"
                          >
                            {p.instrument_id}
                          </button>
                          <div className="mt-1">
                            <BigMoveBadge report={bigMove(p.instrument_id)} />
                          </div>
                          {p.research_only && (
                            <div className="text-[10px] text-warn">research-only</div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-sm font-bold text-ink tabular">
                          {p.opportunity_score.toFixed(1)}
                        </td>
                        <td className="px-4 py-3.5">
                          <SignalBadge signal={p.signal} reason={p.signal_reason} />
                          <div className="mt-1 font-mono text-[10px] text-ink-muted">
                            {p.signal_reason}
                          </div>
                          <TrendTag pred={p} />
                        </td>
                        <td className="px-4 py-3.5">
                          <ProbabilityBar probs={p.direction_probabilities} compact />
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono font-medium tabular">
                          {p.expected_return !== null ? (
                            <span className={p.expected_return >= 0 ? "text-up" : "text-down"}>
                              {p.expected_return >= 0 ? "+" : ""}
                              {(p.expected_return * 100).toFixed(2)}%
                            </span>
                          ) : (
                            <span className="text-ink-muted">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-[11px] text-ink-secondary tabular">
                          <div className="capitalize">{p.uncertainty.level}</div>
                          <div className="text-[10px] text-ink-muted">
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
            <p className="border-t border-hairline px-5 py-3 text-[11px] text-ink-muted">
              *Expected return is a directional volatility-scaled heuristic, not a calibrated regression target.
            </p>
          </div>

          {/* Mobile Cards */}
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
                          className="cursor-pointer text-sm font-bold text-accent hover:underline"
                        >
                          {p.instrument_id}
                        </button>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <SignalBadge signal={p.signal} reason={p.signal_reason} />
                          <DataStatusBadge status={p.data_status} />
                        </div>
                        <TrendTag pred={p} />
                        <div className="mt-1">
                          <BigMoveBadge report={bigMove(p.instrument_id)} />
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
                  <div className="flex items-center justify-between text-[11px] text-ink-muted">
                    <span>
                      Exp. Ret*:{" "}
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
    <div className="card px-5 py-4">
      <div className="text-xs font-medium text-ink-muted">{label}</div>
      <div className={`mt-1 truncate font-bold ${accent} ${mono ? "font-mono text-xs pt-1" : "font-display text-2xl tabular"}`}>
        {value}
      </div>
    </div>
  );
}
