import { useCallback, useEffect, useState } from "react";
import { Lock, RefreshCw, RotateCcw, ShieldAlert } from "lucide-react";
import { m6Api } from "../api/m6Client";
import type { PaperOrder, PaperPortfolioResponse } from "../types/m6";
import { ErrorCard, LoadingCard } from "../components/StatusBanner";

const STARTER_SYMBOLS = [
  "RELIANCE.NS",
  "HDFCBANK.NS",
  "INFY.NS",
  "TCS.NS",
  "ICICIBANK.NS",
  "SBIN.NS",
  "ITC.NS",
  "LT.NS",
  "SUNPHARMA.NS",
  "MARUTI.NS",
];

function fmtInr(v: number) {
  return `₹${v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function PaperTradingPage({
  token,
  isAuthenticated,
  onOpenAuth,
}: {
  token: string | null;
  isAuthenticated: boolean;
  onOpenAuth: () => void;
}) {
  const [portfolio, setPortfolio] = useState<PaperPortfolioResponse | null>(null);
  const [orders, setOrders] = useState<PaperOrder[]>([]);
  const [symbol, setSymbol] = useState("RELIANCE.NS");
  const [side, setSide] = useState<"BUY" | "SELL">("BUY");
  const [quantity, setQuantity] = useState("5");
  const [priceOverride, setPriceOverride] = useState("");
  const [costPreset, setCostPreset] = useState<"india_delivery" | "india_intraday" | "zero">(
    "india_delivery"
  );
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [pf, ord] = await Promise.all([m6Api.portfolio(token), m6Api.orders(token)]);
      setPortfolio(pf);
      setOrders(ord.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load paper portfolio");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (isAuthenticated && token) {
      void load();
    }
  }, [isAuthenticated, token, load]);

  if (!isAuthenticated || !token) {
    return (
      <div className="card mx-auto max-w-lg p-10 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
          <Lock className="h-5 w-5" />
        </div>
        <h2 className="mt-4 font-display text-lg font-bold text-ink">Sign in for Paper Trading</h2>
        <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
          Simulated paper portfolios are authenticated and stored per account in Postgres (
          <code className="font-mono">mp_paper_*</code>) with realistic Indian brokerage, STT,
          stamp duty, GST, and slippage costs. No real broker orders are ever placed.
        </p>
        <button onClick={onOpenAuth} className="btn-primary mt-6 px-5 py-2.5">
          Sign In / Register
        </button>
      </div>
    );
  }

  const submitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMsg(null);
    try {
      const qty = Math.max(1, parseInt(quantity, 10) || 1);
      const px = priceOverride.trim() ? Number(priceOverride) : undefined;
      const res = await m6Api.placeOrder(token, {
        symbol,
        side,
        quantity: qty,
        price: px,
        cost_preset: costPreset,
        note,
      });
      setPortfolio(res.portfolio);
      setOrders((prev) => [res.order, ...prev]);
      setMsg(
        `Filled ${res.order.side} ${res.order.quantity} ${res.order.symbol} @ ${fmtInr(res.order.fill_price)} (costs ${fmtInr(res.order.costs_inr)}, source: ${res.price_source})`
      );
      setNote("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Order rejected");
    }
  };

  const handleReset = async () => {
    setError(null);
    setMsg(null);
    try {
      const pf = await m6Api.resetPaper(token, 100000);
      setPortfolio(pf);
      setOrders([]);
      setMsg("Paper account reset to ₹1,00,000.00 virtual cash.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reset failed");
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Paper-Trading Portfolio (Simulation)
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Virtual cash only &bull; Long-only cash equity fills using Month 3 cost models
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={load} className="btn-secondary">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
          <button
            onClick={handleReset}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-down-soft px-3.5 py-2 text-xs font-semibold text-down transition hover:opacity-85"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset ₹1L
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-2xl bg-warn-soft px-4 py-2.5 text-xs text-warn">
        <ShieldAlert className="h-4 w-4 shrink-0" />
        <span>
          <strong>Simulation Only:</strong> <code className="font-mono">real_orders_enabled: false</code>. No broker API
          or live order execution exists in this release.
        </span>
      </div>

      {error && <ErrorCard title="Paper trading error" message={error} />}
      {msg && (
        <div className="rounded-2xl bg-up-soft px-4 py-2.5 font-mono text-xs text-up">{msg}</div>
      )}

      {loading && !portfolio ? (
        <LoadingCard label="Loading paper portfolio..." />
      ) : (
        portfolio && (
          <>
            {/* KPI strip */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              {[
                { label: "Total Equity", value: fmtInr(portfolio.total_equity) },
                { label: "Virtual Cash", value: fmtInr(portfolio.cash_balance) },
                { label: "Realized P&L", value: fmtInr(portfolio.realized_pnl), colored: portfolio.realized_pnl },
                { label: "Unrealized P&L", value: fmtInr(portfolio.unrealized_pnl), colored: portfolio.unrealized_pnl },
                { label: "Costs Paid", value: fmtInr(portfolio.total_costs_paid) },
              ].map((k) => (
                <div key={k.label} className="card p-4">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                    {k.label}
                  </div>
                  <div
                    className={`mt-1.5 font-mono text-base font-bold tabular ${
                      k.colored === undefined
                        ? "text-ink"
                        : k.colored >= 0
                          ? "text-up"
                          : "text-down"
                    }`}
                  >
                    {k.value}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid gap-6 lg:grid-cols-12">
              {/* Order Ticket */}
              <form onSubmit={submitOrder} className="card space-y-4 p-6 lg:col-span-4">
                <h3 className="font-display text-sm font-bold text-ink">Simulated Order Ticket</h3>
                <div className="grid grid-cols-2 gap-1 rounded-full bg-surface-raised p-1">
                  {(["BUY", "SELL"] as const).map((s) => (
                    <button
                      type="button"
                      key={s}
                      onClick={() => setSide(s)}
                      className={`cursor-pointer rounded-full py-2 text-xs font-bold transition ${
                        side === s
                          ? s === "BUY"
                            ? "bg-up text-white shadow-xs"
                            : "bg-down text-white shadow-xs"
                          : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink-secondary">Symbol</label>
                  <select
                    value={symbol}
                    onChange={(e) => setSymbol(e.target.value)}
                    className="control w-full px-3.5 py-2 font-mono text-xs"
                  >
                    {STARTER_SYMBOLS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-ink-secondary">Quantity</label>
                    <input
                      type="number"
                      min={1}
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      className="control w-full px-3.5 py-2 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-ink-secondary">
                      Price (optional)
                    </label>
                    <input
                      type="number"
                      step="0.05"
                      min={0}
                      placeholder="Auto quote"
                      value={priceOverride}
                      onChange={(e) => setPriceOverride(e.target.value)}
                      className="control w-full px-3.5 py-2 font-mono text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink-secondary">Cost Preset</label>
                  <select
                    value={costPreset}
                    onChange={(e) =>
                      setCostPreset(
                        e.target.value as "india_delivery" | "india_intraday" | "zero"
                      )
                    }
                    className="control w-full px-3.5 py-2 font-mono text-xs"
                  >
                    <option value="india_delivery">india_delivery (~32.2 bps RT)</option>
                    <option value="india_intraday">india_intraday</option>
                    <option value="zero">zero (gross)</option>
                  </select>
                </div>

                <input
                  type="text"
                  placeholder="Optional trade thesis / note..."
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="control w-full px-3.5 py-2 text-xs"
                />

                <button
                  type="submit"
                  className={`w-full cursor-pointer rounded-full py-2.5 text-xs font-bold text-white transition active:scale-[0.98] ${
                    side === "BUY" ? "bg-up hover:opacity-90" : "bg-down hover:opacity-90"
                  }`}
                >
                  Place Simulated {side} Order
                </button>
              </form>

              {/* Positions */}
              <div className="card p-6 lg:col-span-8">
                <h3 className="mb-4 font-display text-sm font-bold text-ink">
                  Open Positions ({portfolio.position_count})
                </h3>
                {portfolio.positions.length === 0 ? (
                  <p className="py-12 text-center text-xs text-ink-muted">
                    No open paper positions yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-hairline">
                        <tr>
                          <th className="th-cell pl-0">Symbol</th>
                          <th className="th-cell">Qty</th>
                          <th className="th-cell">Avg Cost</th>
                          <th className="th-cell">Mkt Price</th>
                          <th className="th-cell">Value</th>
                          <th className="th-cell pr-0">Unrealized P&amp;L</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-hairline font-mono tabular">
                        {portfolio.positions.map((p) => (
                          <tr key={p.symbol}>
                            <td className="py-3 pr-3 font-bold text-accent">{p.symbol}</td>
                            <td className="py-3 px-3 text-ink-secondary">{p.quantity}</td>
                            <td className="py-3 px-3 text-ink-secondary">{fmtInr(p.avg_cost)}</td>
                            <td className="py-3 px-3 text-ink">{fmtInr(p.market_price)}</td>
                            <td className="py-3 px-3 text-ink-secondary">{fmtInr(p.market_value)}</td>
                            <td
                              className={`py-3 pl-3 font-semibold ${
                                p.unrealized_pnl >= 0 ? "text-up" : "text-down"
                              }`}
                            >
                              {fmtInr(p.unrealized_pnl)} ({p.unrealized_pnl_pct}%)
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* Order History */}
            <div className="card p-6">
              <h3 className="mb-4 font-display text-sm font-bold text-ink">
                Order Ledger ({orders.length})
              </h3>
              {orders.length === 0 ? (
                <p className="py-8 text-center text-xs text-ink-muted">No simulated orders yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-hairline">
                      <tr>
                        <th className="th-cell pl-0">Order ID</th>
                        <th className="th-cell">Side</th>
                        <th className="th-cell">Symbol</th>
                        <th className="th-cell">Qty</th>
                        <th className="th-cell">Fill</th>
                        <th className="th-cell">Costs</th>
                        <th className="th-cell">Realized P&amp;L</th>
                        <th className="th-cell pr-0">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline font-mono tabular">
                      {orders.map((o) => (
                        <tr key={o.order_id}>
                          <td className="py-3 pr-3 text-ink-muted">{o.order_id}</td>
                          <td className="py-3 px-3">
                            <span
                              className={`rounded-full px-2 py-0.5 font-sans text-[10px] font-bold ${
                                o.side === "BUY" ? "bg-up-soft text-up" : "bg-down-soft text-down"
                              }`}
                            >
                              {o.side}
                            </span>
                          </td>
                          <td className="py-3 px-3 font-semibold text-ink">{o.symbol}</td>
                          <td className="py-3 px-3 text-ink-secondary">{o.quantity}</td>
                          <td className="py-3 px-3 text-ink">{fmtInr(o.fill_price)}</td>
                          <td className="py-3 px-3 text-warn">{fmtInr(o.costs_inr)}</td>
                          <td className="py-3 px-3 text-ink-secondary">
                            {o.side === "SELL" ? fmtInr(o.realized_pnl) : "—"}
                          </td>
                          <td className="py-3 pl-3 text-ink-muted whitespace-nowrap">
                            {o.created_at.slice(0, 19)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )
      )}
    </div>
  );
}
