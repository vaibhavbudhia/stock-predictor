import { useCallback, useEffect, useState } from "react";
import { Bell, CheckCircle2, Play, RefreshCw, TrendingDown, TrendingUp } from "lucide-react";
import { m5Api } from "../api/m5Client";
import type { StreamStatus } from "../hooks/useLiveStream";
import type {
  AlertRecord,
  FeedStatusResponse,
  IntradayResponse,
  JobsStatusResponse,
  QuoteSnapshot,
} from "../types/m5";
import { ErrorCard, LoadingCard } from "../components/StatusBanner";

const STARTER_SYMBOLS = [
  "RELIANCE.NS",
  "HDFCBANK.NS",
  "INFY.NS",
  "TCS.NS",
  "ICICIBANK.NS",
  "SBIN.NS",
  "ITC.NS",
  "LT.NS",
  "SUNPHARMA.NS",
  "MARUTI.NS",
];

function Sparkline({ bars }: { bars: Array<{ close: number }> }) {
  if (bars.length < 2) return null;
  const values = bars.map((b) => b.close);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const w = 680;
  const h = 160;
  const padX = 10;
  const padY = 14;
  const coords = values.map((v, i) => ({
    x: padX + (i / (values.length - 1)) * (w - padX * 2),
    y: h - padY - ((v - min) / span) * (h - padY * 2),
  }));
  const line = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const area = `${line} L${coords[coords.length - 1].x.toFixed(1)},${h - padY} L${coords[0].x.toFixed(1)},${h - padY} Z`;
  const up = values[values.length - 1] >= values[0];
  const color = up ? "var(--mp-up)" : "var(--mp-down)";
  const gradId = up ? "spark-fresh-up" : "spark-fresh-down";

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-44 w-full">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.18" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gradId})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={coords[coords.length - 1].x} cy={coords[coords.length - 1].y} r="4" fill={color} />
    </svg>
  );
}

export function LiveMonitorPage({
  streamStatus,
  wsQuotes,
  wsLastEventUtc,
  onUnreadChange,
  onSelectStock,
}: {
  streamStatus: StreamStatus;
  wsQuotes: Record<string, QuoteSnapshot>;
  wsLastEventUtc: string | null;
  onUnreadChange: (count: number) => void;
  onSelectStock: (symbol: string) => void;
}) {
  const [feedStatus, setFeedStatus] = useState<FeedStatusResponse | null>(null);
  const [quotes, setQuotes] = useState<QuoteSnapshot[]>([]);
  const [alerts, setAlerts] = useState<AlertRecord[]>([]);
  const [jobs, setJobs] = useState<JobsStatusResponse | null>(null);
  const [intraday, setIntraday] = useState<IntradayResponse | null>(null);
  const [intradaySym, setIntradaySym] = useState("RELIANCE.NS");
  const [interval, setIntervalVal] = useState<"5m" | "15m" | "1h">("15m");
  const [loading, setLoading] = useState(true);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [fs, qs, al, jb, intra] = await Promise.all([
        m5Api.feedStatus(),
        m5Api.quotes(STARTER_SYMBOLS),
        m5Api.alerts(false),
        m5Api.jobsStatus(),
        m5Api.intraday(intradaySym, interval, 48),
      ]);
      setFeedStatus(fs);
      setQuotes(qs.items);
      setAlerts(al.items);
      onUnreadChange(al.unread_count);
      setJobs(jb);
      setIntraday(intra);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load live monitor");
    } finally {
      setLoading(false);
    }
  }, [intradaySym, interval, onUnreadChange]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const mergedQuotes = quotes.map((q) => wsQuotes[q.symbol] ?? q);

  const handleEvaluateAlerts = async () => {
    setBusyMsg("Scanning signals…");
    try {
      const res = await m5Api.evaluateAlerts({ allow_delayed: true });
      const al = await m5Api.alerts(false);
      setAlerts(al.items);
      onUnreadChange(al.unread_count);
      setBusyMsg(`Checked ${res.symbols_checked} stocks · ${res.emitted_count} new alert(s)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to evaluate alerts");
      setBusyMsg(null);
    }
  };

  const handleAck = async (alertId: string) => {
    try {
      const res = await m5Api.ackAlert(alertId);
      setAlerts((prev) =>
        prev.map((a) => (a.alert_id === alertId ? { ...a, acknowledged: true } : a))
      );
      onUnreadChange(res.unread_count);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to acknowledge alert");
    }
  };

  const handleRunJob = async (name: string) => {
    setBusyMsg(`Running '${name}'…`);
    try {
      await m5Api.runJob(name);
      const jb = await m5Api.jobsStatus();
      setJobs(jb);
      setBusyMsg(`Completed '${name}'`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Job failed");
      setBusyMsg(null);
    }
  };

  if (loading) return <LoadingCard label="Loading live quotes…" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Live &amp; Alerts
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-secondary">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2 w-2 rounded-full"
                style={{
                  backgroundColor: streamStatus === "live" ? "var(--mp-up)" : "var(--mp-warn)",
                }}
              />
              <span className="capitalize">{streamStatus}</span>
            </span>
            <span>·</span>
            <span>{feedStatus?.provider ?? "Feed"}</span>
            {wsLastEventUtc && (
              <>
                <span>·</span>
                <span className="font-mono text-xs text-ink-muted">
                  {wsLastEventUtc.slice(11, 19)} UTC
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button onClick={loadAll} className="btn-secondary">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
          <button onClick={handleEvaluateAlerts} className="btn-primary">
            <Bell className="h-3.5 w-3.5" /> Scan alerts
          </button>
        </div>
      </div>

      {error && <ErrorCard title="Live feed error" message={error} />}
      {busyMsg && (
        <div className="rounded-2xl bg-accent-soft px-4 py-2.5 text-xs font-medium text-accent">
          {busyMsg}
        </div>
      )}

      {/* Clean Quote Grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {mergedQuotes.map((q) => {
          const up = q.change_pct >= 0;
          return (
            <button
              key={q.symbol}
              onClick={() => onSelectStock(q.symbol)}
              className="card group cursor-pointer p-4 text-left transition hover:-translate-y-0.5 hover:border-hairline-strong"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="truncate text-xs font-bold text-ink group-hover:text-accent">
                  {q.symbol.replace(".NS", "")}
                </span>
                <span className="text-[10px] font-medium capitalize text-ink-muted">
                  {q.feed_status}
                </span>
              </div>
              <div className="mt-2 font-display text-lg font-bold text-ink tabular">
                {q.price > 0 ? `₹${q.price.toFixed(1)}` : "—"}
              </div>
              <div
                className={`mt-1 inline-flex items-center gap-1 text-xs font-semibold tabular ${
                  q.price <= 0 ? "text-ink-muted" : up ? "text-up" : "text-down"
                }`}
              >
                {q.price > 0 &&
                  (up ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />)}
                {q.price > 0 ? `${up ? "+" : ""}${q.change_pct.toFixed(2)}%` : "Offline"}
              </div>
            </button>
          );
        })}
      </div>

      {/* Intraday Chart Card */}
      <section className="card p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-ink">
              {intradaySym.replace(".NS", "")}
            </h2>
            <p className="text-xs text-ink-muted">{intraday?.note ?? "Intraday preview"}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={intradaySym}
              onChange={(e) => setIntradaySym(e.target.value)}
              className="control rounded-full px-3.5 py-1.5 text-xs font-medium"
            >
              {STARTER_SYMBOLS.map((s) => (
                <option key={s} value={s}>
                  {s.replace(".NS", "")}
                </option>
              ))}
            </select>
            <div className="inline-flex rounded-full bg-surface-raised p-1">
              {(["5m", "15m", "1h"] as const).map((iv) => (
                <button
                  key={iv}
                  onClick={() => setIntervalVal(iv)}
                  className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition ${
                    interval === iv ? "bg-surface text-ink shadow-xs" : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {iv}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-5">
          {intraday && intraday.bars.length > 0 ? (
            <Sparkline bars={intraday.bars} />
          ) : (
            <div className="py-12 text-center text-xs text-ink-muted">
              No intraday bars available right now.
            </div>
          )}
        </div>
      </section>

      {/* Alerts & Jobs */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-6">
          <h2 className="mb-4 font-display text-base font-bold text-ink">Alerts</h2>
          {alerts.length === 0 ? (
            <p className="py-10 text-center text-xs text-ink-muted">
              No alerts yet. Tap &ldquo;Scan alerts&rdquo; to check for changes.
            </p>
          ) : (
            <div className="space-y-3">
              {alerts.map((a) => (
                <div
                  key={a.alert_id}
                  className={`rounded-2xl p-4 transition ${
                    a.acknowledged
                      ? "bg-surface-raised/50 opacity-60"
                      : a.severity === "critical"
                        ? "bg-down-soft"
                        : "bg-accent-soft"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-ink">{a.title}</div>
                      <p className="mt-1 text-xs text-ink-secondary">{a.message}</p>
                    </div>
                    {!a.acknowledged ? (
                      <button
                        onClick={() => handleAck(a.alert_id)}
                        className="btn-secondary shrink-0 px-2.5 py-1 text-[11px]"
                      >
                        <CheckCircle2 className="h-3 w-3" /> Read
                      </button>
                    ) : (
                      <span className="shrink-0 text-[11px] font-medium text-up">Done</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card p-6">
          <h2 className="mb-4 font-display text-base font-bold text-ink">Background jobs</h2>
          <div className="divide-y divide-hairline">
            {(jobs?.jobs ?? []).map((j) => (
              <div key={j.name} className="flex items-start justify-between gap-3 py-3.5 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <div className="font-mono text-xs font-semibold text-ink">{j.name}</div>
                  <p className="mt-0.5 text-xs text-ink-muted">{j.description}</p>
                  <div className="mt-1 text-[11px] text-ink-muted">
                    Runs: {j.run_count} · Status:{" "}
                    <span
                      className={`font-medium ${
                        j.last_status === "ok"
                          ? "text-up"
                          : j.last_status === "error"
                            ? "text-down"
                            : ""
                      }`}
                    >
                      {j.last_status}
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => handleRunJob(j.name)}
                  className="btn-secondary shrink-0 px-3 py-1.5 text-[11px]"
                >
                  <Play className="h-3 w-3" /> Run
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
