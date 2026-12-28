import { useEffect, useMemo, useState } from "react";
import { ChevronRight, RefreshCw, Search, Zap } from "lucide-react";
import { BigMoveBadge, type BigReport } from "../components/BigMove";
import { ProbabilityBar } from "../components/ProbabilityBar";
import { EmptyCard, ErrorCard, LoadingCard } from "../components/StatusBanner";

type Cell = { signal: string; confidence: number; candle: string; probs?: number[]; big_move?: boolean };
type Data = {
  updated: string | null;
  refreshing?: boolean;
  source?: string;
  bigmove?: BigReport;
  timeframes: Record<string, { accuracy: number; baseline: number }>;
  signals: Record<string, Record<string, Cell>>;
};

const TFS = ["5m", "15m", "1h", "1d"];
const TF_LABEL: Record<string, string> = { "5m": "5 min", "15m": "15 min", "1h": "1 hour", "1d": "1 day" };
const BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");
const PAGE_SIZE = 50;

function signalChip(signal: string): { wrap: string; dot: string } {
  if (signal === "Up") return { wrap: "bg-up-soft text-up", dot: "bg-up" };
  if (signal === "Down") return { wrap: "bg-down-soft text-down", dot: "bg-down" };
  if (signal === "Sideways") return { wrap: "bg-warn-soft text-warn", dot: "bg-warn" };
  if (signal === "Stale") return { wrap: "bg-white/[0.04] text-ink-muted", dot: "bg-ink-muted" };
  return { wrap: "bg-white/[0.05] text-ink-secondary", dot: "bg-ink-muted/70" };
}

export function MultiPage({ onSelectStock }: { onSelectStock?: (symbol: string) => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState(false);
  const [asked, setAsked] = useState(0);
  const [note, setNote] = useState("");
  const [onlyBig, setOnlyBig] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const refresh = () =>
    fetch(`${BASE}/api/v1/multi/refresh`, { method: "POST" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((r) => {
        setNote(r.refreshing ? "" : "Just refreshed — try again in a minute.");
        setAsked((n) => n + 1);
      })
      .catch(() => setNote("Refresh failed. Please try again."));

  useEffect(() => {
    const load = () =>
      fetch(`${BASE}/api/v1/multi/signals`)
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d) => {
          setData(d);
          setError(false);
        })
        .catch(() => setError(true));
    load();
    const id = window.setInterval(load, 15_000);
    return () => window.clearInterval(id);
  }, [asked]);

  // Reset visible window when search/filter changes
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [query, onlyBig]);

  const isBig = (s: string) => {
    const c = data?.signals["1d"]?.[s];
    return Boolean(c?.big_move && c.signal !== "Stale");
  };

  const allSymbols = useMemo(() => {
    if (!data) return [];
    return [...new Set(TFS.flatMap((t) => Object.keys(data.signals[t] ?? {})))];
  }, [data]);

  const bigCount = useMemo(
    () => allSymbols.filter((s) => isBig(s)).length,
    [allSymbols, data]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toUpperCase();
    return allSymbols
      .filter((s) => (!q || s.includes(q)) && (!onlyBig || isBig(s)))
      .sort((a, b) => Number(isBig(b)) - Number(isBig(a)) || a.localeCompare(b));
  }, [allSymbols, query, onlyBig, data]);

  const shown = filtered.slice(0, visibleCount);

  if (error && !data) {
    return (
      <ErrorCard
        title="Could not reach the signal feed"
        message="Unable to load /api/v1/multi/signals. Make sure the backend service (marketpulse.multi.app) is running."
      />
    );
  }
  if (!data) return <LoadingCard label="Loading Nifty 500 signals..." />;
  if (!data.updated) {
    return (
      <div className="card flex flex-col items-center justify-center px-6 py-16 text-center">
        <p className="text-sm font-medium text-ink">
          {data.refreshing ? "Fetching signals — this can take a few minutes." : "No signals generated yet."}
        </p>
        <p className="mt-1 text-xs text-ink-muted">
          Click refresh to pull the latest market data and compute multi-timeframe probabilities.
        </p>
        <button onClick={refresh} disabled={data.refreshing} className="btn-primary mt-5">
          <RefreshCw className={`h-3.5 w-3.5 ${data.refreshing ? "animate-spin" : ""}`} />
          {data.refreshing ? "Refreshing..." : "Refresh now"}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Compact KPI Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card px-4 py-3.5">
          <div className="text-[11px] text-ink-muted">Stocks tracked</div>
          <div className="mt-1 font-mono text-xl font-semibold text-ink tabular">
            {allSymbols.length}
          </div>
        </div>
        <div className="card px-4 py-3.5">
          <div className="text-[11px] text-ink-muted">Big move flagged</div>
          <div className="mt-1 font-mono text-xl font-semibold text-warn tabular">
            {data.bigmove ? bigCount : "—"}
          </div>
        </div>
        <div className="card px-4 py-3.5">
          <div className="text-[11px] text-ink-muted">Last updated (IST)</div>
          <div className="mt-1 truncate font-mono text-sm font-medium text-ink tabular">
            {data.updated}
          </div>
        </div>
        <div className="card px-4 py-3.5">
          <div className="text-[11px] text-ink-muted">Data source</div>
          <div className="mt-1 truncate text-sm font-medium text-ink-secondary">
            {data.source ?? "Yahoo (delayed)"}
          </div>
        </div>
      </div>

      {/* Notices */}
      {(error || note) && (
        <div
          role="status"
          className={`rounded-xl px-4 py-2.5 text-xs ${
            error
              ? "border border-warn/25 bg-warn-soft text-warn"
              : "border border-hairline bg-surface-raised text-ink-secondary"
          }`}
        >
          {error ? "Connection interrupted — showing the most recent snapshot." : note}
        </div>
      )}

      {/* Calm Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search stocks"
              placeholder="Search ticker (e.g. TCS, INFY)..."
              className="control w-full py-2 pr-3 pl-9 text-xs"
            />
          </div>

          {data.bigmove ? (
            <button
              type="button"
              onClick={() => setOnlyBig((v) => !v)}
              aria-pressed={onlyBig}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                onlyBig
                  ? "border-warn/40 bg-warn-soft text-warn"
                  : "border-hairline-strong bg-surface text-ink-secondary hover:text-ink"
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              Big move only
              <span className="ml-0.5 rounded bg-black/25 px-1.5 py-0.2 font-mono text-[10px]">
                {bigCount}
              </span>
            </button>
          ) : (
            <span className="text-xs text-ink-muted">Big-move alerts pending</span>
          )}
        </div>

        <button
          onClick={refresh}
          disabled={data.refreshing}
          className="btn-primary shrink-0 self-start sm:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${data.refreshing ? "animate-spin" : ""}`} />
          {data.refreshing ? "Refreshing..." : "Refresh signals"}
        </button>
      </div>

      {/* Results count & tiny legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
        <span>
          Showing <span className="font-medium text-ink-secondary">{shown.length}</span> of{" "}
          <span className="font-medium text-ink-secondary">{filtered.length}</span> stocks
        </span>
        <span className="hidden sm:inline">
          Click a symbol to inspect • “No signal” = low confidence • “Stale” = outdated price
        </span>
      </div>

      {filtered.length === 0 ? (
        <EmptyCard
          title="No matching stocks"
          message="Try clearing the search box or turning off the big-move filter."
        />
      ) : (
        <>
          {/* Desktop Table */}
          <div className="card hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-hairline bg-white/[0.015]">
                  <tr>
                    <th className="th-cell sticky left-0 z-10 bg-surface">Stock</th>
                    {TFS.map((t) => {
                      const r = data.timeframes[t];
                      return (
                        <th key={t} className="th-cell">
                          <div className="text-ink-secondary">{TF_LABEL[t]}</div>
                          {r && (
                            <div className="mt-0.5 font-mono text-[10px] font-normal normal-case tracking-normal text-ink-muted">
                              {(r.accuracy * 100).toFixed(1)}% vs {(r.baseline * 100).toFixed(1)}% base
                            </div>
                          )}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {shown.map((s) => (
                    <tr key={s} className="transition hover:bg-white/[0.025]">
                      <td className="sticky left-0 z-10 bg-surface px-4 py-3.5 align-top whitespace-nowrap">
                        {onSelectStock ? (
                          <button
                            onClick={() => onSelectStock(s)}
                            className="group inline-flex cursor-pointer items-center gap-1 font-semibold text-ink transition hover:text-accent"
                          >
                            {s.replace(".NS", "")}
                            <ChevronRight className="h-3 w-3 text-ink-muted opacity-0 transition group-hover:translate-x-0.5 group-hover:text-accent group-hover:opacity-100" />
                          </button>
                        ) : (
                          <span className="font-semibold text-ink">{s.replace(".NS", "")}</span>
                        )}
                        <BigMoveBadge report={isBig(s) ? data.bigmove : undefined} />
                      </td>
                      {TFS.map((t) => {
                        const c = data.signals[t]?.[s];
                        if (!c) {
                          return (
                            <td key={t} className="px-4 py-3.5 align-top text-ink-muted">
                              —
                            </td>
                          );
                        }
                        const style = signalChip(c.signal);
                        const hasConf = c.signal === "Up" || c.signal === "Down" || c.signal === "Sideways";
                        return (
                          <td key={t} className="px-4 py-3.5 align-top" title={c.candle}>
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${style.wrap}`}
                            >
                              <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
                              {c.signal}
                              {hasConf && (
                                <span className="font-mono text-[10px] opacity-85 tabular">
                                  {Math.round(c.confidence * 100)}%
                                </span>
                              )}
                            </span>
                            {c.probs && c.signal !== "Stale" && (
                              <div className="mt-2">
                                <ProbabilityBar
                                  probs={{ down: c.probs[0], sideways: c.probs[1], up: c.probs[2] }}
                                  compact
                                />
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Stacked Cards */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {shown.map((s) => (
              <div key={s} className="card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    {onSelectStock ? (
                      <button
                        onClick={() => onSelectStock(s)}
                        className="inline-flex cursor-pointer items-center gap-1 text-sm font-semibold text-ink hover:text-accent"
                      >
                        {s.replace(".NS", "")}
                        <ChevronRight className="h-3.5 w-3.5 text-ink-muted" />
                      </button>
                    ) : (
                      <div className="text-sm font-semibold text-ink">{s.replace(".NS", "")}</div>
                    )}
                    <BigMoveBadge report={isBig(s) ? data.bigmove : undefined} />
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2.5">
                  {TFS.map((t) => {
                    const c = data.signals[t]?.[s];
                    const style = c ? signalChip(c.signal) : null;
                    const hasConf =
                      c && (c.signal === "Up" || c.signal === "Down" || c.signal === "Sideways");
                    return (
                      <div key={t} className="rounded-xl bg-canvas/55 p-2.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-medium uppercase tracking-wide text-ink-muted">
                            {t}
                          </span>
                          {c && style ? (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${style.wrap}`}
                            >
                              {c.signal}
                              {hasConf && ` ${Math.round(c.confidence * 100)}%`}
                            </span>
                          ) : (
                            <span className="text-[10px] text-ink-muted">—</span>
                          )}
                        </div>
                        {c?.probs && c.signal !== "Stale" && (
                          <div className="mt-2">
                            <ProbabilityBar
                              probs={{ down: c.probs[0], sideways: c.probs[1], up: c.probs[2] }}
                              compact
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Pagination Control */}
          {filtered.length > visibleCount && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
                className="btn-secondary"
              >
                Show {Math.min(PAGE_SIZE, filtered.length - visibleCount)} more
              </button>
              <button
                onClick={() => setVisibleCount(filtered.length)}
                className="btn-ghost"
              >
                Show all ({filtered.length})
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
