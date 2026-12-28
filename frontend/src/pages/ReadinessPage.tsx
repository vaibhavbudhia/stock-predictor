import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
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
      setError(err instanceof Error ? err.message : "Failed to load ops data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  if (loading) return <LoadingCard label="Loading system status…" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Ops &amp; Beta
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Latency, drift monitor &amp; readiness checklist
          </p>
        </div>
        <button onClick={loadAll} className="btn-secondary self-start sm:self-auto">
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {error && <ErrorCard title="Ops load error" message={error} />}

      {monitoring && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="card p-5">
            <div className="text-xs font-medium text-ink-muted">Requests</div>
            <div className="mt-1.5 font-display text-2xl font-bold text-ink tabular">
              {monitoring.metrics.total_requests}
            </div>
            <div className="mt-1 text-[11px] text-ink-muted">
              Errors {monitoring.metrics.error_rate_pct}%
            </div>
          </div>
          <div className="card p-5">
            <div className="text-xs font-medium text-ink-muted">p95 latency</div>
            <div className="mt-1.5 font-display text-2xl font-bold text-ink tabular">
              {monitoring.metrics.latency_ms.p95} ms
            </div>
            <div className="mt-1 text-[11px] text-ink-muted">
              Avg {monitoring.metrics.latency_ms.avg} ms
            </div>
          </div>
          <div className="card p-5">
            <div className="text-xs font-medium text-ink-muted">Model drift</div>
            <div className="mt-2">
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${badgeClass(
                  monitoring.drift.status
                )}`}
              >
                {monitoring.drift.status}
              </span>
            </div>
          </div>
          <div className="card p-5">
            <div className="text-xs font-medium text-ink-muted">Launch gate</div>
            <div className="mt-1.5 font-display text-base font-bold text-warn">
              {compliance?.commercial_launch_allowed ? "Approved" : "Internal beta"}
            </div>
          </div>
        </div>
      )}

      {security && (
        <section className="card p-6">
          <h2 className="mb-4 font-display text-base font-bold text-ink">Security audit</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {security.checks.map((c) => (
              <div key={c.id} className="rounded-2xl bg-surface-raised/60 p-4">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold text-ink">{c.label}</span>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${badgeClass(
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

      {compliance && (
        <section className="card p-6">
          <h2 className="font-display text-base font-bold text-ink">Readiness checklist</h2>
          <p className="mt-1 mb-4 text-xs text-ink-muted">{compliance.disclaimer}</p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-hairline">
                <tr>
                  <th className="th-cell pl-0">Area</th>
                  <th className="th-cell">Status</th>
                  <th className="th-cell">Evidence</th>
                  <th className="th-cell pr-0">Next step</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {compliance.criteria.map((row) => (
                  <tr key={row.area}>
                    <td className="py-3 pr-3 font-semibold text-ink whitespace-nowrap">{row.area}</td>
                    <td className="py-3 px-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase whitespace-nowrap ${badgeClass(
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

      <section className="card p-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-ink">Raw Prometheus metrics</h2>
          <button onClick={() => setShowMetrics((s) => !s)} className="btn-secondary">
            {showMetrics ? "Hide" : "Show"}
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
