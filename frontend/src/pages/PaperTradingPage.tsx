import { useCallback, useEffect, useState } from "react";
import { Lock, RefreshCw, RotateCcw } from "lucide-react";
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
      setError(err instanceof Error ? err.message : "Failed to load portfolio");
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
      <div className="card mx-auto max-w-md p-10 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
          <Lock className="h-5 w-5" />
        </div>
        <h1 className="mt-4 font-display text-xl font-bold text-ink">Practice trading</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
          Sign in to get ₹1,00,000 in virtual cash with realistic Indian brokerage and taxes. Zero real money involved.
        </p>
        <button onClick={onOpenAuth} className="btn-primary mt-6 px-6 py-2.5 text-sm">
          Sign in / Register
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
        `Filled ${res.order.side} ${res.order.quantity} ${res.order.symbol.replace(".NS", "")} @ ${fmtInr(res.order.fill_price)}`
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
      setMsg("Account reset to ₹1,00,000 virtual cash.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reset failed");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Paper Trading
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Virtual cash only · Realistic Indian fees included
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

      {error && <ErrorCard title="Order error" message={error} />}
      {msg && (
        <div className="rounded-2xl bg-up-soft px-4 py-2.5 text-xs font-semibold text-up">
          {msg}
        </div>
      )}

      {loading && !portfolio ? (
        <LoadingCard label="Loading portfolio…" />
      ) : (
        portfolio && (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[
                { label: "Total value", value: fmtInr(portfolio.total_equity) },
                { label: "Cash left", value: fmtInr(portfolio.cash_balance) },
                {
                  label: "Open P&L",
                  value: fmtInr(portfolio.unrealized_pnl),
                  colored: portfolio.unrealized_pnl,
                },
                {
                  label: "Closed P&L",
                  value: fmtInr(portfolio.realized_pnl),
                  colored: portfolio.realized_pnl,
                },
              ].map((k) => (
                <div key={k.label} className="card p-5">
                  <div className="text-xs font-medium text-ink-muted">{k.label}</div>
                  <div
                    className={`mt-1.5 font-display text-xl font-bold tabular ${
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
              <form onSubmit={submitOrder} className="card space-y-4 p-6 lg:col-span-4">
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
                      {s === "BUY" ? "Buy" : "Sell"}
                    </button>
                  ))}
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink-secondary">Stock</label>
                  <select
                    value={symbol}
                    onChange={(e) => setSymbol(e.target.value)}
                    className="control w-full px-3.5 py-2.5 font-medium"
                  >
                    {STARTER_SYMBOLS.map((s) => (
                      <option key={s} value={s}>
                        {s.replace(".NS", "")}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-ink-secondary">Qty</label>
                    <input
                      type="number"
                      min={1}
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      className="control w-full px-3.5 py-2.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-ink-secondary">
                      Price <span className="font-normal text-ink-muted">(opt)</span>
                    </label>
                    <input
                      type="number"
                      step="0.05"
                      min={0}
                      placeholder="Auto"
                      value={priceOverride}
                      onChange={(e) => setPriceOverride(e.target.value)}
                      className="control w-full px-3.5 py-2.5 font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink-secondary">Fees</label>
                  <select
                    value={costPreset}
                    onChange={(e) =>
                      setCostPreset(
                        e.target.value as "india_delivery" | "india_intraday" | "zero"
                      )
                    }
                    className="control w-full px-3.5 py-2.5"
                  >
                    <option value="india_delivery">India delivery (~0.32% RT)</option>
                    <option value="india_intraday">India intraday</option>
                    <option value="zero">Zero fees</option>
                  </select>
                </div>

                <input
                  type="text"
                  placeholder="Optional note…"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="control w-full px-3.5 py-2.5"
                />

                <button
                  type="submit"
                  className={`w-full cursor-pointer rounded-full py-2.5 text-sm font-semibold text-white transition active:scale-[0.98] ${
                    side === "BUY" ? "bg-up hover:opacity-90" : "bg-down hover:opacity-90"
                  }`}
                >
                  Place {side === "BUY" ? "buy" : "sell"} order
                </button>
              </form>

              <div className="card p-6 lg:col-span-8">
                <h2 className="mb-4 font-display text-base font-bold text-ink">
                  Holdings <span className="font-sans text-sm font-normal text-ink-muted">({portfolio.position_count})</span>
                </h2>
                {portfolio.positions.length === 0 ? (
                  <p className="py-12 text-center text-sm text-ink-muted">
                    No open positions yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-hairline">
                        <tr>
                          <th className="th-cell pl-0">Stock</th>
                          <th className="th-cell text-right">Qty</th>
                          <th className="th-cell text-right">Avg</th>
                          <th className="th-cell text-right">Now</th>
                          <th className="th-cell pr-0 text-right">P&amp;L</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-hairline">
                        {portfolio.positions.map((p) => (
                          <tr key={p.symbol}>
                            <td className="py-3.5 pr-3 text-sm font-semibold text-ink">
                              {p.symbol.replace(".NS", "")}
                            </td>
                            <td className="py-3.5 px-3 text-right font-mono text-ink-secondary tabular">
                              {p.quantity}
                            </td>
                            <td className="py-3.5 px-3 text-right font-mono text-ink-secondary tabular">
                              {fmtInr(p.avg_cost)}
                            </td>
                            <td className="py-3.5 px-3 text-right font-mono text-ink tabular">
                              {fmtInr(p.market_price)}
                            </td>
                            <td
                              className={`py-3.5 pl-3 text-right font-mono font-semibold tabular ${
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

            {orders.length > 0 && (
              <div className="card p-6">
                <h2 className="mb-4 font-display text-base font-bold text-ink">Recent orders</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-hairline">
                      <tr>
                        <th className="th-cell pl-0">Side</th>
                        <th className="th-cell">Stock</th>
                        <th className="th-cell text-right">Qty</th>
                        <th className="th-cell text-right">Fill</th>
                        <th className="th-cell text-right">Fees</th>
                        <th className="th-cell pr-0 text-right">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline">
                      {orders.map((o) => (
                        <tr key={o.order_id}>
                          <td className="py-3 pr-3">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                o.side === "BUY" ? "bg-up-soft text-up" : "bg-down-soft text-down"
                              }`}
                            >
                              {o.side}
                            </span>
                          </td>
                          <td className="py-3 px-3 font-semibold text-ink">
                            {o.symbol.replace(".NS", "")}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-ink-secondary tabular">
                            {o.quantity}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-ink tabular">
                            {fmtInr(o.fill_price)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-ink-muted tabular">
                            {fmtInr(o.costs_inr)}
                          </td>
                          <td className="py-3 pl-3 text-right font-mono text-[11px] text-ink-muted whitespace-nowrap">
                            {o.created_at.slice(0, 16).replace("T", " ")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )
      )}
    </div>
  );
}
