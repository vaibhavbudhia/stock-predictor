import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart2,
  ChevronRight,
  RefreshCw,
  Search,
} from "lucide-react";
import { BigMoveBadge, type BigReport } from "../components/BigMove";
import { InfoTip } from "../components/InfoTip";
import { ProbabilityBar } from "../components/ProbabilityBar";
import { EmptyCard, ErrorCard, LoadingCard } from "../components/StatusBanner";

type Cell = { signal: string; confidence: number; candle: string; probs?: number[]; big_move?: boolean; trend?: string };
type Data = {
  updated: string | null;
  refreshing?: boolean;
  source?: string;
  bigmove?: BigReport;
  timeframes: Record<string, { accuracy: number; baseline: number }>;
  signals: Record<string, Record<string, Cell>>;
};

const TFS = ["5m", "15m", "1h", "1d"] as const;
type TfFilter = "all" | (typeof TFS)[number];
const BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");
const PAGE_SIZE = 50;

function SignalPill({ cell }: { cell?: Cell }) {
  if (!cell) return <span className="text-xs text-ink-muted">No data</span>;

  const tooltip = cell.probs
    ? `${cell.candle} • Down ${Math.round(cell.probs[0] * 100)}% · Sideways ${Math.round(cell.probs[1] * 100)}% · Up ${Math.round(cell.probs[2] * 100)}%`
    : cell.candle;

  if (cell.signal === "Up") {
    return (
      <span
        title={tooltip}
        className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-up-soft px-2.5 py-0.5 text-xs font-semibold text-up tabular"
      >
        <ArrowUpRight className="h-3.5 w-3.5" />
        Up {Math.round(cell.confidence * 100)}%
      </span>
    );
  }
  if (cell.signal === "Down") {
    return (
      <span
        title={tooltip}
        className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-down-soft px-2.5 py-0.5 text-xs font-semibold text-down tabular"
      >
        <ArrowDownRight className="h-3.5 w-3.5" />
        Down {Math.round(cell.confidence * 100)}%
      </span>
    );
  }
  if (cell.signal === "Sideways") {
    return (
      <span
        title={tooltip}
        className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-warn-soft px-2.5 py-0.5 text-xs font-semibold text-warn tabular"
      >
        <ArrowRight className="h-3 w-3" />
        Sideways {Math.round(cell.confidence * 100)}%
      </span>
    );
  }
  return (
    <span title={tooltip} className="text-xs font-medium text-ink-muted whitespace-nowrap">
      {cell.signal}
    </span>
  );
}

function TrendLine({ cell }: { cell?: Cell }) {
  if (!cell?.trend || cell.signal === "Stale") return null;
  const color =
    cell.trend === "Bullish" ? "text-up" : cell.trend === "Bearish" ? "text-down" : "text-ink-muted";
  return <div className={`mt-1 whitespace-nowrap text-[10px] font-semibold ${color}`}>Trend: {cell.trend}</div>;
}

export function MultiPage({ onSelectStock }: { onSelectStock?: (symbol: string) => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [query, setQuery] = useState("");
  const [tfView, setTfView] = useState<TfFilter>("all");
  const [showBars, setShowBars] = useState(true);
  const [error, setError] = useState(false);
  const [asked, setAsked] = useState(0);
  const [note, setNote] = useState("");
  const [onlyBig, setOnlyBig] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const refresh = () =>
    fetch(`${BASE}/api/v1/multi/refresh`, { method: "POST" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((r) => {
        setNote(r.refreshing ? "" : "Just refreshed. Try again in a minute.");
        setAsked((n) => n + 1);
      })
      .catch(() => setNote("Refresh failed. Try again."));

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

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [query, onlyBig, tfView]);

  const isBig = (s: string) => {
    const c = data?.signals["1d"]?.[s];
    return Boolean(c?.big_move && c.signal !== "Stale");
  };

  const allSymbols = useMemo(() => {
    if (!data) return [];
    return [...new Set(TFS.flatMap((t) => Object.keys(data.signals[t] ?? {})))];
  }, [data]);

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
        title="Could not reach the API"
        message="Could not reach the API. Start marketpulse.multi.app."
      />
    );
  }
  if (!data) return <LoadingCard label="Loading signals…" />;
  if (!data.updated) {
    return (
      <div className="card flex flex-col items-center justify-center px-6 py-20 text-center">
        <p className="text-sm font-medium text-ink">
          {data.refreshing ? "Fetching signals. This can take a few minutes." : "No signals yet."}
        </p>
        <button onClick={refresh} disabled={data.refreshing} className="btn-primary mt-5">
          <RefreshCw className={`h-3.5 w-3.5 ${data.refreshing ? "animate-spin" : ""}`} />
          Refresh now
        </button>
      </div>
    );
  }

  const bigMoveHelp = data.bigmove
    ? `Flags stocks that may move more than 3% (up or down) on the next trading day. In past tests this happened to ${Math.round(data.bigmove.flagged * 100)} of every 100 flagged stocks, vs ${Math.round(data.bigmove.any * 100)} of every 100 overall.`
    : "Flags stocks that may move more than 3% (up or down) on the next trading day based on the daily model.";

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Nifty 500 signals
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Updated {data.updated} IST.{data.refreshing && " Refreshing now."} Data:{" "}
            {data.source ?? "Yahoo (delayed)"}.
            {error && " Connection lost, showing the last result."}
          </p>
        </div>

        <button onClick={refresh} disabled={data.refreshing} className="btn-primary self-start sm:self-auto">
          <RefreshCw className={`h-3.5 w-3.5 ${data.refreshing ? "animate-spin" : ""}`} />
          {data.refreshing ? "Refreshing…" : "Refresh now"}
        </button>
      </div>

      {note && (
        <div role="status" className="rounded-2xl bg-accent-soft px-4 py-2.5 text-xs font-medium text-accent">
          {note}
        </div>
      )}

      {/* Search + Big move filter + Show/Hide bars button + Timeframe switch */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search stocks"
              placeholder="Search stock"
              className="control w-full rounded-full py-2 pr-4 pl-10"
            />
          </div>

          {data.bigmove ? (
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-hairline-strong bg-surface px-3.5 py-2 text-xs font-medium text-ink-secondary transition hover:text-ink">
              <input
                type="checkbox"
                checked={onlyBig}
                onChange={(e) => setOnlyBig(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-accent"
              />
              <span>Show only stocks that may make a big move</span>
              <InfoTip label="Big move possible" text={bigMoveHelp} align="left" />
            </label>
          ) : (
            <p className="text-xs text-ink-muted">Big-move warnings are not ready yet.</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowBars((v) => !v)}
            aria-pressed={showBars}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
              showBars
                ? "border-accent/30 bg-accent-soft text-accent"
                : "border-hairline-strong bg-surface text-ink-secondary hover:text-ink"
            }`}
          >
            <BarChart2 className="h-3.5 w-3.5" />
            {showBars ? "Hide bars" : "Show bars"}
          </button>

          <div className="inline-flex rounded-full bg-surface-raised p-1">
            {(["all", ...TFS] as TfFilter[]).map((t) => (
              <button
                key={t}
                onClick={() => setTfView(t)}
                className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition ${
                  tfView === t ? "bg-surface text-ink shadow-xs" : "text-ink-muted hover:text-ink"
                }`}
              >
                {t === "all" ? "All" : t}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Plain-English Legend with InfoTips */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-muted">
        <span className="inline-flex items-center">
          &ldquo;No signal&rdquo;
          <InfoTip
            label="No signal"
            text="The model is not confident enough to call Up, Down, or Sideways, so it abstains instead of guessing."
            align="left"
          />
        </span>
        <span className="inline-flex items-center">
          &ldquo;Stale&rdquo;
          <InfoTip
            label="Stale"
            text="The latest price candle is too old to make a reliable current forecast."
            align="left"
          />
        </span>
        <span className="inline-flex items-center">
          Bars (D / S / U)
          <InfoTip
            label="Probability bars (D / S / U)"
            text="Red (D) = chance of moving Down, Grey (S) = chance of Sideways (little change), Green (U) = chance of moving Up. Toggle 'Show bars' / 'Hide bars' above."
            align="left"
          />
        </span>
        <span className="inline-flex items-center">
          Trend vs signal
          <InfoTip
            label="Trend and signal"
            text="'Trend' is a simple rule that assumes the latest move continues. The coloured signal is the model's prediction for the next candle. Neither is proven."
            align="left"
          />
        </span>
        <span className="hidden sm:inline">
          • Click any stock to open Stock &amp; XAI
        </span>
      </div>

      {filtered.length === 0 ? (
        <EmptyCard
          title="No stocks match"
          message="Try clearing your search or unchecking the big-move filter."
        />
      ) : tfView === "all" ? (
        <>
          <div className="card hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="border-b border-hairline">
                  <tr>
                    <th className="th-cell">Stock</th>
                    {TFS.map((t) => {
                      const r = data.timeframes[t];
                      return (
                        <th key={t} className="th-cell">
                          <div className="inline-flex items-center">
                            <span>{t}</span>
                            {r && (
                              <InfoTip
                                label={`${t} model accuracy`}
                                text={`In past test data, this ${t} model was right ${(r.accuracy * 100).toFixed(1)}% of the time, compared to ${(r.baseline * 100).toFixed(1)}% for a simple baseline guess.`}
                              />
                            )}
                          </div>
                          {r && (
                            <div className="mt-0.5 font-mono text-[10px] font-normal normal-case tracking-normal text-ink-muted">
                              test {(r.accuracy * 100).toFixed(1)}%, simple guess {(r.baseline * 100).toFixed(1)}%
                            </div>
                          )}
                        </th>
                      );
                    })}
                    <th className="th-cell w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {shown.map((s) => (
                    <tr
                      key={s}
                      onClick={() => onSelectStock?.(s)}
                      className={`group transition ${
                        onSelectStock ? "cursor-pointer hover:bg-surface-hover" : ""
                      }`}
                    >
                      <td className="px-5 py-4 align-top whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1.5">
                          <span className="text-sm font-semibold text-ink group-hover:text-accent">
                            {s.replace(".NS", "")}
                          </span>
                          <BigMoveBadge report={isBig(s) ? data.bigmove : undefined} />
                        </div>
                      </td>
                      {TFS.map((t) => {
                        const c = data.signals[t]?.[s];
                        return (
                          <td key={t} className="px-5 py-4 align-top">
                            <SignalPill cell={c} />
                            <TrendLine cell={c} />
                            {showBars && c?.probs && c.signal !== "Stale" && (
                              <div className="mt-2.5">
                                <ProbabilityBar
                                  probs={{ down: c.probs[0], sideways: c.probs[1], up: c.probs[2] }}
                                  compact
                                />
                              </div>
                            )}
                          </td>
                        );
                      })}
                      <td className="px-4 py-4 align-top text-right">
                        {onSelectStock && (
                          <ChevronRight className="ml-auto mt-1 h-4 w-4 text-ink-muted opacity-0 transition group-hover:translate-x-0.5 group-hover:text-accent group-hover:opacity-100" />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile 2x2 Signal Cards */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {shown.map((s) => (
              <div
                key={s}
                onClick={() => onSelectStock?.(s)}
                className="card cursor-pointer p-4 text-left transition active:scale-[0.99]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-ink">{s.replace(".NS", "")}</span>
                    <BigMoveBadge report={isBig(s) ? data.bigmove : undefined} />
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" />
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {TFS.map((t) => {
                    const c = data.signals[t]?.[s];
                    return (
                      <div key={t} className="rounded-xl bg-surface-raised/70 p-2.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-semibold text-ink-muted">{t}</span>
                          <SignalPill cell={c} />
                        </div>
                        <TrendLine cell={c} />
                        {showBars && c?.probs && c.signal !== "Stale" && (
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
        </>
      ) : (
        <div className="card overflow-hidden">
          <div className="divide-y divide-hairline">
            {shown.map((s) => {
              const c = data.signals[tfView]?.[s];
              return (
                <div
                  key={s}
                  onClick={() => onSelectStock?.(s)}
                  className="flex cursor-pointer flex-col gap-3 px-5 py-4 transition hover:bg-surface-hover sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex flex-wrap items-center gap-2.5 sm:w-56">
                    <span className="text-sm font-semibold text-ink">{s.replace(".NS", "")}</span>
                    <BigMoveBadge report={isBig(s) ? data.bigmove : undefined} />
                  </div>
                  <div className="flex flex-1 items-center gap-4 sm:justify-end">
                    {showBars && c?.probs && c.signal !== "Stale" && (
                      <div className="w-full max-w-[200px]">
                        <ProbabilityBar
                          probs={{ down: c.probs[0], sideways: c.probs[1], up: c.probs[2] }}
                          compact
                        />
                      </div>
                    )}
                    <div className="w-32 text-right">
                      <SignalPill cell={c} />
                      <TrendLine cell={c} />
                    </div>
                    <ChevronRight className="hidden h-4 w-4 shrink-0 text-ink-muted sm:block" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Pagination */}
      <div className="flex flex-col items-center gap-2 pt-1">
        {filtered.length > visibleCount && (
          <div className="flex items-center gap-2">
            <button onClick={() => setVisibleCount((n) => n + PAGE_SIZE)} className="btn-secondary">
              Show {Math.min(PAGE_SIZE, filtered.length - visibleCount)} more
            </button>
            <button onClick={() => setVisibleCount(filtered.length)} className="btn-ghost">
              Show all ({filtered.length})
            </button>
          </div>
        )}
        <p className="text-[11px] text-ink-muted">
          Showing {shown.length} of {filtered.length} stocks
        </p>
      </div>
    </div>
  );
}
