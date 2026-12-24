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

  if (loading) return <LoadingCard label="Loading live scorecard and backtests..." />;
  if (error) return <ErrorCard message={error} />;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white">Performance &amp; Cost-Aware Backtests</h2>
        <p className="text-xs text-slate-400">
          Transparent live tracking vs majority baseline alongside saved Month 3 walk-forward backtests.
        </p>
      </div>

      {/* Live Track Record */}
      <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-5">
        <h3 className="text-sm font-bold text-white">Live Tracked Performance (from Immutable Log)</h3>
        {!perf ? (
          <p className="text-xs text-slate-400">Database unavailable — start Postgres to load live performance.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              <Kpi label="Logged" value={String(perf.total_logged)} />
              <Kpi label="Resolved" value={String(perf.total_resolved)} />
              <Kpi label="Coverage" value={pct(perf.coverage)} />
              <Kpi label="Signal hit rate" value={pct(perf.signal_hit_rate)} accent="text-emerald-300" />
              <Kpi label="Majority baseline" value={pct(perf.majority_baseline_accuracy)} accent="text-amber-300" />
            </div>
            {perf.metrics && (
              <div className="grid grid-cols-2 gap-3 text-xs font-mono text-slate-300 md:grid-cols-4">
                <div className="rounded bg-slate-950/60 p-2.5">Class acc: {pct(perf.metrics.accuracy)}</div>
                <div className="rounded bg-slate-950/60 p-2.5">Macro F1: {perf.metrics.macro_f1.toFixed(3)}</div>
                <div className="rounded bg-slate-950/60 p-2.5">Log loss: {perf.metrics.log_loss.toFixed(4)}</div>
                <div className="rounded bg-slate-950/60 p-2.5">ECE: {perf.metrics.ece.toFixed(4)}</div>
              </div>
            )}
            {Object.keys(perf.by_signal).length > 0 && (
              <div className="overflow-x-auto pt-2">
                <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-400">
                  Live Breakdown by Signal
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-[11px] text-slate-400">
                    <tr>
                      <th className="py-1.5">Signal</th>
                      <th className="py-1.5 text-right">Count</th>
                      <th className="py-1.5 text-right">Hit Rate</th>
                      <th className="py-1.5 text-right">Mean Realized Return</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 font-mono">
                    {Object.entries(perf.by_signal).map(([sig, row]) => (
                      <tr key={sig}>
                        <td className="py-1.5 font-sans text-slate-200">{sig}</td>
                        <td className="py-1.5 text-right">{row.n}</td>
                        <td className="py-1.5 text-right">{pct(row.hit_rate)}</td>
                        <td className="py-1.5 text-right">{pct(row.mean_realized_return)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {Object.keys(perf.by_symbol).length > 0 && (
              <div className="overflow-x-auto pt-2">
                <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-400">
                  Live Breakdown by Symbol
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-[11px] text-slate-400">
                    <tr>
                      <th className="py-1.5">Symbol</th>
                      <th className="py-1.5 text-right">Resolved</th>
                      <th className="py-1.5 text-right">Class Acc</th>
                      <th className="py-1.5 text-right">Actionable</th>
                      <th className="py-1.5 text-right">Signal Hit Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 font-mono">
                    {Object.entries(perf.by_symbol).map(([sym, row]) => (
                      <tr key={sym}>
                        <td className="py-1.5 font-sans text-slate-200">{sym}</td>
                        <td className="py-1.5 text-right">{row.n}</td>
                        <td className="py-1.5 text-right">{pct(row.class_accuracy)}</td>
                        <td className="py-1.5 text-right">{row.actionable_n}</td>
                        <td className="py-1.5 text-right">{pct(row.signal_hit_rate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {Object.keys(perf.by_model_version).length > 0 && (
              <div className="overflow-x-auto pt-2">
                <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-400">
                  Live Breakdown by Model Version
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-[11px] text-slate-400">
                    <tr>
                      <th className="py-1.5">Model Version</th>
                      <th className="py-1.5 text-right">Resolved</th>
                      <th className="py-1.5 text-right">Class Acc</th>
                      <th className="py-1.5 text-right">Mean Log Loss</th>
                      <th className="py-1.5 text-right">Signal Hit Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 font-mono">
                    {Object.entries(perf.by_model_version).map(([mv, row]) => (
                      <tr key={mv}>
                        <td className="py-1.5 text-sky-300">{mv}</td>
                        <td className="py-1.5 text-right">{row.n}</td>
                        <td className="py-1.5 text-right">{pct(row.class_accuracy)}</td>
                        <td className="py-1.5 text-right">{row.mean_log_loss.toFixed(4)}</td>
                        <td className="py-1.5 text-right">{pct(row.signal_hit_rate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>

      {/* Saved Backtests */}
      <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-white">Month 3 Backtest Reports</h3>
          {bts.length > 0 && (
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-mono text-slate-100"
            >
              {bts.map((b) => (
                <option key={b.run_id} value={b.run_id}>
                  {b.run_id} • {b.model_name} • {b.cost_preset}
                </option>
              ))}
            </select>
          )}
        </div>

        {bts.length === 0 ? (
          <EmptyCard
            title="No saved backtest reports yet"
            message="Run: python -m marketpulse.services.cli_backtest --source db --model xgboost --cost-preset india_delivery"
          />
        ) : btDetail ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-4 py-2.5 text-xs">
              <span className="font-mono text-slate-300">
                {btDetail.model_name} • {btDetail.period_start} to {btDetail.period_end} •{" "}
                {btDetail.cost_model.name} ({btDetail.cost_model.round_trip_bps.toFixed(2)} bps RT)
              </span>
              <span className="font-semibold text-amber-300">{btDetail.verdict}</span>
            </div>

            <EquityCurveChart data={btDetail.equity_curve} />

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                  <tr>
                    <th className="py-2">Strategy</th>
                    <th className="py-2 text-right">Total Ret</th>
                    <th className="py-2 text-right">CAGR</th>
                    <th className="py-2 text-right">Sharpe</th>
                    <th className="py-2 text-right">Max DD</th>
                    <th className="py-2 text-right">Ending Cap.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 font-mono">
                  {(
                    [
                      ["Net (after costs)", btDetail.strategies.net],
                      ["Gross (zero cost)", btDetail.strategies.gross],
                      ["Buy & Hold (eq. wt)", btDetail.strategies.buy_and_hold_eq_weight],
                      ["No-Trade (cash)", btDetail.strategies.no_trade_cash],
                    ] as const
                  ).map(([label, m]) => (
                    <tr key={label}>
                      <td className="py-2 font-sans text-slate-200">{label}</td>
                      <td className="py-2 text-right">{pct(m.total_return)}</td>
                      <td className="py-2 text-right">{pct(m.cagr)}</td>
                      <td className="py-2 text-right">{m.sharpe.toFixed(2)}</td>
                      <td className="py-2 text-right text-rose-300">{pct(m.max_drawdown)}</td>
                      <td className="py-2 text-right">{m.ending_capital.toLocaleString("en-IN")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs md:grid-cols-5">
              <Kpi label="Trades" value={String(btDetail.summary.n_trades)} />
              <Kpi label="Cost drag" value={`${btDetail.summary.total_cost_drag_pct.toFixed(2)}%`} accent="text-rose-300" />
              <Kpi label="Active days" value={`${btDetail.summary.active_days_pct.toFixed(1)}%`} />
              <Kpi label="Avg exposure" value={`${btDetail.summary.avg_exposure_pct.toFixed(1)}%`} />
              <Kpi label="Profit factor" value={btDetail.summary.profit_factor.toFixed(2)} />
            </div>

            {btDetail.regimes.length > 0 && (
              <div className="overflow-x-auto pt-1">
                <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-400">
                  Performance by Market Regime
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                    <tr>
                      <th className="py-2">Regime</th>
                      <th className="py-2 text-right">Days</th>
                      <th className="py-2 text-right">Avg Exposure</th>
                      <th className="py-2 text-right">Net Return</th>
                      <th className="py-2 text-right">Net Sharpe</th>
                      <th className="py-2 text-right">Buy &amp; Hold Return</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 font-mono">
                    {btDetail.regimes.map((r) => (
                      <tr key={r.regime}>
                        <td className="py-2 font-sans capitalize text-slate-200">{r.regime}</td>
                        <td className="py-2 text-right">{r.n_days}</td>
                        <td className="py-2 text-right">{r.exposure_pct.toFixed(2)}%</td>
                        <td className={`py-2 text-right ${r.net_total_return >= 0 ? "text-emerald-300" : "text-rose-300"}`}>
                          {pct(r.net_total_return)}
                        </td>
                        <td className="py-2 text-right">{r.net_sharpe.toFixed(2)}</td>
                        <td className="py-2 text-right">{pct(r.bh_total_return)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <p className="text-[10px] text-slate-500">
              Turnover: {btDetail.summary.total_turnover.toFixed(2)}x • Gross-to-net gap:{" "}
              {btDetail.summary.cost_drag_return_gap_pct.toFixed(2)} pp • Liquidity-capped orders:{" "}
              {btDetail.summary.liquidity_capped_orders} • Position-day win rate:{" "}
              {pct(btDetail.summary.position_day_win_rate)}
            </p>
          </div>
        ) : null}
      </section>
    </div>
  );
}

function Kpi({ label, value, accent = "text-white" }: { label: string; value: string; accent?: string }) {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3.5 py-2.5">
      <div className="text-[11px] text-slate-400">{label}</div>
      <div className={`mt-0.5 font-mono text-base font-bold ${accent}`}>{value}</div>
    </div>
  );
}
