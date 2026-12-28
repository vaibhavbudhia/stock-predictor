import { useEffect, useState } from "react";
import { api } from "../api/client";
import type { BacktestDetail, BacktestListItem, PerformanceResponse } from "../types/api";
import { EquityCurveChart } from "../components/EquityCurveChart";
import { EmptyCard, ErrorCard, LoadingCard } from "../components/StatusBanner";

const pct = (v: number | null | undefined) =>
  v === null || v === undefined ? "—" : `${(v * 100).toFixed(2)}%`;

export function PerformancePage() {
  const [perf, setPerf] = useState<PerformanceResponse | null>(null);
  const [bts, setBts] = useState<BacktestListItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [btDetail, setBtDetail] = useState<BacktestDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    Promise.all([
      api.performance().catch(() => null),
      api.backtests().catch(() => ({ count: 0, items: [] })),
    ])
      .then(([p, b]) => {
        setPerf(p);
        setBts(b.items);
        if (b.items.length > 0) setSelectedId(b.items[0].run_id);
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    api
      .backtestDetail(selectedId)
      .then(setBtDetail)
      .catch(() => setBtDetail(null));
  }, [selectedId]);

  if (loading) return <LoadingCard label="Loading backtests…" />;
  if (error) return <ErrorCard message={error} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Backtests
        </h1>
        <p className="mt-1 text-sm text-ink-secondary">
          Live tracked scorecard &amp; cost-aware historical replays
        </p>
      </div>

      {/* Live Track Record */}
      {perf && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: "Logged calls", value: String(perf.total_logged) },
            { label: "Resolved", value: String(perf.total_resolved) },
            { label: "Signal hit rate", value: pct(perf.signal_hit_rate), color: "text-up" },
            { label: "Baseline", value: pct(perf.majority_baseline_accuracy), color: "text-warn" },
          ].map((k) => (
            <div key={k.label} className="card p-5">
              <div className="text-xs font-medium text-ink-muted">{k.label}</div>
              <div className={`mt-1.5 font-display text-2xl font-bold tabular ${k.color ?? "text-ink"}`}>
                {k.value}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Backtest Report */}
      <section className="card space-y-6 p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-ink">Walk-forward simulation</h2>
            {btDetail && (
              <p className="mt-0.5 text-xs text-ink-muted">
                {btDetail.period_start} to {btDetail.period_end} · {btDetail.cost_model.name} (
                {btDetail.cost_model.round_trip_bps.toFixed(1)} bps RT)
              </p>
            )}
          </div>
          {bts.length > 0 && (
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="control max-w-full rounded-full px-3.5 py-2 text-xs sm:max-w-xs"
            >
              {bts.map((b) => (
                <option key={b.run_id} value={b.run_id}>
                  {b.model_name} · {b.cost_preset} · {b.run_id}
                </option>
              ))}
            </select>
          )}
        </div>

        {bts.length === 0 ? (
          <EmptyCard
            title="No saved backtests yet"
            message="Run cli_backtest to generate a walk-forward report."
          />
        ) : btDetail ? (
          <div className="space-y-6">
            <div className="flex items-center justify-between gap-2 rounded-2xl bg-warn-soft px-4 py-2.5 text-xs font-semibold text-warn">
              <span>Verdict: {btDetail.verdict}</span>
              <span className="font-mono">{btDetail.summary.n_trades} trades</span>
            </div>

            <EquityCurveChart data={btDetail.equity_curve} />

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-hairline">
                  <tr>
                    <th className="th-cell pl-0">Strategy</th>
                    <th className="th-cell text-right">Return</th>
                    <th className="th-cell text-right">CAGR</th>
                    <th className="th-cell text-right">Sharpe</th>
                    <th className="th-cell text-right">Max DD</th>
                    <th className="th-cell pr-0 text-right">Ending</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline font-mono tabular">
                  {(
                    [
                      ["Net (after costs)", btDetail.strategies.net],
                      ["Gross", btDetail.strategies.gross],
                      ["Buy & Hold", btDetail.strategies.buy_and_hold_eq_weight],
                      ["Cash", btDetail.strategies.no_trade_cash],
                    ] as const
                  ).map(([label, m]) => (
                    <tr key={label}>
                      <td className="py-3 pr-3 font-sans text-sm font-medium text-ink">{label}</td>
                      <td className="py-3 px-3 text-right font-semibold text-ink">
                        {pct(m.total_return)}
                      </td>
                      <td className="py-3 px-3 text-right text-ink-secondary">{pct(m.cagr)}</td>
                      <td className="py-3 px-3 text-right text-ink-secondary">
                        {m.sharpe.toFixed(2)}
                      </td>
                      <td className="py-3 px-3 text-right text-down">{pct(m.max_drawdown)}</td>
                      <td className="py-3 pl-3 text-right text-ink">
                        {m.ending_capital.toLocaleString("en-IN")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {btDetail.regimes.length > 0 && (
              <div className="border-t border-hairline pt-5">
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  By market regime
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-hairline">
                      <tr>
                        <th className="th-cell pl-0">Regime</th>
                        <th className="th-cell text-right">Days</th>
                        <th className="th-cell text-right">Net ret</th>
                        <th className="th-cell text-right">Sharpe</th>
                        <th className="th-cell pr-0 text-right">Buy &amp; Hold</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline font-mono tabular">
                      {btDetail.regimes.map((r) => (
                        <tr key={r.regime}>
                          <td className="py-2.5 pr-3 font-sans capitalize text-ink">{r.regime}</td>
                          <td className="py-2.5 px-3 text-right text-ink-secondary">{r.n_days}</td>
                          <td
                            className={`py-2.5 px-3 text-right font-semibold ${
                              r.net_total_return >= 0 ? "text-up" : "text-down"
                            }`}
                          >
                            {pct(r.net_total_return)}
                          </td>
                          <td className="py-2.5 px-3 text-right text-ink-secondary">
                            {r.net_sharpe.toFixed(2)}
                          </td>
                          <td className="py-2.5 pl-3 text-right text-ink-secondary">
                            {pct(r.bh_total_return)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </section>
    </div>
  );
}
