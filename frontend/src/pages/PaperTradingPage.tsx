import { useCallback, useEffect, useState } from "react";
import { Lock, RefreshCw, RotateCcw, ShieldAlert, Wallet } from "lucide-react";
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
      <div className="mx-auto max-w-lg rounded-xl border border-slate-800 bg-slate-900/70 p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
          <Lock className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-white">Sign in for Paper Trading</h2>
        <p className="mt-2 text-xs text-slate-400">
          Simulated paper portfolios are authenticated and stored per account in Postgres (
          <code className="font-mono">mp_paper_*</code>) with realistic Indian brokerage, STT,
          stamp duty, GST, and slippage costs. No real broker orders are ever placed.
        </p>
        <button
          onClick={onOpenAuth}
          className="mt-5 cursor-pointer rounded-lg bg-sky-600 px-5 py-2 text-xs font-semibold text-white hover:bg-sky-500"
        >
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Wallet className="h-5 w-5 text-emerald-400" />
          <div>
            <h2 className="text-lg font-bold text-white">Paper-Trading Portfolio (Simulation)</h2>
            <p className="text-xs text-slate-400">
              Virtual cash only &bull; Long-only cash equity fills using Month 3 cost models
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={load}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
          <button
            onClick={handleReset}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-300 hover:bg-rose-500/20"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset ₹1L
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-950/20 px-3.5 py-2 text-xs text-amber-200">
        <ShieldAlert className="h-4 w-4 shrink-0 text-amber-400" />
        <span>
          <strong>Simulation Only:</strong> <code>real_orders_enabled: false</code>. No broker API
          or live order execution exists in this release.
        </span>
      </div>

      {error && <ErrorCard title="Paper trading error" message={error} />}
      {msg && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 font-mono text-xs text-emerald-300">
          {msg}
        </div>
      )}

      {loading && !portfolio ? (
        <LoadingCard label="Loading paper portfolio..." />
      ) : (
        portfolio && (
          <>
            {/* KPI strip */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {[
                { label: "Total Equity", value: fmtInr(portfolio.total_equity) },
                { label: "Virtual Cash", value: fmtInr(portfolio.cash_balance) },
                { label: "Realized P&L", value: fmtInr(portfolio.realized_pnl), colored: portfolio.realized_pnl },
                { label: "Unrealized P&L", value: fmtInr(portfolio.unrealized_pnl), colored: portfolio.unrealized_pnl },
                { label: "Costs Paid", value: fmtInr(portfolio.total_costs_paid) },
              ].map((k) => (
                <div key={k.label} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5">
                  <div className="text-[11px] uppercase tracking-wider text-slate-400">{k.label}</div>
                  <div
                    className={`mt-1 font-mono text-base font-bold ${
                      k.colored === undefined
                        ? "text-white"
                        : k.colored >= 0
                          ? "text-emerald-400"
                          : "text-rose-400"
                    }`}
                  >
                    {k.value}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid gap-5 lg:grid-cols-3">
              {/* Order Ticket */}
              <form
                onSubmit={submitOrder}
                className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4"
              >
                <h3 className="text-sm font-semibold text-white">Simulated Order Ticket</h3>
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-950 p-1">
                  {(["BUY", "SELL"] as const).map((s) => (
                    <button
                      type="button"
                      key={s}
                      onClick={() => setSide(s)}
                      className={`cursor-pointer rounded-md py-1.5 text-xs font-bold ${
                        side === s
                          ? s === "BUY"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-rose-500/20 text-rose-300"
                          : "text-slate-400"
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Symbol</label>
                  <select
                    value={symbol}
                    onChange={(e) => setSymbol(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-xs text-white"
                  >
                    {STARTER_SYMBOLS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">Quantity</label>
                    <input
                      type="number"
                      min={1}
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">
                      Price (optional)
                    </label>
                    <input
                      type="number"
                      step="0.05"
                      min={0}
                      placeholder="Auto quote"
                      value={priceOverride}
                      onChange={(e) => setPriceOverride(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-xs text-white placeholder-slate-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Cost Preset</label>
                  <select
                    value={costPreset}
                    onChange={(e) =>
                      setCostPreset(
                        e.target.value as "india_delivery" | "india_intraday" | "zero"
                      )
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-xs text-white"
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
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white placeholder-slate-500"
                />
                <button
                  type="submit"
                  className={`w-full cursor-pointer rounded-lg py-2 text-xs font-bold text-white ${
                    side === "BUY"
                      ? "bg-emerald-600 hover:bg-emerald-500"
                      : "bg-rose-600 hover:bg-rose-500"
                  }`}
                >
                  Place Simulated {side} Order
                </button>
              </form>

              {/* Positions */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 lg:col-span-2">
                <h3 className="mb-3 text-sm font-semibold text-white">
                  Open Positions ({portfolio.position_count})
                </h3>
                {portfolio.positions.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">
                    No open paper positions yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                        <tr>
                          <th className="py-2 pr-3">Symbol</th>
                          <th className="py-2 pr-3">Qty</th>
                          <th className="py-2 pr-3">Avg Cost</th>
                          <th className="py-2 pr-3">Mkt Price</th>
                          <th className="py-2 pr-3">Value</th>
                          <th className="py-2">Unrealized P&amp;L</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70 font-mono">
                        {portfolio.positions.map((p) => (
                          <tr key={p.symbol}>
                            <td className="py-2 pr-3 font-bold text-sky-300">{p.symbol}</td>
                            <td className="py-2 pr-3">{p.quantity}</td>
                            <td className="py-2 pr-3">{fmtInr(p.avg_cost)}</td>
                            <td className="py-2 pr-3">{fmtInr(p.market_price)}</td>
                            <td className="py-2 pr-3">{fmtInr(p.market_value)}</td>
                            <td
                              className={`py-2 ${
                                p.unrealized_pnl >= 0 ? "text-emerald-400" : "text-rose-400"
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
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <h3 className="mb-3 text-sm font-semibold text-white">
                Order Ledger ({orders.length})
              </h3>
              {orders.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">No simulated orders yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                      <tr>
                        <th className="py-2 pr-3">Order ID</th>
                        <th className="py-2 pr-3">Side</th>
                        <th className="py-2 pr-3">Symbol</th>
                        <th className="py-2 pr-3">Qty</th>
                        <th className="py-2 pr-3">Fill</th>
                        <th className="py-2 pr-3">Costs</th>
                        <th className="py-2 pr-3">Realized P&amp;L</th>
                        <th className="py-2">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70 font-mono">
                      {orders.map((o) => (
                        <tr key={o.order_id}>
                          <td className="py-2 pr-3 text-slate-400">{o.order_id}</td>
                          <td
                            className={`py-2 pr-3 font-bold ${
                              o.side === "BUY" ? "text-emerald-400" : "text-rose-400"
                            }`}
                          >
                            {o.side}
                          </td>
                          <td className="py-2 pr-3 text-white">{o.symbol}</td>
                          <td className="py-2 pr-3">{o.quantity}</td>
                          <td className="py-2 pr-3">{fmtInr(o.fill_price)}</td>
                          <td className="py-2 pr-3 text-amber-300">{fmtInr(o.costs_inr)}</td>
                          <td className="py-2 pr-3">
                            {o.side === "SELL" ? fmtInr(o.realized_pnl) : "—"}
                          </td>
                          <td className="py-2 text-slate-500">{o.created_at.slice(0, 19)}</td>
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
