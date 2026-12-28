import { useEffect, useState, type ReactNode } from "react";
import {
  Activity,
  BarChart3,
  Database,
  Globe,
  HelpCircle,
  History,
  Layers,
  LineChart,
  LogIn,
  LogOut,
  Menu,
  Radar,
  Radio,
  ShieldCheck,
  User,
  Wallet,
  X,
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

type NavItem = { id: NavTab; label: string; icon: typeof Activity };

const NAV_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: "Markets",
    items: [
      { id: "multi", label: "Nifty 500", icon: Layers },
      { id: "scanner", label: "Scanner", icon: Radar },
      { id: "stock", label: "Stock & XAI", icon: LineChart },
      { id: "live", label: "Live & Alerts", icon: Radio },
      { id: "universe", label: "Universe", icon: Globe },
    ],
  },
  {
    title: "Practice & History",
    items: [
      { id: "paper", label: "Paper Trade", icon: Wallet },
      { id: "log", label: "Prediction Log", icon: History },
      { id: "performance", label: "Backtests", icon: BarChart3 },
    ],
  },
  {
    title: "System",
    items: [
      { id: "data", label: "Data & Models", icon: Database },
      { id: "ops", label: "Ops & Beta", icon: ShieldCheck },
    ],
  },
];

const TAB_META: Record<NavTab, { title: string; subtitle: string }> = {
  multi: { title: "Nifty 500 Signals", subtitle: "Multi-timeframe outlook across the index" },
  scanner: { title: "Market Scanner", subtitle: "Ranked universe with calibrated probabilities" },
  stock: { title: "Stock & Explainability", subtitle: "Forecast breakdown and feature drivers" },
  live: { title: "Live & Alerts", subtitle: "Real-time stream, intraday preview & job runner" },
  universe: { title: "Universe Registry", subtitle: "Browse Nifty 50 symbols and watchlists" },
  paper: { title: "Paper Trading", subtitle: "Risk-free virtual portfolio with Indian costs" },
  log: { title: "Prediction Log", subtitle: "Append-only daily forecast diary" },
  performance: { title: "Performance & Backtests", subtitle: "Live scorecard & walk-forward replays" },
  data: { title: "Data & Models", subtitle: "Freshness status and saved model registry" },
  ops: { title: "Ops & Readiness", subtitle: "Telemetry, drift checks & beta checklist" },
};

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
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  const dbOk = health?.database_status === "ok";
  const dbShort = !health ? "Offline" : dbOk ? `${health.models_available} model${health.models_available === 1 ? "" : "s"}` : "DB issue";
  const meta = TAB_META[activeTab];

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  // Collapse guide cleanly when switching tabs
  useEffect(() => {
    setShowGuide(false);
  }, [activeTab]);

  const handleSelect = (tab: NavTab) => {
    onNavigate(tab);
    setDrawerOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <div className="flex h-16 shrink-0 items-center justify-between px-5">
        <button
          onClick={() => handleSelect("multi")}
          className="flex cursor-pointer items-center gap-2.5 text-left"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent-soft text-accent ring-1 ring-accent/25">
            <Activity className="h-4 w-4" />
          </div>
          <div>
            <div className="text-[14px] font-semibold tracking-tight text-ink">MarketPulse</div>
            <div className="text-[10px] font-medium tracking-wide text-ink-muted">
              EQUITY RESEARCH
            </div>
          </div>
        </button>
        <button
          onClick={() => setDrawerOpen(false)}
          className="cursor-pointer rounded-lg p-1.5 text-ink-muted hover:bg-white/5 hover:text-ink lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Nav Groups */}
      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-3" aria-label="Primary navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.title}>
            <div className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-muted/80">
              {group.title}
            </div>
            <div className="space-y-0.5">
              {group.items.map(({ id, label, icon: Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    onClick={() => handleSelect(id)}
                    aria-current={active ? "page" : undefined}
                    className={`group flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium transition ${
                      active
                        ? "bg-accent-soft text-ink shadow-[inset_0_0_0_1px_rgba(96,165,250,0.22)]"
                        : "text-ink-secondary hover:bg-white/[0.04] hover:text-ink"
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 transition ${
                        active ? "text-accent" : "text-ink-muted group-hover:text-ink-secondary"
                      }`}
                    />
                    <span className="truncate">{label}</span>
                    {id === "live" && unreadAlerts > 0 && (
                      <span className="ml-auto rounded-full bg-down px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none text-slate-950">
                        {unreadAlerts}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom status + account */}
      <div className="shrink-0 space-y-3 border-t border-hairline p-3.5">
        <div className="grid grid-cols-2 gap-1.5">
          <div
            className="flex items-center gap-1.5 rounded-lg bg-white/[0.03] px-2.5 py-1.5 text-[11px] text-ink-secondary"
            title={
              !health
                ? "API offline"
                : dbOk
                  ? `Database connected • ${health.models_available} model(s)`
                  : `Database: ${health.database_status}`
            }
          >
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                dbOk ? "bg-up" : "bg-down"
              }`}
            />
            <span className="truncate">{dbShort}</span>
          </div>
          <div
            className="flex items-center gap-1.5 rounded-lg bg-white/[0.03] px-2.5 py-1.5 text-[11px] text-ink-secondary"
            title={`WebSocket stream: ${streamStatus}`}
          >
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                streamStatus === "live" ? "bg-accent" : "bg-ink-muted"
              }`}
            />
            <span className="truncate capitalize">WS {streamStatus}</span>
          </div>
        </div>

        {user ? (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.035] px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
                <User className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-medium text-ink">{user.display_name}</div>
                <div className="truncate text-[10px] text-ink-muted">{user.email}</div>
              </div>
            </div>
            <button
              onClick={onLogout}
              className="cursor-pointer rounded-lg p-1.5 text-ink-muted transition hover:bg-down-soft hover:text-down"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <button
            onClick={() => {
              setDrawerOpen(false);
              onOpenAuth();
            }}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-hairline-strong bg-white/[0.035] px-3 py-2 text-xs font-medium text-ink transition hover:bg-white/[0.07]"
          >
            <LogIn className="h-3.5 w-3.5 text-accent" />
            Sign in / Register
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Desktop Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-hairline bg-surface/95 lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 w-68 max-w-[85vw] border-r border-hairline-strong bg-surface shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-h-screen flex-col lg:pl-60">
        {/* Slim Sticky Header */}
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-hairline bg-canvas/85 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              onClick={() => setDrawerOpen(true)}
              className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-hairline bg-surface text-ink-secondary hover:text-ink lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-[15px] font-semibold tracking-tight text-ink sm:text-base">
                {meta.title}
              </h1>
              <p className="hidden truncate text-xs text-ink-muted sm:block">{meta.subtitle}</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* Quick status dot on smaller screens */}
            <span
              className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.04] px-2.5 py-1 text-[11px] text-ink-secondary lg:hidden"
              title={dbOk ? "API & DB connected" : "API offline"}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${dbOk ? "bg-up" : "bg-down"}`} />
              <span className="hidden sm:inline">{dbOk ? "Online" : "Offline"}</span>
            </span>

            <button
              onClick={() => setShowGuide((v) => !v)}
              aria-expanded={showGuide}
              className={`btn-ghost ${showGuide ? "bg-accent-soft text-accent" : ""}`}
            >
              <HelpCircle className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Guide</span>
            </button>

            {!user && (
              <button onClick={onOpenAuth} className="btn-secondary lg:hidden">
                <LogIn className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign in</span>
              </button>
            )}
          </div>
        </header>

        {/* Scrollable Content */}
        <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
          {showGuide && <TabGuide tab={activeTab} onClose={() => setShowGuide(false)} />}
          {children}
        </main>

        {/* Quiet Research Disclosure Footer */}
        <footer className="mt-auto border-t border-hairline px-4 py-4 sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-[1320px] flex-col gap-1 text-[11px] leading-relaxed text-ink-muted sm:flex-row sm:items-center sm:justify-between">
            <span>
              <strong className="font-medium text-ink-secondary">Research only:</strong> Statistical
              estimates from free delayed data (yfinance) — not investment advice or SEBI-registered
              recommendations.
            </span>
            <span className="shrink-0">Opportunity Score ≠ probability of profit</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
