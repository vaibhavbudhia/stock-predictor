import { useCallback, useEffect, useState } from "react";
import { Activity, RefreshCw, ShieldCheck } from "lucide-react";
import { m6Api } from "../api/m6Client";
import type {
  ComplianceReadinessResponse,
  MonitoringSummaryResponse,
  SecurityAuditResponse,
} from "../types/m6";
import { ErrorCard, LoadingCard } from "../components/StatusBanner";

function badgeClass(status: string): string {
  if (status === "ready" || status === "pass" || status === "stable")
    return "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
  if (status === "partial" || status === "warn" || status === "watch" || status === "research_only")
    return "bg-amber-500/15 text-amber-300 border-amber-500/30";
  if (status === "blocked_external" || status === "drift_detected")
    return "bg-rose-500/15 text-rose-300 border-rose-500/30";
  return "bg-slate-800 text-slate-300 border-slate-700";
}

export function ReadinessPage() {
  const [monitoring, setMonitoring] = useState<MonitoringSummaryResponse | null>(null);
  const [security, setSecurity] = useState<SecurityAuditResponse | null>(null);
  const [compliance, setCompliance] = useState<ComplianceReadinessResponse | null>(null);
  const [metricsRaw, setMetricsRaw] = useState<string>("");
  const [showMetrics, setShowMetrics] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [mon, sec, comp, txt] = await Promise.all([
        m6Api.monitoringSummary(),
        m6Api.securityAudit(),
        m6Api.complianceReadiness(),
        m6Api.metricsText(),
      ]);
      setMonitoring(mon);
      setSecurity(sec);
      setCompliance(comp);
      setMetricsRaw(txt);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Month 6 ops data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  if (loading) return <LoadingCard label="Loading monitoring, security audit & beta readiness..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-5 w-5 text-sky-400" />
          <div>
            <h2 className="text-lg font-bold text-white">
              Operations, Security &amp; Limited-Beta Readiness
            </h2>
            <p className="text-xs text-slate-400">
              Prometheus <code className="font-mono">/metrics</code>, drift monitor, security audit
              &amp; all 11 Blueprint &sect;9 acceptance criteria
            </p>
          </div>
        </div>
        <button
          onClick={loadAll}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {error && <ErrorCard title="Ops load error" message={error} />}

      {/* KPI Strip */}
      {monitoring && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="text-xs text-slate-400">Total Requests</div>
            <div className="mt-1 font-mono text-xl font-bold text-white">
              {monitoring.metrics.total_requests}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              Error rate: {monitoring.metrics.error_rate_pct}% &bull; Uptime:{" "}
              {monitoring.metrics.uptime_seconds}s
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="text-xs text-slate-400">Latency (p50 / p95 / p99)</div>
            <div className="mt-1 font-mono text-base font-bold text-white">
              {monitoring.metrics.latency_ms.p50} / {monitoring.metrics.latency_ms.p95} /{" "}
              {monitoring.metrics.latency_ms.p99} ms
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              Avg: {monitoring.metrics.latency_ms.avg} ms ({monitoring.metrics.latency_ms.samples}{" "}
              samples)
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="text-xs text-slate-400">Model Drift Status</div>
            <div className="mt-1.5">
              <span
                className={`rounded border px-2 py-0.5 font-mono text-xs uppercase ${badgeClass(
                  monitoring.drift.status
                )}`}
              >
                {monitoring.drift.status}
              </span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              {monitoring.drift.resolved_count}/{monitoring.drift.min_required} resolved predictions
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="text-xs text-slate-400">Beta Launch Gate</div>
            <div className="mt-1 font-mono text-sm font-bold text-amber-300">
              {compliance?.commercial_launch_allowed ? "APPROVED" : "INTERNAL BETA ONLY"}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              WS active: {monitoring.metrics.ws_active_connections} &bull; Paper orders:{" "}
              {monitoring.metrics.paper_orders_filled}
            </div>
          </div>
        </div>
      )}

      {/* Security Audit */}
      {security && (
        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">Security Readiness Audit</h3>
            <span className="font-mono text-xs text-slate-400">
              {security.summary.pass} pass &bull; {security.summary.warn} warn &bull;{" "}
              {security.summary.blocked_external} blocked_external
            </span>
          </div>
          <div className="grid gap-2.5 md:grid-cols-3">
            {security.checks.map((c) => (
              <div
                key={c.id}
                className="rounded-lg border border-slate-800 bg-slate-950/60 p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-200">{c.label}</span>
                  <span
                    className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase ${badgeClass(
                      c.status
                    )}`}
                  >
                    {c.status}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">{c.detail}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Blueprint §9 Acceptance Matrix */}
      {compliance && (
        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <h3 className="mb-1 text-sm font-semibold text-white">
            Blueprint &sect;9 Market-Readiness Acceptance Criteria
          </h3>
          <p className="mb-3 text-[11px] text-slate-400">{compliance.disclaimer}</p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Area</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Current Evidence</th>
                  <th className="py-2">Next Step Before Public Launch</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {compliance.criteria.map((row) => (
                  <tr key={row.area}>
                    <td className="py-2.5 pr-3 font-semibold text-white">{row.area}</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase ${badgeClass(
                          row.status
                        )}`}
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-300">{row.evidence}</td>
                    <td className="py-2.5 text-slate-400">{row.next_step}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Raw Prometheus /metrics preview */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Activity className="h-4 w-4 text-sky-400" /> Prometheus Exposition (
            <code className="font-mono text-xs">/metrics</code>)
          </div>
          <button
            onClick={() => setShowMetrics((s) => !s)}
            className="cursor-pointer rounded-md border border-slate-700 px-2.5 py-1 text-xs text-sky-300 hover:bg-slate-800"
          >
            {showMetrics ? "Hide" : "Show Raw Metrics"}
          </button>
        </div>
        {showMetrics && (
          <pre className="mt-3 max-h-64 overflow-auto rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-slate-300">
            {metricsRaw}
          </pre>
        )}
      </section>
    </div>
  );
}
