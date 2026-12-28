import { useCallback, useEffect, useState } from "react";
import { Activity, RefreshCw } from "lucide-react";
import { m6Api } from "../api/m6Client";
import type {
  ComplianceReadinessResponse,
  MonitoringSummaryResponse,
  SecurityAuditResponse,
} from "../types/m6";
import { ErrorCard, LoadingCard } from "../components/StatusBanner";

function badgeClass(status: string): string {
  if (status === "ready" || status === "pass" || status === "stable")
    return "bg-up-soft text-up";
  if (status === "partial" || status === "warn" || status === "watch" || status === "research_only")
    return "bg-warn-soft text-warn";
  if (status === "blocked_external" || status === "drift_detected")
    return "bg-down-soft text-down";
  return "bg-white/[0.06] text-ink-secondary";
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
      setError(err instanceof Error ? err.message : "Failed to load ops data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  if (loading) return <LoadingCard label="Loading monitoring, security audit & beta readiness..." />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-ink-secondary">
          Prometheus metrics, drift monitor, security checks &amp; beta launch criteria
        </p>
        <button onClick={loadAll} className="btn-secondary">
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {error && <ErrorCard title="Ops load error" message={error} />}

      {/* KPI Strip */}
      {monitoring && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="card px-4 py-3.5">
            <div className="text-[11px] text-ink-muted">Total requests</div>
            <div className="mt-1 font-mono text-xl font-semibold text-ink tabular">
              {monitoring.metrics.total_requests}
            </div>
            <div className="mt-0.5 text-[11px] text-ink-muted">
              Errors: {monitoring.metrics.error_rate_pct}% • Up {monitoring.metrics.uptime_seconds}s
            </div>
          </div>

          <div className="card px-4 py-3.5">
            <div className="text-[11px] text-ink-muted">Latency (p50 / p95 / p99)</div>
            <div className="mt-1 font-mono text-sm font-semibold text-ink tabular pt-1">
              {monitoring.metrics.latency_ms.p50} / {monitoring.metrics.latency_ms.p95} /{" "}
              {monitoring.metrics.latency_ms.p99} ms
            </div>
            <div className="mt-1 text-[11px] text-ink-muted">
              Avg {monitoring.metrics.latency_ms.avg} ms ({monitoring.metrics.latency_ms.samples}{" "}
              samples)
            </div>
          </div>

          <div className="card px-4 py-3.5">
            <div className="text-[11px] text-ink-muted">Model drift</div>
            <div className="mt-1.5">
              <span
                className={`inline-block rounded-md px-2 py-0.5 font-mono text-[11px] font-medium uppercase ${badgeClass(
                  monitoring.drift.status
                )}`}
              >
                {monitoring.drift.status}
              </span>
            </div>
            <div className="mt-1.5 text-[11px] text-ink-muted">
              {monitoring.drift.resolved_count}/{monitoring.drift.min_required} resolved
            </div>
          </div>

          <div className="card px-4 py-3.5">
            <div className="text-[11px] text-ink-muted">Launch gate</div>
            <div className="mt-1 font-mono text-sm font-semibold text-warn pt-1">
              {compliance?.commercial_launch_allowed ? "APPROVED" : "INTERNAL BETA"}
            </div>
            <div className="mt-1 text-[11px] text-ink-muted">
              WS: {monitoring.metrics.ws_active_connections} • Paper:{" "}
              {monitoring.metrics.paper_orders_filled}
            </div>
          </div>
        </div>
      )}

      {/* Security Audit */}
      {security && (
        <section className="card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-ink">Security readiness audit</h2>
            <span className="font-mono text-xs text-ink-muted">
              {security.summary.pass} pass • {security.summary.warn} warn •{" "}
              {security.summary.blocked_external} blocked
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {security.checks.map((c) => (
              <div key={c.id} className="rounded-xl bg-canvas/55 p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-medium text-ink">{c.label}</span>
                  <span
                    className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase ${badgeClass(
                      c.status
                    )}`}
                  >
                    {c.status}
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-ink-muted">{c.detail}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Blueprint Acceptance Matrix */}
      {compliance && (
        <section className="card p-5">
          <h2 className="text-sm font-semibold text-ink">Market-readiness acceptance criteria</h2>
          <p className="mt-1 mb-4 text-xs text-ink-muted">{compliance.disclaimer}</p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-hairline">
                <tr>
                  <th className="th-cell pl-0">Area</th>
                  <th className="th-cell">Status</th>
                  <th className="th-cell">Current evidence</th>
                  <th className="th-cell pr-0">Next step</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {compliance.criteria.map((row) => (
                  <tr key={row.area} className="transition hover:bg-white/[0.02]">
                    <td className="py-3 pr-3 font-medium text-ink whitespace-nowrap">
                      {row.area}
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`inline-block rounded-md px-2 py-0.5 font-mono text-[10px] font-medium uppercase whitespace-nowrap ${badgeClass(
                          row.status
                        )}`}
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-ink-secondary">{row.evidence}</td>
                    <td className="py-3 pl-3 text-ink-muted">{row.next_step}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Raw Prometheus metrics */}
      <section className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Activity className="h-4 w-4 text-accent" />
            <span>
              Prometheus metrics <code className="font-mono text-xs text-ink-muted">/metrics</code>
            </span>
          </div>
          <button onClick={() => setShowMetrics((s) => !s)} className="btn-secondary">
            {showMetrics ? "Hide raw metrics" : "Show raw metrics"}
          </button>
        </div>
        {showMetrics && (
          <pre className="mt-4 max-h-72 overflow-auto rounded-xl bg-canvas/80 p-4 font-mono text-[11px] leading-relaxed text-ink-secondary">
            {metricsRaw}
          </pre>
        )}
      </section>
    </div>
  );
}
