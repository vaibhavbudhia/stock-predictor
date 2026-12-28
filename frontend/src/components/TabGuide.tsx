import { Lightbulb, X } from "lucide-react";
import type { NavTab } from "./Layout";

const GUIDE: Record<NavTab, [string, string, string]> = {
  multi: [
    "Where each Nifty 500 stock may move over 5m, 15m, 1h and 1d.",
    "Signals compare recent price and volume patterns against history. Click any stock for the full breakdown.",
    "Search a ticker or filter to stocks flagged for a potential big move.",
  ],
  scanner: [
    "Compare scored stocks side by side.",
    "Opportunity Score orders the list — it is not the probability of profit.",
    "Pick a timeframe or click a stock to inspect its forecast.",
  ],
  stock: [
    "A focused deep dive on one stock.",
    "See directional probabilities and which features pushed the model's call.",
    "Switch timeframes to check if short and daily views agree.",
  ],
  live: [
    "Recent quotes, intraday preview, alerts and background jobs.",
    "Free quotes can arrive delayed — check the status label beside each price.",
    "Use this to follow names, not to time live orders.",
  ],
  universe: [
    "Browse the Nifty 50 symbol registry.",
    "Star any symbol to save it to your watchlist.",
    "Click a ticker to open its forecast.",
  ],
  paper: [
    "Practice trading with ₹1,00,000 in virtual cash.",
    "Models realistic Indian brokerage, STT, stamp duty, GST and slippage.",
    "No real orders are ever placed.",
  ],
  log: [
    "Append-only history of past daily predictions.",
    "Every call is saved before the outcome is known, then matched with reality.",
    "Use it to audit real hit rates.",
  ],
  performance: [
    "How the daily model performed in cost-aware historical replays.",
    "Compares net performance against buy-and-hold and cash.",
    "Past results do not guarantee future ones.",
  ],
  data: [
    "Check whether price history and models are up to date.",
    "Stale prices pause or degrade forecasts.",
    "Look here if data stops refreshing.",
  ],
  ops: [
    "API latency, model drift checks and launch readiness.",
    "Intended for monitoring and development.",
    "Optional for stock research.",
  ],
};

export function TabGuide({ tab, onClose }: { tab: NavTab; onClose?: () => void }) {
  const [what, how, todo] = GUIDE[tab];
  return (
    <aside className="mb-6 flex items-start gap-3 rounded-2xl bg-accent-soft px-4 py-3.5 text-xs leading-relaxed text-ink-secondary">
      <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="font-semibold text-ink">{what}</p>
        <p>{how}</p>
        <p className="text-accent">{todo}</p>
      </div>
      {onClose && (
        <button
          onClick={onClose}
          className="cursor-pointer rounded-full p-1 text-ink-muted hover:text-ink"
          aria-label="Hide guide"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </aside>
  );
}
