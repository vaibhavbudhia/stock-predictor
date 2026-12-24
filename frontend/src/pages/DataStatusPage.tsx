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
      <div>
        <h2 className="text-xl font-bold text-white">Data Status &amp; Model Registry</h2>
        <p className="text-xs text-slate-400">
          Operational health across stored OHLCV history, quarantine counts, and versioned Month 2 bundles.
        </p>
      </div>

      {error && <ErrorCard title="Database status unavailable" message={error} />}

      {status && (
        <section className="space-y-3">
          <div className="flex gap-3 text-xs">
            <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-emerald-300">
              Fresh: {status.fresh_count}
            </span>
            <span className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-amber-300">
              Non-fresh: {status.non_fresh_count}
            </span>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 bg-slate-900 text-[11px] uppercase text-slate-400">
                <tr>
                  <th className="px-3 py-2.5">Symbol</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Latest</th>
                  <th className="px-3 py-2.5">Expected</th>
                  <th className="px-3 py-2.5 text-right">Rows</th>
                  <th className="px-3 py-2.5 text-right">Quarantined</th>
                  <th className="px-3 py-2.5">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {status.items.map((item) => (
                  <tr key={item.symbol}>
                    <td className="px-3 py-2 font-semibold text-white">{item.symbol}</td>
                    <td className="px-3 py-2"><DataStatusBadge status={item.data_status} /></td>
                    <td className="px-3 py-2 font-mono text-slate-300">{item.latest_date ?? "—"}</td>
                    <td className="px-3 py-2 font-mono text-slate-400">{item.expected_date}</td>
                    <td className="px-3 py-2 text-right font-mono">{item.row_count}</td>
                    <td className="px-3 py-2 text-right font-mono text-amber-300">{item.quarantined_count}</td>
                    <td className="px-3 py-2 text-slate-400">{item.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white">
            Saved Model Bundles ({models.length})
          </h3>
          {models.length > 6 && (
            <button
              onClick={() => setShowAllModels((v) => !v)}
              className="cursor-pointer rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
            >
              {showAllModels ? "Show latest 6" : `Show all ${models.length}`}
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {(showAllModels ? models : models.slice(0, 6)).map((m) => {
            const hm = m.holdout_test_metrics_calibrated as Record<string, number>;
            return (
              <div key={m.model_version} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-sky-300">{m.model_version}</span>
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] uppercase text-slate-300">
                    {m.calibration ?? "raw"}
                  </span>
                </div>
                <div className="mt-2 rounded bg-slate-950/70 px-2.5 py-1.5 font-mono text-[11px] text-amber-300">
                  {m.verdict}
                </div>
                {typeof hm?.accuracy === "number" && (
                  <div className="mt-2 grid grid-cols-4 gap-1 font-mono text-[10px] text-slate-300">
                    <span>acc: {(hm.accuracy * 100).toFixed(1)}%</span>
                    <span>f1: {typeof hm.macro_f1 === "number" ? hm.macro_f1.toFixed(3) : "—"}</span>
                    <span>ll: {typeof hm.log_loss === "number" ? hm.log_loss.toFixed(3) : "—"}</span>
                    <span>ece: {typeof hm.ece === "number" ? hm.ece.toFixed(3) : "—"}</span>
                  </div>
                )}
                <div className="mt-2 flex flex-wrap gap-3 font-mono text-[10px] text-slate-400">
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
