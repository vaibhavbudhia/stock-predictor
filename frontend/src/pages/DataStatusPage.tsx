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

  if (loading) return <LoadingCard label="Checking data freshness and model registry..." />;

  return (
    <div className="space-y-6">
      {error && <ErrorCard title="Database status unavailable" message={error} />}

      {status && (
        <section className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
            <div className="card px-4 py-3.5">
              <div className="text-[11px] text-ink-muted">Fresh datasets</div>
              <div className="mt-1 font-mono text-xl font-semibold text-up tabular">
                {status.fresh_count}
              </div>
            </div>
            <div className="card px-4 py-3.5">
              <div className="text-[11px] text-ink-muted">Non-fresh</div>
              <div className="mt-1 font-mono text-xl font-semibold text-warn tabular">
                {status.non_fresh_count}
              </div>
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-hairline bg-white/[0.015]">
                  <tr>
                    <th className="th-cell">Symbol</th>
                    <th className="th-cell">Status</th>
                    <th className="th-cell">Latest</th>
                    <th className="th-cell">Expected</th>
                    <th className="th-cell text-right">Rows</th>
                    <th className="th-cell text-right">Quarantined</th>
                    <th className="th-cell">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {status.items.map((item) => (
                    <tr key={item.symbol} className="transition hover:bg-white/[0.025]">
                      <td className="px-4 py-3 font-semibold text-ink">{item.symbol}</td>
                      <td className="px-4 py-3">
                        <DataStatusBadge status={item.data_status} />
                      </td>
                      <td className="px-4 py-3 font-mono text-ink-secondary tabular whitespace-nowrap">
                        {item.latest_date ?? "—"}
                      </td>
                      <td className="px-4 py-3 font-mono text-ink-muted tabular whitespace-nowrap">
                        {item.expected_date}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-ink-secondary tabular">
                        {item.row_count}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-warn tabular">
                        {item.quarantined_count}
                      </td>
                      <td className="px-4 py-3 text-ink-muted">{item.reason}</td>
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
          <h2 className="text-sm font-semibold text-ink">
            Saved model bundles <span className="font-normal text-ink-muted">({models.length})</span>
          </h2>
          {models.length > 6 && (
            <button onClick={() => setShowAllModels((v) => !v)} className="btn-secondary">
              {showAllModels ? "Show latest 6" : `Show all ${models.length}`}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {(showAllModels ? models : models.slice(0, 6)).map((m) => {
            const hm = m.holdout_test_metrics_calibrated as Record<string, number>;
            return (
              <div key={m.model_version} className="card space-y-3 p-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono font-semibold text-ink">
                    {m.model_version}
                  </span>
                  <span className="shrink-0 rounded-md bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium uppercase text-ink-secondary">
                    {m.calibration ?? "raw"}
                  </span>
                </div>

                <div className="rounded-lg bg-warn-soft/75 px-3 py-1.5 text-[11px] text-warn">
                  {m.verdict}
                </div>

                {typeof hm?.accuracy === "number" && (
                  <div className="grid grid-cols-4 gap-2">
                    {[
                      ["Acc", `${(hm.accuracy * 100).toFixed(1)}%`],
                      ["F1", typeof hm.macro_f1 === "number" ? hm.macro_f1.toFixed(3) : "—"],
                      ["LogLoss", typeof hm.log_loss === "number" ? hm.log_loss.toFixed(3) : "—"],
                      ["ECE", typeof hm.ece === "number" ? hm.ece.toFixed(3) : "—"],
                    ].map(([k, v]) => (
                      <div key={k} className="rounded-lg bg-canvas/55 px-2 py-1.5">
                        <div className="text-[10px] text-ink-muted">{k}</div>
                        <div className="font-mono text-[11px] font-medium text-ink tabular">
                          {v}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] text-ink-muted">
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
