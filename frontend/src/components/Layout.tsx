import type { ReactNode } from "react";
import { Activity, BarChart3, Database, History, LineChart, ShieldAlert } from "lucide-react";
import type { HealthResponse } from "../types/api";

export type NavTab = "scanner" | "stock" | "log" | "performance" | "data";

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof Activity }> = [
  { id: "scanner", label: "Scanner", icon: Activity },
  { id: "stock", label: "Stock & XAI", icon: LineChart },
  { id: "log", label: "Prediction Log", icon: History },
  { id: "performance", label: "Performance & Backtests", icon: BarChart3 },
  { id: "data", label: "Data & Models", icon: Database },
];

export function Layout({
  activeTab,
  onNavigate,
  health,
  children,
}: {
  activeTab: NavTab;
  onNavigate: (tab: NavTab) => void;
  health: HealthResponse | null;
  children: ReactNode;
}) {
  const dbOk = health?.database_status === "ok";
  const dbLabel = !health
    ? "API offline"
    : dbOk
      ? `DB connected • ${health.models_available} model(s)`
      : `DB ${health.database_status}`;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-20 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400 ring-1 ring-sky-500/40">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-white">MarketPulse AI</h1>
              <p className="text-[11px] text-slate-400">
                Research &amp; decision-support • Month 4 Dashboard
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                dbOk
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : "border-rose-500/40 bg-rose-500/10 text-rose-300"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${dbOk ? "bg-emerald-400" : "bg-rose-400"}`}
              />
              {dbLabel}
            </span>
          </div>
        </div>

        <nav className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-5 pb-2">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                onClick={() => onNavigate(id)}
                className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-medium transition ${
                  active
                    ? "bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/40"
                    : "text-slate-400 hover:bg-slate-800/70 hover:text-slate-200"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            );
          })}
        </nav>
      </header>

      <div className="border-b border-amber-500/20 bg-amber-950/25">
        <div className="mx-auto flex max-w-7xl items-center gap-2 px-5 py-2 text-[11px] text-amber-200/90">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-400" />
          <span>
            <strong>AI &amp; Research Disclosure:</strong> Statistical estimates only — not investment
            advice or SEBI-registered recommendations. Uses free learning data (yfinance);
            Opportunity Score is a prioritisation measure, not a probability of profit.
          </span>
        </div>
      </div>

      <main className="mx-auto max-w-7xl px-5 py-6">{children}</main>
    </div>
  );
}
