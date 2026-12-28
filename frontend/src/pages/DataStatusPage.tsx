import { useEffect, useState } from "react";
import { api } from "../api/client";
import type { DataStatusResponse, ModelBundleSummary } from "../types/api";
import { DataStatusBadge } from "../components/SignalBadge";
import { InfoTip } from "../components/InfoTip";
import { ErrorCard, LoadingCard } from "../components/StatusBanner";

export function DataStatusPage() {
  const [status, setStatus] = useState<DataStatusResponse | null>(null);
  const [models, setModels] = useState<ModelBundleSummary[]>([]);
  const [showAllModels, setShowAllModels] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      api.dataStatus().catch((e) => {
        setError(e instanceof Error ? e.message : String(e));
        return null;
      }),
      api.models().catch(() => ({ models: [] })),
    ])
      .then(([ds, m]) => {
        setStatus(ds);
        setModels(m.models);
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingCard label="Checking data freshness and model registry..." />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Data Status &amp; Model Registry
        </h1>
        <p className="mt-1 text-sm text-ink-secondary">
          Operational health across stored OHLCV history, quarantine counts, and versioned Month 2 bundles.
        </p>
      </div>

      {error && <ErrorCard title="Database status unavailable" message={error} />}

      {status && (
        <section className="space-y-4">
          <div className="flex flex-wrap gap-2.5 text-xs font-semibold">
            <span className="rounded-full bg-up-soft px-3.5 py-1.5 text-up">
              Fresh: {status.fresh_count}
            </span>
            <span className="rounded-full bg-warn-soft px-3.5 py-1.5 text-warn">
              Non-fresh: {status.non_fresh_count}
            </span>
          </div>

          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-hairline">
                  <tr>
                    <th className="th-cell">Symbol</th>
                    <th className="th-cell">Status</th>
                    <th className="th-cell">Latest</th>
                    <th className="th-cell">Expected</th>
                    <th className="th-cell text-right">Rows</th>
                    <th className="th-cell text-right">
                      Quarantined
                      <InfoTip
                        label="Quarantined rows"
                        text="Bad or anomalous historical candles (e.g., missing prices or impossible jumps) set aside so they do not pollute model training."
                        align="right"
                      />
                    </th>
                    <th className="th-cell">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {status.items.map((item) => (
                    <tr key={item.symbol} className="transition hover:bg-surface-hover">
                      <td className="px-5 py-3.5 font-semibold text-ink">{item.symbol}</td>
                      <td className="px-5 py-3.5">
                        <DataStatusBadge status={item.data_status} />
                      </td>
                      <td className="px-5 py-3.5 font-mono text-ink-secondary tabular whitespace-nowrap">
                        {item.latest_date ?? "—"}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-ink-muted tabular whitespace-nowrap">
                        {item.expected_date}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-ink-secondary tabular">
                        {item.row_count}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-warn tabular">
                        {item.quarantined_count}
                      </td>
                      <td className="px-5 py-3.5 text-ink-muted">{item.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-ink">
            Saved Model Bundles ({models.length})
          </h2>
          {models.length > 6 && (
            <button onClick={() => setShowAllModels((v) => !v)} className="btn-secondary">
              {showAllModels ? "Show latest 6" : `Show all ${models.length}`}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {(showAllModels ? models : models.slice(0, 6)).map((m) => {
            const hm = m.holdout_test_metrics_calibrated as Record<string, number>;
            return (
              <div key={m.model_version} className="card space-y-3 p-5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono font-bold text-accent">
                    {m.model_version}
                  </span>
                  <span className="shrink-0 rounded-full bg-surface-raised px-2.5 py-0.5 text-[10px] font-semibold uppercase text-ink-secondary">
                    {m.calibration ?? "raw"}
                  </span>
                </div>

                <div className="rounded-xl bg-warn-soft px-3 py-2 font-mono text-[11px] text-warn">
                  {m.verdict}
                </div>

                {typeof hm?.accuracy === "number" && (
                  <div className="grid grid-cols-4 gap-2 font-mono text-[10px] text-ink-secondary tabular">
                    <span>acc: {(hm.accuracy * 100).toFixed(1)}%</span>
                    <span>f1: {typeof hm.macro_f1 === "number" ? hm.macro_f1.toFixed(3) : "—"}</span>
                    <span>ll: {typeof hm.log_loss === "number" ? hm.log_loss.toFixed(3) : "—"}</span>
                    <span>ece: {typeof hm.ece === "number" ? hm.ece.toFixed(3) : "—"}</span>
                  </div>
                )}

                <div className="flex flex-wrap gap-3 font-mono text-[10px] text-ink-muted">
                  <span>feat: {m.feature_version}</span>
                  <span>label: {m.label_version}</span>
                  <span>fp: {m.dataset_fingerprint ?? "—"}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
