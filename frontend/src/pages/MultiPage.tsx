import { useEffect, useMemo, useState } from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight, ChevronRight, RefreshCw, Search, Zap } from "lucide-react";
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

const TFS = ["5m", "15m", "1h", "1d"] as const;
type TfFilter = "all" | (typeof TFS)[number];
const BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");
const PAGE_SIZE = 40;

function SignalPill({ cell }: { cell?: Cell }) {
  if (!cell) return <span className="text-xs text-ink-muted">—</span>;

  const tooltip = cell.probs
    ? `${cell.candle} • Down ${Math.round(cell.probs[0] * 100)}% · Flat ${Math.round(cell.probs[1] * 100)}% · Up ${Math.round(cell.probs[2] * 100)}%`
    : cell.candle;

  if (cell.signal === "Up") {
    return (
      <span
        title={tooltip}
        className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-up-soft px-2.5 py-1 text-xs font-semibold text-up tabular"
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
        className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-down-soft px-2.5 py-1 text-xs font-semibold text-down tabular"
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
        className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-warn-soft px-2.5 py-1 text-xs font-semibold text-warn tabular"
      >
        <ArrowRight className="h-3 w-3" />
        Flat
      </span>
    );
  }
  if (cell.signal === "Stale") {
    return (
      <span title={tooltip} className="text-[11px] font-medium text-ink-muted/80">
        Stale
      </span>
    );
  }
  return (
    <span title={tooltip} className="text-xs text-ink-muted">
      —
    </span>
  );
}

export function MultiPage({ onSelectStock }: { onSelectStock?: (symbol: string) => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [query, setQuery] = useState("");
  const [tfView, setTfView] = useState<TfFilter>("all");
  const [error, setError] = useState(false);
  const [asked, setAsked] = useState(0);
  const [note, setNote] = useState("");
  const [onlyBig, setOnlyBig] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const refresh = () =>
    fetch(`${BASE}/api/v1/multi/refresh`, { method: "POST" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((r) => {
        setNote(r.refreshing ? "" : "Already fresh — try again in a minute.");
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

  const bigCount = useMemo(() => allSymbols.filter((s) => isBig(s)).length, [allSymbols, data]);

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
        title="Signal feed offline"
        message="Could not reach /api/v1/multi/signals. Start marketpulse.multi.app and refresh."
      />
    );
  }
  if (!data) return <LoadingCard label="Loading Nifty 500..." />;
  if (!data.updated) {
    return (
      <div className="card flex flex-col items-center justify-center px-6 py-20 text-center">
        <h2 className="font-display text-lg font-bold text-ink">
          {data.refreshing ? "Fetching fresh signals…" : "No signals yet"}
        </h2>
        <p className="mt-1.5 text-sm text-ink-muted">
          This can take a minute the first time.
        </p>
        <button onClick={refresh} disabled={data.refreshing} className="btn-primary mt-6">
          <RefreshCw className={`h-3.5 w-3.5 ${data.refreshing ? "animate-spin" : ""}`} />
          {data.refreshing ? "Refreshing…" : "Refresh now"}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Clean Hero Header — zero boxy KPI clutter */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Nifty 500
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            {allSymbols.length} stocks · Updated {data.updated} IST
            {data.refreshing && <span className="ml-2 text-accent">Refreshing…</span>}
            {error && <span className="ml-2 text-warn">Showing cached snapshot</span>}
          </p>
        </div>

        <button onClick={refresh} disabled={data.refreshing} className="btn-secondary self-start sm:self-auto">
          <RefreshCw className={`h-3.5 w-3.5 ${data.refreshing ? "animate-spin" : ""}`} />
          {data.refreshing ? "Refreshing" : "Refresh"}
        </button>
      </div>

      {note && (
        <div role="status" className="rounded-2xl bg-accent-soft px-4 py-2.5 text-xs font-medium text-accent">
          {note}
        </div>
      )}

      {/* Minimal Search + Filter Row */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search stocks"
              placeholder="Search any stock…"
              className="control w-full rounded-full py-2.5 pr-4 pl-10"
            />
          </div>

          {data.bigmove && (
            <button
              type="button"
              onClick={() => setOnlyBig((v) => !v)}
              aria-pressed={onlyBig}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition ${
                onlyBig
                  ? "border-warn/30 bg-warn-soft text-warn"
                  : "border-hairline-strong bg-surface text-ink-secondary hover:text-ink"
              }`}
            >
              <Zap className={`h-3.5 w-3.5 ${onlyBig ? "fill-current" : ""}`} />
              Big moves
              <span className="ml-0.5 font-mono opacity-75">{bigCount}</span>
            </button>
          )}
        </div>

        {/* Clean Timeframe Switch */}
        <div className="inline-flex self-start rounded-full bg-surface-raised p-1 md:self-auto">
          {(["all", ...TFS] as TfFilter[]).map((t) => (
            <button
              key={t}
              onClick={() => setTfView(t)}
              className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                tfView === t ? "bg-surface text-ink shadow-xs" : "text-ink-muted hover:text-ink"
              }`}
            >
              {t === "all" ? "All" : t}
            </button>
          ))}
        </div>
      </div>

      {/* Results */}
      {filtered.length === 0 ? (
        <EmptyCard
          title="No stocks found"
          message="Try another ticker or turn off the Big moves filter."
        />
      ) : tfView === "all" ? (
        /* Ultra-clean Multi-Timeframe Card List — zero number soup! */
        <>
          <div className="card hidden overflow-hidden md:block">
            <table className="w-full text-left">
              <thead className="border-b border-hairline">
                <tr>
                  <th className="th-cell">Stock</th>
                  {TFS.map((t) => {
                    const r = data.timeframes[t];
                    return (
                      <th
                        key={t}
                        className="th-cell text-center"
                        title={
                          r
                            ? `Backtest accuracy ${(r.accuracy * 100).toFixed(1)}% vs ${(r.baseline * 100).toFixed(1)}% baseline`
                            : undefined
                        }
                      >
                        {t}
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
                    <td className="px-5 py-4 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <span className="text-sm font-semibold text-ink group-hover:text-accent">
                          {s.replace(".NS", "")}
                        </span>
                        <BigMoveBadge report={isBig(s) ? data.bigmove : undefined} />
                      </div>
                    </td>
                    {TFS.map((t) => (
                      <td key={t} className="px-5 py-4 text-center">
                        <SignalPill cell={data.signals[t]?.[s]} />
                      </td>
                    ))}
                    <td className="px-4 py-4 text-right">
                      {onSelectStock && (
                        <ChevronRight className="ml-auto h-4 w-4 text-ink-muted opacity-0 transition group-hover:translate-x-0.5 group-hover:text-accent group-hover:opacity-100" />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile: Crisp 2x2 Signal Cards */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {shown.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onSelectStock?.(s)}
                className="card w-full cursor-pointer p-4 text-left transition active:scale-[0.99]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-ink">{s.replace(".NS", "")}</span>
                    <BigMoveBadge report={isBig(s) ? data.bigmove : undefined} />
                  </div>
                  <ChevronRight className="h-4 w-4 text-ink-muted" />
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {TFS.map((t) => (
                    <div
                      key={t}
                      className="flex items-center justify-between rounded-xl bg-surface-raised/70 px-3 py-2"
                    >
                      <span className="text-[11px] font-medium text-ink-muted">{t}</span>
                      <SignalPill cell={data.signals[t]?.[s]} />
                    </div>
                  ))}
                </div>
              </button>
            ))}
          </div>
        </>
      ) : (
        /* Focused Single-Timeframe View with Clean Probability Bars */
        <div className="card overflow-hidden">
          <div className="divide-y divide-hairline">
            {shown.map((s) => {
              const c = data.signals[tfView]?.[s];
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => onSelectStock?.(s)}
                  className="flex w-full cursor-pointer flex-col gap-3 px-5 py-4 text-left transition hover:bg-surface-hover sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-center gap-2.5 sm:w-48">
                    <span className="text-sm font-semibold text-ink">{s.replace(".NS", "")}</span>
                    <BigMoveBadge report={isBig(s) ? data.bigmove : undefined} />
                  </div>

                  <div className="flex flex-1 items-center gap-4 sm:justify-end">
                    {c?.probs && c.signal !== "Stale" && (
                      <div className="w-full max-w-[180px]">
                        <ProbabilityBar
                          probs={{ down: c.probs[0], sideways: c.probs[1], up: c.probs[2] }}
                          compact
                        />
                      </div>
                    )}
                    <div className="w-24 text-right">
                      <SignalPill cell={c} />
                    </div>
                    <ChevronRight className="hidden h-4 w-4 shrink-0 text-ink-muted sm:block" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Calm Pagination */}
      <div className="flex flex-col items-center gap-2 pt-1">
        {filtered.length > visibleCount && (
          <div className="flex items-center gap-2">
            <button onClick={() => setVisibleCount((n) => n + PAGE_SIZE)} className="btn-secondary">
              Load {Math.min(PAGE_SIZE, filtered.length - visibleCount)} more
            </button>
            <button onClick={() => setVisibleCount(filtered.length)} className="btn-ghost">
              Show all {filtered.length}
            </button>
          </div>
        )}
        <p className="text-[11px] text-ink-muted">
          Showing {shown.length} of {filtered.length} · Click any stock for full probabilities &amp; drivers
        </p>
      </div>
    </div>
  );
}
