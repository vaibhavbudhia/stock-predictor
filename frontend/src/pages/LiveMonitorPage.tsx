import { useCallback, useEffect, useState } from "react";
import {
  Bell,
  CheckCircle2,
  Clock,
  Info,
  Play,
  Radio,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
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
  const color = up ? "#34d399" : "#f47285";
  const gradId = up ? "spark-up" : "spark-down";

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-44 w-full">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.2" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gradId})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle
        cx={coords[coords.length - 1].x}
        cy={coords[coords.length - 1].y}
        r="3.5"
        fill={color}
      />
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
      setError(err instanceof Error ? err.message : "Failed to load live monitor data");
    } finally {
      setLoading(false);
    }
  }, [intradaySym, interval, onUnreadChange]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const mergedQuotes = quotes.map((q) => wsQuotes[q.symbol] ?? q);

  const handleEvaluateAlerts = async () => {
    setBusyMsg("Evaluating signals & alerts...");
    try {
      const res = await m5Api.evaluateAlerts({ allow_delayed: true });
      const al = await m5Api.alerts(false);
      setAlerts(al.items);
      onUnreadChange(al.unread_count);
      setBusyMsg(`Checked ${res.symbols_checked} symbols • ${res.emitted_count} new alert(s)`);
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
    setBusyMsg(`Running job '${name}'...`);
    try {
      await m5Api.runJob(name);
      const jb = await m5Api.jobsStatus();
      setJobs(jb);
      setBusyMsg(`Job '${name}' completed`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Job execution failed");
      setBusyMsg(null);
    }
  };

  if (loading) return <LoadingCard label="Loading live feeds, alerts & scheduler..." />;

  const unreadCount = alerts.filter((a) => !a.acknowledged).length;

  return (
    <div className="space-y-5">
      {error && <ErrorCard title="Live feed error" message={error} />}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card px-4 py-3.5">
          <div className="flex items-center justify-between text-[11px] text-ink-muted">
            <span>WebSocket</span>
            <Radio
              className={`h-3.5 w-3.5 ${streamStatus === "live" ? "text-up" : "text-warn"}`}
            />
          </div>
          <div className="mt-1 font-mono text-lg font-semibold capitalize text-ink">
            {streamStatus}
          </div>
          <div className="mt-0.5 text-[11px] text-ink-muted">
            {wsLastEventUtc ? `${wsLastEventUtc.slice(11, 19)} UTC` : "Awaiting frame"}
          </div>
        </div>

        <div className="card px-4 py-3.5">
          <div className="text-[11px] text-ink-muted">Feed provider</div>
          <div className="mt-1 truncate font-mono text-lg font-semibold text-ink">
            {feedStatus?.provider ?? "—"}
          </div>
          <div className="mt-0.5 truncate text-[11px] text-ink-muted">
            {feedStatus?.is_licensed_commercial
              ? "Licensed commercial"
              : `${feedStatus?.feed_mode ?? "dev"} • non-commercial`}
          </div>
        </div>

        <div className="card px-4 py-3.5">
          <div className="flex items-center justify-between text-[11px] text-ink-muted">
            <span>Unread alerts</span>
            <Bell className="h-3.5 w-3.5 text-accent" />
          </div>
          <div className="mt-1 font-mono text-lg font-semibold text-ink tabular">{unreadCount}</div>
          <div className="mt-0.5 text-[11px] text-ink-muted">{alerts.length} total stored</div>
        </div>

        <div className="card px-4 py-3.5">
          <div className="flex items-center justify-between text-[11px] text-ink-muted">
            <span>Scheduler</span>
            <Clock className="h-3.5 w-3.5 text-ink-muted" />
          </div>
          <div className="mt-1 truncate font-mono text-sm font-semibold text-ink pt-0.5">
            {jobs?.backend ?? "—"}
          </div>
          <div className="mt-1 text-[11px] text-ink-muted">
            {jobs?.running ? "Auto-running" : "Manual mode"}
          </div>
        </div>
      </div>

      {/* Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={loadAll} className="btn-secondary">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
          <button onClick={handleEvaluateAlerts} className="btn-primary">
            <Bell className="h-3.5 w-3.5" /> Evaluate alerts
          </button>
        </div>
        {busyMsg && (
          <span className="rounded-lg bg-accent-soft px-3 py-1.5 text-xs text-accent">
            {busyMsg}
          </span>
        )}
      </div>

      {/* Live Quote Grid */}
      <section className="card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink">
            Quote stream <span className="font-normal text-ink-muted">({mergedQuotes.length})</span>
          </h2>
          <span className="text-[11px] text-ink-muted">
            Updates automatically over <code className="font-mono">/ws/stream</code>
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {mergedQuotes.map((q) => {
            const up = q.change_pct >= 0;
            return (
              <button
                key={q.symbol}
                onClick={() => onSelectStock(q.symbol)}
                className="group cursor-pointer rounded-xl border border-hairline bg-canvas/55 p-3.5 text-left transition hover:border-hairline-strong hover:bg-surface-hover"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate font-mono text-xs font-semibold text-ink group-hover:text-accent">
                    {q.symbol.replace(".NS", "")}
                  </span>
                  <span className="rounded bg-white/[0.05] px-1.5 py-0.5 text-[9px] font-medium uppercase text-ink-muted">
                    {q.feed_status}
                  </span>
                </div>
                <div className="mt-2 font-mono text-base font-semibold text-ink tabular">
                  {q.price > 0 ? `₹${q.price.toFixed(2)}` : "N/A"}
                </div>
                <div
                  className={`mt-1 inline-flex items-center gap-1 font-mono text-[11px] tabular ${
                    q.price <= 0 ? "text-ink-muted" : up ? "text-up" : "text-down"
                  }`}
                >
                  {q.price > 0 &&
                    (up ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />)}
                  {q.price > 0 ? `${up ? "+" : ""}${q.change_pct.toFixed(2)}%` : "offline"}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Intraday Preview */}
      <section className="card p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-ink">
              Intraday preview{" "}
              <span className="font-normal text-ink-muted">
                • {intradaySym.replace(".NS", "")} ({interval})
              </span>
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              {intraday?.note ?? "Connecting to intraday provider..."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={intradaySym}
              onChange={(e) => setIntradaySym(e.target.value)}
              aria-label="Select stock for intraday chart"
              className="control px-3 py-1.5 font-mono text-xs"
            >
              {STARTER_SYMBOLS.map((s) => (
                <option key={s} value={s}>
                  {s.replace(".NS", "")}
                </option>
              ))}
            </select>
            <div className="inline-flex rounded-lg bg-canvas/75 p-0.5">
              {(["5m", "15m", "1h"] as const).map((iv) => (
                <button
                  key={iv}
                  onClick={() => setIntervalVal(iv)}
                  className={`cursor-pointer rounded-md px-2.5 py-1 font-mono text-xs transition ${
                    interval === iv
                      ? "bg-surface-raised text-ink shadow-xs"
                      : "text-ink-muted hover:text-ink-secondary"
                  }`}
                >
                  {iv}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-4 rounded-xl bg-canvas/55 p-3">
          {intraday && intraday.bars.length > 0 ? (
            <Sparkline bars={intraday.bars} />
          ) : (
            <div className="py-12 text-center text-xs text-ink-muted">
              No intraday bars returned by provider right now.
            </div>
          )}
        </div>
      </section>

      {/* Alerts & Jobs */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-3.5 text-sm font-semibold text-ink">Signal &amp; data alerts</h2>
          {alerts.length === 0 ? (
            <p className="py-10 text-center text-xs text-ink-muted">
              No alerts emitted yet. Click &ldquo;Evaluate alerts&rdquo; to scan for changes.
            </p>
          ) : (
            <div className="space-y-2.5">
              {alerts.map((a) => (
                <div
                  key={a.alert_id}
                  className={`rounded-xl border p-3.5 transition ${
                    a.acknowledged
                      ? "border-hairline bg-canvas/35 opacity-60"
                      : a.severity === "critical"
                        ? "border-down/25 bg-down-soft/50"
                        : "border-accent/20 bg-accent-soft/40"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-ink">{a.title}</div>
                      <p className="mt-1 text-xs leading-relaxed text-ink-secondary">{a.message}</p>
                      <div className="mt-1.5 font-mono text-[10px] text-ink-muted">
                        {a.alert_type} • {a.as_of_date} • {a.model_version}
                      </div>
                    </div>
                    {!a.acknowledged ? (
                      <button
                        onClick={() => handleAck(a.alert_id)}
                        className="btn-secondary shrink-0 px-2.5 py-1 text-[11px]"
                      >
                        <CheckCircle2 className="h-3 w-3" /> Ack
                      </button>
                    ) : (
                      <span className="shrink-0 text-[11px] text-up">Read</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card p-5">
          <h2 className="mb-3.5 text-sm font-semibold text-ink">Scheduled jobs</h2>
          <div className="divide-y divide-hairline">
            {(jobs?.jobs ?? []).map((j) => (
              <div key={j.name} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <div className="font-mono text-xs font-medium text-ink">{j.name}</div>
                  <p className="mt-0.5 text-xs text-ink-muted">{j.description}</p>
                  <div className="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-0.5 font-mono text-[10px] text-ink-muted tabular">
                    <span>every {j.interval_seconds}s</span>
                    <span>runs: {j.run_count}</span>
                    <span>errors: {j.error_count}</span>
                    <span
                      className={
                        j.last_status === "ok"
                          ? "text-up"
                          : j.last_status === "error"
                            ? "text-down"
                            : ""
                      }
                    >
                      {j.last_status}
                    </span>
                  </div>
                  {j.last_error && (
                    <div className="mt-1 font-mono text-[10px] text-down">{j.last_error}</div>
                  )}
                </div>
                <button
                  onClick={() => handleRunJob(j.name)}
                  className="btn-secondary shrink-0 px-2.5 py-1.5 text-[11px]"
                >
                  <Play className="h-3 w-3" /> Run
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Subtle Licensing Footnote */}
      {feedStatus && !feedStatus.is_licensed_commercial && (
        <div className="flex items-start gap-2.5 rounded-xl bg-white/[0.025] px-4 py-3 text-[11px] leading-relaxed text-ink-muted">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-muted" />
          <span>
            <strong className="font-medium text-ink-secondary">Feed notice:</strong>{" "}
            {feedStatus.notice} Use <code className="font-mono">MARKETPULSE_FEED_PROVIDER=simulated</code>{" "}
            for offline demos or plug a licensed vendor into <code className="font-mono">services/feeds.py</code>.
          </span>
        </div>
      )}
    </div>
  );
}
