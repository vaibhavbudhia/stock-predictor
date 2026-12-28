import { useCallback, useEffect, useState } from "react";
import { Activity, RefreshCw } from "lucide-react";
import { InfoTip } from "../components/InfoTip";
import { m6Api } from "../api/m6Client";
import type {
  ComplianceReadinessResponse,
  MonitoringSummaryResponse,
  SecurityAuditResponse,
} from "../types/m6";
import { ErrorCard, LoadingCard } from "../components/StatusBanner";

function badgeClass(status: string): string {
  if (status === "ready" || status === "pass" || status === "stable") return "bg-up-soft text-up";
  if (status === "partial" || status === "warn" || status === "watch" || status === "research_only")
    return "bg-warn-soft text-warn";
  if (status === "blocked_external" || status === "drift_detected") return "bg-down-soft text-down";
  return "bg-surface-raised text-ink-secondary";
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
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Operations, Security &amp; Limited-Beta Readiness
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Prometheus <code className="font-mono">/metrics</code>, drift monitor, security audit
            &amp; all 11 Blueprint &sect;9 acceptance criteria
          </p>
        </div>
        <button onClick={loadAll} className="btn-secondary self-start sm:self-auto">
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {error && <ErrorCard title="Ops load error" message={error} />}

      {/* KPI Strip */}
      {monitoring && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="card p-5">
            <div className="text-xs font-medium text-ink-muted">Total Requests</div>
            <div className="mt-1.5 font-mono text-xl font-bold text-ink tabular">
              {monitoring.metrics.total_requests}
            </div>
            <div className="mt-1 text-[11px] text-ink-muted">
              Error rate: {monitoring.metrics.error_rate_pct}% &bull; Uptime:{" "}
              {monitoring.metrics.uptime_seconds}s
            </div>
          </div>

          <div className="card p-5">
            <div className="text-xs font-medium text-ink-muted">Latency (p50 / p95 / p99)</div>
            <div className="mt-1.5 font-mono text-base font-bold text-ink tabular">
              {monitoring.metrics.latency_ms.p50} / {monitoring.metrics.latency_ms.p95} /{" "}
              {monitoring.metrics.latency_ms.p99} ms
            </div>
            <div className="mt-1 text-[11px] text-ink-muted">
              Avg: {monitoring.metrics.latency_ms.avg} ms ({monitoring.metrics.latency_ms.samples}{" "}
              samples)
            </div>
          </div>

          <div className="card p-5">
            <div className="inline-flex items-center text-xs font-medium text-ink-muted">
              <span>Model Drift Status</span>
              <InfoTip
                label="Model Drift"
                text="Tracks whether live prediction accuracy is staying in line with historical test performance once enough resolved forecasts exist."
                align="left"
              />
            </div>
            <div className="mt-2">
              <span
                className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-semibold uppercase ${badgeClass(
                  monitoring.drift.status
                )}`}
              >
                {monitoring.drift.status}
              </span>
            </div>
            <div className="mt-1.5 text-[11px] text-ink-muted">
              {monitoring.drift.resolved_count}/{monitoring.drift.min_required} resolved predictions
            </div>
          </div>

          <div className="card p-5">
            <div className="text-xs font-medium text-ink-muted">Beta Launch Gate</div>
            <div className="mt-1.5 font-mono text-sm font-bold text-warn">
              {compliance?.commercial_launch_allowed ? "APPROVED" : "INTERNAL BETA ONLY"}
            </div>
            <div className="mt-1 text-[11px] text-ink-muted">
              WS active: {monitoring.metrics.ws_active_connections} &bull; Paper orders:{" "}
              {monitoring.metrics.paper_orders_filled}
            </div>
          </div>
        </div>
      )}

      {/* Security Audit */}
      {security && (
        <section className="card p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold text-ink">Security Readiness Audit</h2>
            <span className="font-mono text-xs text-ink-muted">
              {security.summary.pass} pass &bull; {security.summary.warn} warn &bull;{" "}
              {security.summary.blocked_external} blocked_external
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {security.checks.map((c) => (
              <div key={c.id} className="rounded-2xl bg-surface-raised/60 p-4">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold text-ink">{c.label}</span>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${badgeClass(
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

      {/* Blueprint §9 Acceptance Matrix */}
      {compliance && (
        <section className="card p-6">
          <h2 className="font-display text-sm font-bold text-ink">
            Blueprint &sect;9 Market-Readiness Acceptance Criteria
          </h2>
          <p className="mt-1 mb-4 text-xs text-ink-muted">{compliance.disclaimer}</p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-hairline">
                <tr>
                  <th className="th-cell pl-0">Area</th>
                  <th className="th-cell">Status</th>
                  <th className="th-cell">Current Evidence</th>
                  <th className="th-cell pr-0">Next Step Before Public Launch</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {compliance.criteria.map((row) => (
                  <tr key={row.area}>
                    <td className="py-3 pr-3 font-semibold text-ink whitespace-nowrap">{row.area}</td>
                    <td className="py-3 px-3">
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold uppercase whitespace-nowrap ${badgeClass(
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

      {/* Raw Prometheus /metrics preview */}
      <section className="card p-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-display text-sm font-bold text-ink">
            <Activity className="h-4 w-4 text-accent" />
            <span>
              Prometheus Exposition (<code className="font-mono text-xs">/metrics</code>)
            </span>
          </div>
          <button onClick={() => setShowMetrics((s) => !s)} className="btn-secondary">
            {showMetrics ? "Hide" : "Show Raw Metrics"}
          </button>
        </div>
        {showMetrics && (
          <pre className="mt-4 max-h-72 overflow-auto rounded-2xl bg-surface-raised p-4 font-mono text-[11px] leading-relaxed text-ink-secondary">
            {metricsRaw}
          </pre>
        )}
      </section>
    </div>
  );
}
