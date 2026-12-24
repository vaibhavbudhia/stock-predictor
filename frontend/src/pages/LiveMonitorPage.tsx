import { useCallback, useEffect, useState } from "react";
import {
  Bell,
  CheckCircle2,
  Clock,
  Play,
  Radio,
  RefreshCw,
  ShieldAlert,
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
  const w = 640;
  const h = 150;
  const pad = 12;
  const pts = values
    .map((v, i) => {
      const x = pad + (i / (values.length - 1)) * (w - pad * 2);
      const y = h - pad - ((v - min) / span) * (h - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const up = values[values.length - 1] >= values[0];
  const color = up ? "#34d399" : "#fb7185";
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-40 w-full">
      <polyline fill="none" stroke={color} strokeWidth="2.2" points={pts} />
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
      setError(err instanceof Error ? err.message : "Failed to load Month 5 live data");
    } finally {
      setLoading(false);
    }
  }, [intradaySym, interval, onUnreadChange]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Merge WebSocket quote updates live into displayed table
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

  if (loading) return <LoadingCard label="Loading Month 5 live feeds, alerts & scheduler..." />;

  return (
    <div className="space-y-6">
      {error && <ErrorCard title="Live feed error" message={error} />}

      {/* Top status bar */}
      <div className="grid gap-3 md:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>WebSocket Stream</span>
            <Radio
              className={`h-4 w-4 ${
                streamStatus === "live" ? "text-emerald-400" : "text-amber-400"
              }`}
            />
          </div>
          <div className="mt-1.5 font-mono text-lg font-bold capitalize text-white">
            {streamStatus}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {wsLastEventUtc ? `Last frame: ${wsLastEventUtc.slice(11, 19)} UTC` : "Awaiting frame"}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="text-xs text-slate-400">Feed Provider</div>
          <div className="mt-1.5 font-mono text-lg font-bold text-white">
            {feedStatus?.provider ?? "—"}
          </div>
          <div className="mt-1 text-[11px] text-amber-300/90">
            {feedStatus?.is_licensed_commercial
              ? "Commercially licensed"
              : `${feedStatus?.feed_mode ?? "dev"} • non-commercial`}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Unread Alerts</span>
            <Bell className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-1.5 font-mono text-lg font-bold text-white">
            {alerts.filter((a) => !a.acknowledged).length}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {alerts.length} total stored
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Scheduler Backend</span>
            <Clock className="h-4 w-4 text-indigo-400" />
          </div>
          <div className="mt-1.5 font-mono text-sm font-bold text-white">
            {jobs?.backend ?? "—"}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {jobs?.running ? "Auto-running" : "Manual trigger mode"} • Celery-ready
          </div>
        </div>
      </div>

      {/* Feed Licensing Banner */}
      {feedStatus && !feedStatus.is_licensed_commercial && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-950/20 px-4 py-3 text-xs text-amber-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div>
            <strong>Feed Licensing Notice:</strong> {feedStatus.notice} Switch via{" "}
            <code className="font-mono text-amber-100">MARKETPULSE_FEED_PROVIDER=simulated</code>{" "}
            for deterministic offline demos, or plug a licensed NSE vendor into{" "}
            <code className="font-mono text-amber-100">services/feeds.py</code> for live commercial
            redistribution.
          </div>
        </div>
      )}

      {/* Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={loadAll}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh Quotes &amp; Jobs
          </button>
          <button
            onClick={handleEvaluateAlerts}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
          >
            <Bell className="h-3.5 w-3.5" /> Evaluate Signal Alerts
          </button>
        </div>
        {busyMsg && <span className="font-mono text-xs text-sky-300">{busyMsg}</span>}
      </div>

      {/* Live Quote Grid */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">
            Live / Delayed Quote Stream ({mergedQuotes.length} symbols)
          </h2>
          <span className="text-[11px] text-slate-400">
            Broadcast automatically over <code className="font-mono">/ws/stream</code>
          </span>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {mergedQuotes.map((q) => {
            const up = q.change_pct >= 0;
            return (
              <button
                key={q.symbol}
                onClick={() => onSelectStock(q.symbol)}
                className="cursor-pointer rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-left transition hover:border-sky-500/50"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-white">{q.symbol}</span>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-slate-400">
                    {q.feed_status}
                  </span>
                </div>
                <div className="mt-1.5 font-mono text-base font-bold text-slate-100">
                  {q.price > 0 ? `₹${q.price.toFixed(2)}` : "N/A"}
                </div>
                <div
                  className={`mt-0.5 inline-flex items-center gap-1 font-mono text-xs ${
                    up ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {up ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                  {q.price > 0 ? `${up ? "+" : ""}${q.change_pct.toFixed(2)}%` : "offline"}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Intraday Preview */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Intraday Candle Feed Preview ({intradaySym} • {interval})
            </h2>
            <p className="text-[11px] text-slate-400">
              {intraday?.note ?? "Connecting to intraday provider..."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={intradaySym}
              onChange={(e) => setIntradaySym(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-white"
            >
              {STARTER_SYMBOLS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            {(["5m", "15m", "1h"] as const).map((iv) => (
              <button
                key={iv}
                onClick={() => setIntervalVal(iv)}
                className={`cursor-pointer rounded-md px-2.5 py-1 font-mono text-xs ${
                  interval === iv
                    ? "bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40"
                    : "bg-slate-800 text-slate-400 hover:text-white"
                }`}
              >
                {iv}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-3 rounded-lg border border-slate-800/80 bg-slate-950/60 p-3">
          {intraday && intraday.bars.length > 0 ? (
            <Sparkline bars={intraday.bars} />
          ) : (
            <div className="py-10 text-center text-xs text-slate-500">
              No intraday bars returned by provider right now.
            </div>
          )}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Alerts Inbox */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <h2 className="mb-3 text-sm font-semibold text-white">Signal &amp; Data Alerts</h2>
          {alerts.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              No alerts emitted yet. Click &ldquo;Evaluate Signal Alerts&rdquo; to scan for changes.
            </p>
          ) : (
            <div className="space-y-2">
              {alerts.map((a) => (
                <div
                  key={a.alert_id}
                  className={`rounded-lg border p-3 ${
                    a.acknowledged
                      ? "border-slate-800 bg-slate-950/40 opacity-65"
                      : a.severity === "critical"
                        ? "border-rose-500/40 bg-rose-950/20"
                        : "border-sky-500/30 bg-sky-950/15"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-white">{a.title}</div>
                      <p className="mt-0.5 text-[11px] text-slate-300">{a.message}</p>
                      <div className="mt-1 font-mono text-[10px] text-slate-500">
                        {a.alert_type} • {a.as_of_date} • {a.model_version}
                      </div>
                    </div>
                    {!a.acknowledged ? (
                      <button
                        onClick={() => handleAck(a.alert_id)}
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded bg-slate-800 px-2 py-1 text-[10px] font-medium text-slate-200 hover:bg-slate-700"
                      >
                        <CheckCircle2 className="h-3 w-3" /> Ack
                      </button>
                    ) : (
                      <span className="text-[10px] text-emerald-400">Read</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Background Scheduler */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <h2 className="mb-3 text-sm font-semibold text-white">Scheduled Jobs</h2>
          <div className="space-y-2.5">
            {(jobs?.jobs ?? []).map((j) => (
              <div
                key={j.name}
                className="rounded-lg border border-slate-800 bg-slate-950/60 p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-xs font-bold text-white">{j.name}</div>
                    <p className="mt-0.5 text-[11px] text-slate-400">{j.description}</p>
                    <div className="mt-1.5 font-mono text-[10px] text-slate-500">
                      every {j.interval_seconds}s • runs: {j.run_count} • errors: {j.error_count} •
                      status:{" "}
                      <span
                        className={
                          j.last_status === "ok"
                            ? "text-emerald-400"
                            : j.last_status === "error"
                              ? "text-rose-400"
                              : "text-slate-400"
                        }
                      >
                        {j.last_status}
                      </span>
                    </div>
                    {j.last_error && (
                      <div className="mt-1 font-mono text-[10px] text-rose-300">
                        {j.last_error}
                      </div>
                    )}
                  </div>
                  <button
                    onClick={() => handleRunJob(j.name)}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-sky-300 hover:bg-slate-800"
                  >
                    <Play className="h-3 w-3" /> Run
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
