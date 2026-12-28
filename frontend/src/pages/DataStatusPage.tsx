import { useEffect, useState } from "react";
import { api } from "../api/client";
import type { DataStatusResponse, ModelBundleSummary } from "../types/api";
import { DataStatusBadge } from "../components/SignalBadge";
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

  if (loading) return <LoadingCard label="Checking data & models…" />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Data &amp; Models
        </h1>
        <p className="mt-1 text-sm text-ink-secondary">
          {status
            ? `${status.fresh_count} fresh · ${status.non_fresh_count} stale or delayed`
            : "Freshness & saved model bundles"}
        </p>
      </div>

      {error && <ErrorCard title="Database status unavailable" message={error} />}

      {status && (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-hairline">
                <tr>
                  <th className="th-cell">Stock</th>
                  <th className="th-cell">Status</th>
                  <th className="th-cell">Latest</th>
                  <th className="th-cell text-right">Rows</th>
                  <th className="th-cell">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {status.items.map((item) => (
                  <tr key={item.symbol} className="transition hover:bg-surface-hover">
                    <td className="px-5 py-3.5 text-sm font-semibold text-ink">
                      {item.symbol.replace(".NS", "")}
                    </td>
                    <td className="px-5 py-3.5">
                      <DataStatusBadge status={item.data_status} />
                    </td>
                    <td className="px-5 py-3.5 font-mono text-ink-secondary tabular whitespace-nowrap">
                      {item.latest_date ?? "—"}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-ink-secondary tabular">
                      {item.row_count}
                    </td>
                    <td className="px-5 py-3.5 text-ink-muted">{item.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-ink">
            Models <span className="font-sans text-sm font-normal text-ink-muted">({models.length})</span>
          </h2>
          {models.length > 6 && (
            <button onClick={() => setShowAllModels((v) => !v)} className="btn-secondary">
              {showAllModels ? "Show 6" : `Show all ${models.length}`}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {(showAllModels ? models : models.slice(0, 6)).map((m) => {
            const hm = m.holdout_test_metrics_calibrated as Record<string, number>;
            return (
              <div key={m.model_version} className="card space-y-3 p-5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-xs font-semibold text-ink">
                    {m.model_version}
                  </span>
                  <span className="shrink-0 rounded-full bg-surface-raised px-2.5 py-0.5 text-[10px] font-semibold uppercase text-ink-secondary">
                    {m.calibration ?? "raw"}
                  </span>
                </div>

                <div className="rounded-xl bg-warn-soft px-3 py-2 text-[11px] font-medium text-warn">
                  {m.verdict}
                </div>

                {typeof hm?.accuracy === "number" && (
                  <div className="flex flex-wrap gap-4 pt-1 text-ink-secondary">
                    <span>
                      Acc <strong className="font-mono text-ink">{(hm.accuracy * 100).toFixed(1)}%</strong>
                    </span>
                    {typeof hm.macro_f1 === "number" && (
                      <span>
                        F1 <strong className="font-mono text-ink">{hm.macro_f1.toFixed(3)}</strong>
                      </span>
                    )}
                    {typeof hm.ece === "number" && (
                      <span>
                        ECE <strong className="font-mono text-ink">{hm.ece.toFixed(3)}</strong>
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
