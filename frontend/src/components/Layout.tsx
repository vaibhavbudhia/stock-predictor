import type { ReactNode } from "react";
import {
  Activity,
  BarChart3,
  Database,
  Globe,
  History,
  LineChart,
  LogIn,
  LogOut,
  Radio,
  ShieldAlert,
  ShieldCheck,
  User,
  Wallet,
} from "lucide-react";
import type { HealthResponse } from "../types/api";
import type { StreamStatus } from "../hooks/useLiveStream";
import type { AuthUser } from "../types/m5";
import { TabGuide } from "./TabGuide";

export type NavTab =
  | "multi"
  | "scanner"
  | "stock"
  | "live"
  | "universe"
  | "paper"
  | "log"
  | "performance"
  | "data"
  | "ops";

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof Activity }> = [
  { id: "multi", label: "Nifty 500 Live", icon: Activity },
  { id: "scanner", label: "Scanner", icon: Activity },
  { id: "stock", label: "Stock & XAI", icon: LineChart },
  { id: "live", label: "Live & Alerts", icon: Radio },
  { id: "universe", label: "Universe", icon: Globe },
  { id: "paper", label: "Paper Trade", icon: Wallet },
  { id: "log", label: "Prediction Log", icon: History },
  { id: "performance", label: "Performance & Backtests", icon: BarChart3 },
  { id: "data", label: "Data & Models", icon: Database },
  { id: "ops", label: "Ops & Beta", icon: ShieldCheck },
];

export function Layout({
  activeTab,
  onNavigate,
  health,
  streamStatus,
  unreadAlerts = 0,
  user,
  onOpenAuth,
  onLogout,
  children,
}: {
  activeTab: NavTab;
  onNavigate: (tab: NavTab) => void;
  health: HealthResponse | null;
  streamStatus: StreamStatus;
  unreadAlerts?: number;
  user: AuthUser | null;
  onOpenAuth: () => void;
  onLogout: () => void;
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
                Research &amp; decision-support • Helps you study stocks. Not buy or sell advice.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                streamStatus === "live"
                  ? "border-sky-500/40 bg-sky-500/10 text-sky-300"
                  : "border-slate-700 bg-slate-900 text-slate-400"
              }`}
              title="WebSocket stream status (/ws/stream)"
            >
              <Radio className="h-3 w-3" />
              WS {streamStatus}
            </span>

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

            {user ? (
              <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-xs text-slate-200">
                <User className="h-3 w-3 text-sky-400" />
                <span>{user.display_name}</span>
                <button
                  onClick={onLogout}
                  className="ml-1 cursor-pointer text-slate-400 hover:text-rose-300"
                  title="Sign out"
                >
                  <LogOut className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <button
                onClick={onOpenAuth}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-sky-500/40 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-300 hover:bg-sky-500/20"
              >
                <LogIn className="h-3 w-3" /> Sign In
              </button>
            )}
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
                {id === "live" && unreadAlerts > 0 && (
                  <span className="ml-0.5 rounded-full bg-rose-500 px-1.5 py-0.2 font-mono text-[10px] font-bold text-white">
                    {unreadAlerts}
                  </span>
                )}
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

      <main className="mx-auto max-w-7xl px-5 py-6">
        <TabGuide tab={activeTab} />
        {children}
      </main>
    </div>
  );
}
