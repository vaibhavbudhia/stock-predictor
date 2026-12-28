import { useEffect, useState } from "react";
import { api } from "../api/client";
import type { BacktestDetail, BacktestListItem, PerformanceResponse } from "../types/api";
import { EquityCurveChart } from "../components/EquityCurveChart";
import { InfoTip } from "../components/InfoTip";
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
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Performance &amp; Cost-Aware Backtests
        </h1>
        <p className="mt-1 text-sm text-ink-secondary">
          Transparent live tracking vs majority baseline alongside saved Month 3 walk-forward backtests.
        </p>
      </div>

      {/* Live Track Record */}
      <section className="card space-y-5 p-6">
        <h2 className="font-display text-sm font-bold text-ink">
          Live Tracked Performance (from Immutable Log)
        </h2>
        {!perf ? (
          <p className="text-xs text-ink-muted">
            Database unavailable — start Postgres to load live performance.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <Kpi label="Logged" value={String(perf.total_logged)} />
              <Kpi label="Resolved" value={String(perf.total_resolved)} />
              <Kpi label="Coverage" value={pct(perf.coverage)} />
              <Kpi label="Signal hit rate" value={pct(perf.signal_hit_rate)} accent="text-up" />
              <Kpi
                label="Majority baseline"
                value={pct(perf.majority_baseline_accuracy)}
                accent="text-warn"
                tip="Accuracy you would get by always guessing the single most common outcome. A useful model should beat this."
              />
            </div>

            {perf.metrics && (
              <div className="grid grid-cols-2 gap-3 font-mono text-xs text-ink-secondary lg:grid-cols-4">
                <div className="rounded-xl bg-surface-raised/65 p-3">
                  Class acc: {pct(perf.metrics.accuracy)}
                </div>
                <div className="rounded-xl bg-surface-raised/65 p-3">
                  Macro F1: {perf.metrics.macro_f1.toFixed(3)}
                </div>
                <div className="rounded-xl bg-surface-raised/65 p-3">
                  Log loss: {perf.metrics.log_loss.toFixed(4)}
                </div>
                <div className="rounded-xl bg-surface-raised/65 p-3">
                  ECE: {perf.metrics.ece.toFixed(4)}
                </div>
              </div>
            )}

            {Object.keys(perf.by_signal).length > 0 && (
              <SubTable title="Live Breakdown by Signal">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-hairline">
                    <tr>
                      <th className="th-cell pl-0">Signal</th>
                      <th className="th-cell text-right">Count</th>
                      <th className="th-cell text-right">Hit Rate</th>
                      <th className="th-cell pr-0 text-right">Mean Realized Return</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline font-mono tabular">
                    {Object.entries(perf.by_signal).map(([sig, row]) => (
                      <tr key={sig}>
                        <td className="py-2.5 pr-3 font-sans text-ink">{sig}</td>
                        <td className="py-2.5 px-3 text-right text-ink-secondary">{row.n}</td>
                        <td className="py-2.5 px-3 text-right text-ink">{pct(row.hit_rate)}</td>
                        <td className="py-2.5 pl-3 text-right text-ink-secondary">
                          {pct(row.mean_realized_return)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </SubTable>
            )}

            {Object.keys(perf.by_symbol).length > 0 && (
              <SubTable title="Live Breakdown by Symbol">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-hairline">
                    <tr>
                      <th className="th-cell pl-0">Symbol</th>
                      <th className="th-cell text-right">Resolved</th>
                      <th className="th-cell text-right">Class Acc</th>
                      <th className="th-cell text-right">Actionable</th>
                      <th className="th-cell pr-0 text-right">Signal Hit Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline font-mono tabular">
                    {Object.entries(perf.by_symbol).map(([sym, row]) => (
                      <tr key={sym}>
                        <td className="py-2.5 pr-3 font-sans text-ink">{sym}</td>
                        <td className="py-2.5 px-3 text-right text-ink-secondary">{row.n}</td>
                        <td className="py-2.5 px-3 text-right text-ink-secondary">
                          {pct(row.class_accuracy)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-ink-secondary">
                          {row.actionable_n}
                        </td>
                        <td className="py-2.5 pl-3 text-right text-ink">
                          {pct(row.signal_hit_rate)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </SubTable>
            )}

            {Object.keys(perf.by_model_version).length > 0 && (
              <SubTable title="Live Breakdown by Model Version">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-hairline">
                    <tr>
                      <th className="th-cell pl-0">Model Version</th>
                      <th className="th-cell text-right">Resolved</th>
                      <th className="th-cell text-right">Class Acc</th>
                      <th className="th-cell text-right">Mean Log Loss</th>
                      <th className="th-cell pr-0 text-right">Signal Hit Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline font-mono tabular">
                    {Object.entries(perf.by_model_version).map(([mv, row]) => (
                      <tr key={mv}>
                        <td className="py-2.5 pr-3 text-accent">{mv}</td>
                        <td className="py-2.5 px-3 text-right text-ink-secondary">{row.n}</td>
                        <td className="py-2.5 px-3 text-right text-ink-secondary">
                          {pct(row.class_accuracy)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-ink-secondary">
                          {row.mean_log_loss.toFixed(4)}
                        </td>
                        <td className="py-2.5 pl-3 text-right text-ink">
                          {pct(row.signal_hit_rate)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </SubTable>
            )}
          </>
        )}
      </section>

      {/* Saved Backtests */}
      <section className="card space-y-5 p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-display text-sm font-bold text-ink">Month 3 Backtest Reports</h2>
          {bts.length > 0 && (
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="control max-w-full rounded-full px-3.5 py-2 font-mono text-xs sm:max-w-xs"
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
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-surface-raised/65 px-4 py-3 text-xs">
              <span className="font-mono text-ink-secondary">
                {btDetail.model_name} • {btDetail.period_start} to {btDetail.period_end} •{" "}
                {btDetail.cost_model.name} ({btDetail.cost_model.round_trip_bps.toFixed(2)} bps RT)
              </span>
              <span className="font-semibold text-warn">{btDetail.verdict}</span>
            </div>

            <EquityCurveChart data={btDetail.equity_curve} />

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-hairline">
                  <tr>
                    <th className="th-cell pl-0">Strategy</th>
                    <th className="th-cell text-right">Total Ret</th>
                    <th className="th-cell text-right">CAGR</th>
                    <th className="th-cell text-right">
                      Sharpe
                      <InfoTip
                        label="Sharpe Ratio"
                        text="Return earned per unit of volatility. Higher is better; below 0 means returns lagged risk."
                      />
                    </th>
                    <th className="th-cell text-right">
                      Max DD
                      <InfoTip
                        label="Maximum Drawdown"
                        text="Largest peak-to-trough drop experienced during the backtest period."
                        align="right"
                      />
                    </th>
                    <th className="th-cell pr-0 text-right">Ending Cap.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline font-mono tabular">
                  {(
                    [
                      ["Net (after costs)", btDetail.strategies.net],
                      ["Gross (zero cost)", btDetail.strategies.gross],
                      ["Buy & Hold (eq. wt)", btDetail.strategies.buy_and_hold_eq_weight],
                      ["No-Trade (cash)", btDetail.strategies.no_trade_cash],
                    ] as const
                  ).map(([label, m]) => (
                    <tr key={label}>
                      <td className="py-2.5 pr-3 font-sans text-ink">{label}</td>
                      <td className="py-2.5 px-3 text-right text-ink">{pct(m.total_return)}</td>
                      <td className="py-2.5 px-3 text-right text-ink-secondary">{pct(m.cagr)}</td>
                      <td className="py-2.5 px-3 text-right text-ink-secondary">
                        {m.sharpe.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-down">{pct(m.max_drawdown)}</td>
                      <td className="py-2.5 pl-3 text-right text-ink">
                        {m.ending_capital.toLocaleString("en-IN")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <Kpi label="Trades" value={String(btDetail.summary.n_trades)} />
              <Kpi
                label="Cost drag"
                value={`${btDetail.summary.total_cost_drag_pct.toFixed(2)}%`}
                accent="text-down"
                tip="Total return lost to brokerage, STT, stamp duty, GST, and estimated slippage."
              />
              <Kpi label="Active days" value={`${btDetail.summary.active_days_pct.toFixed(1)}%`} />
              <Kpi
                label="Avg exposure"
                value={`${btDetail.summary.avg_exposure_pct.toFixed(1)}%`}
              />
              <Kpi label="Profit factor" value={btDetail.summary.profit_factor.toFixed(2)} />
            </div>

            {btDetail.regimes.length > 0 && (
              <SubTable title="Performance by Market Regime">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-hairline">
                    <tr>
                      <th className="th-cell pl-0">Regime</th>
                      <th className="th-cell text-right">Days</th>
                      <th className="th-cell text-right">Avg Exposure</th>
                      <th className="th-cell text-right">Net Return</th>
                      <th className="th-cell text-right">Net Sharpe</th>
                      <th className="th-cell pr-0 text-right">Buy &amp; Hold Return</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline font-mono tabular">
                    {btDetail.regimes.map((r) => (
                      <tr key={r.regime}>
                        <td className="py-2.5 pr-3 font-sans capitalize text-ink">{r.regime}</td>
                        <td className="py-2.5 px-3 text-right text-ink-secondary">{r.n_days}</td>
                        <td className="py-2.5 px-3 text-right text-ink-secondary">
                          {r.exposure_pct.toFixed(2)}%
                        </td>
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
              </SubTable>
            )}

            <p className="border-t border-hairline pt-3 text-[11px] text-ink-muted">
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

function Kpi({ label, value, accent = "text-ink", tip }: { label: string; value: string; accent?: string; tip?: string }) {
  return (
    <div className="rounded-2xl bg-surface-raised/65 px-4 py-3.5">
      <div className="inline-flex items-center text-[11px] font-medium text-ink-muted">
        <span>{label}</span>
        {tip && <InfoTip label={label} text={tip} align="left" />}
      </div>
      <div className={`mt-1 font-mono text-lg font-bold tabular ${accent}`}>{value}</div>
    </div>
  );
}

function SubTable({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-hairline pt-4">
      <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
        {title}
      </div>
      <div className="overflow-x-auto">{children}</div>
    </div>
  );
}
