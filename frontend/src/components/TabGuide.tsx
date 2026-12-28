import { Lightbulb, X } from "lucide-react";
import type { NavTab } from "./Layout";

/** Plain-language help toggled from the header: [what you see, how it works, what to do]. */
const GUIDE: Record<NavTab, [string, string, string]> = {
  multi: [
    "A quick look at where each stock might go over the next 5 minutes, 15 minutes, hour and day.",
    "The model compares recent price and trading activity with past patterns. Each bar shows probabilities: red for down, grey for sideways, green for up.",
    "Search a stock, toggle big-move alerts, or click any ticker for the full explanation.",
  ],
  scanner: [
    "The scored universe side by side, so you can compare symbols quickly.",
    "The Opportunity Score only orders the list — it is not the probability of making money.",
    "Pick a timeframe, refine filters, and click a stock symbol to inspect it.",
  ],
  stock: [
    "A focused view of one stock's calibrated forecast.",
    "Shows directional probabilities and which recent features pushed the model's answer up or down.",
    "Switch timeframes above to see whether the short- and long-term pictures agree.",
  ],
  live: [
    "Recent quotes, intraday preview, alerts and background jobs.",
    "Prices come from a free source and can arrive delayed. Check the badge beside each quote.",
    "Use this to monitor names you follow, not to time live orders.",
  ],
  universe: [
    "The registry of Nifty 50 symbols available to browse.",
    "Starring a stock adds it to your watchlist (saved in Postgres when signed in).",
    "Click any symbol to open its forecast and explainability view.",
  ],
  paper: [
    "A risk-free practice portfolio using virtual cash.",
    "Orders simulate realistic Indian brokerage, STT, stamp duty, GST and slippage — no real orders are ever placed.",
    "Sign in to test ideas and track realized vs unrealized P&L.",
  ],
  log: [
    "An append-only diary of past daily predictions.",
    "Every forecast is saved before the outcome is known, then matched against what actually happened.",
    "Use this to audit how often signals were right over time.",
  ],
  performance: [
    "How the daily method performed across historical walk-forward replays.",
    "Includes Indian trading costs and compares against buy-and-hold and cash.",
    "Past simulated results do not guarantee future performance.",
  ],
  data: [
    "Health and freshness of the stored price history and model bundles.",
    "Stale prices mean forecasts may be outdated or paused.",
    "Check here if a symbol stops updating.",
  ],
  ops: [
    "Operational health, latency, drift checks and beta readiness criteria.",
    "Primarily for monitoring and development.",
    "You can skip this view if you only want stock research.",
  ],
};

export function TabGuide({ tab, onClose }: { tab: NavTab; onClose?: () => void }) {
  const [what, how, todo] = GUIDE[tab];
  return (
    <aside className="mb-6 flex items-start gap-3 rounded-2xl border border-accent/20 bg-accent-soft/60 px-4 py-3.5 text-[13px] leading-relaxed text-ink-secondary">
      <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-medium text-ink">{what}</p>
        <p className="text-xs text-ink-secondary">{how}</p>
        <p className="text-xs text-accent">{todo}</p>
      </div>
      {onClose && (
        <button
          onClick={onClose}
          className="cursor-pointer rounded-md p-1 text-ink-muted hover:bg-white/5 hover:text-ink"
          aria-label="Hide guide"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </aside>
  );
}
