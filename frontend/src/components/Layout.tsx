import { useEffect, useState, type ReactNode } from "react";
import {
  Activity,
  BarChart3,
  Database,
  Globe,
  HelpCircle,
  History,
  LineChart,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Sun,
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

function useTheme() {
  const [dark, setDark] = useState(() => {
    try {
      return document.documentElement.classList.contains("dark");
    } catch {
      return false;
    }
  });

  const toggle = () => {
    setDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("dark", next);
      try {
        localStorage.setItem("mp-theme", next ? "dark" : "light");
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  return { dark, toggle };
}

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
  const [showGuide, setShowGuide] = useState(true);
  const { dark, toggle: toggleTheme } = useTheme();

  const dbOk = health?.database_status === "ok";
  const dbLabel = !health
    ? "API offline"
    : dbOk
      ? `DB connected • ${health.models_available} model(s)`
      : `DB ${health.database_status}`;

  useEffect(() => {
    setDrawerOpen(false);
  }, [activeTab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const pick = (id: NavTab) => {
    onNavigate(id);
    setDrawerOpen(false);
  };

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      {/* Fresh Top Header — ALL 10 tabs visible with zero "More" menu */}
      <header className="sticky top-0 z-30 border-b border-hairline bg-surface/90 backdrop-blur-xl">
        {/* Top Brand + Status Row */}
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              onClick={() => setDrawerOpen(true)}
              className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink-secondary hover:bg-surface-raised hover:text-ink lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <button
              onClick={() => pick("multi")}
              className="flex min-w-0 cursor-pointer items-center gap-2.5 text-left"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-ink shadow-xs">
                <Activity className="h-4 w-4" strokeWidth={2.5} />
              </div>
              <div className="min-w-0">
                <div className="truncate font-display text-[15px] font-bold tracking-tight text-ink">
                  MarketPulse AI
                </div>
                <p className="hidden truncate text-[11px] text-ink-muted sm:block">
                  Research &amp; decision-support • Helps you study stocks. Not buy or sell advice.
                </p>
              </div>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <span
              className={`hidden items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium md:inline-flex ${
                streamStatus === "live"
                  ? "bg-accent-soft text-accent"
                  : "bg-surface-raised text-ink-muted"
              }`}
              title="WebSocket stream status (/ws/stream)"
            >
              <Radio className="h-3 w-3" />
              WS {streamStatus}
            </span>

            <span
              className={`hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium sm:inline-flex ${
                dbOk ? "bg-up-soft text-up" : "bg-down-soft text-down"
              }`}
              title={dbLabel}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${dbOk ? "bg-up" : "bg-down"}`} />
              <span>{dbLabel}</span>
            </span>

            <button
              onClick={() => setShowGuide((v) => !v)}
              aria-label={showGuide ? "Hide page guide" : "Show page guide"}
              title={showGuide ? "Hide page guide" : "Show page guide"}
              className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition ${
                showGuide
                  ? "bg-accent-soft text-accent"
                  : "text-ink-secondary hover:bg-surface-raised hover:text-ink"
              }`}
            >
              <HelpCircle className="h-4 w-4" />
            </button>

            <button
              onClick={toggleTheme}
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
              title={dark ? "Light mode" : "Dark mode"}
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-ink-secondary transition hover:bg-surface-raised hover:text-ink"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {user ? (
              <div className="ml-0.5 inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-2.5 py-1 text-xs text-ink">
                <User className="h-3 w-3 text-accent" />
                <span className="hidden max-w-[100px] truncate sm:inline">{user.display_name}</span>
                <button
                  onClick={onLogout}
                  className="cursor-pointer text-ink-muted hover:text-down"
                  title="Sign out"
                >
                  <LogOut className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <button onClick={onOpenAuth} className="btn-primary ml-0.5 px-3 py-1.5">
                <LogIn className="h-3 w-3" /> Sign In
              </button>
            )}
          </div>
        </div>

        {/* Full Visible Navigation Row — All 10 Tabs */}
        <nav
          aria-label="Primary navigation"
          className="hidden border-t border-hairline/70 lg:block"
        >
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-1 px-4 py-2 sm:px-6">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  onClick={() => pick(id)}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? "bg-accent-soft text-accent shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--mp-accent)_25%,transparent)]"
                      : "text-ink-secondary hover:bg-surface-raised hover:text-ink"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{label}</span>
                  {id === "live" && unreadAlerts > 0 && (
                    <span className="ml-0.5 rounded-full bg-down px-1.5 py-0.2 font-mono text-[10px] font-bold text-white">
                      {unreadAlerts}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      </header>

      {/* Mobile / Tablet Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-surface shadow-2xl">
            <div className="flex h-14 items-center justify-between border-b border-hairline px-5">
              <span className="font-display text-sm font-bold text-ink">MarketPulse AI</span>
              <button
                onClick={() => setDrawerOpen(false)}
                className="cursor-pointer rounded-full p-1.5 text-ink-muted hover:bg-surface-raised"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto p-3">
              {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    onClick={() => pick(id)}
                    className={`flex w-full cursor-pointer items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                      active
                        ? "bg-accent-soft text-accent"
                        : "text-ink-secondary hover:bg-surface-hover hover:text-ink"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{label}</span>
                    {id === "live" && unreadAlerts > 0 && (
                      <span className="ml-auto rounded-full bg-down px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                        {unreadAlerts}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="space-y-1.5 border-t border-hairline px-5 py-3.5 text-xs text-ink-muted">
              <div className="flex items-center gap-2">
                <span className={`h-2 w-2 rounded-full ${dbOk ? "bg-up" : "bg-down"}`} />
                <span>{dbLabel}</span>
              </div>
              <div className="flex items-center gap-2">
                <Radio className="h-3 w-3" />
                <span>WS {streamStatus}</span>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-7">
        {showGuide && <TabGuide tab={activeTab} onClose={() => setShowGuide(false)} />}
        {children}
      </main>

      {/* AI & Research Disclosure */}
      <footer className="mt-auto border-t border-hairline bg-surface/60 px-4 py-4 sm:px-6">
        <div className="mx-auto flex max-w-7xl items-start gap-2 text-[11px] leading-relaxed text-ink-muted">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn" />
          <span>
            <strong className="font-semibold text-ink-secondary">AI &amp; Research Disclosure:</strong>{" "}
            Statistical estimates only — not investment advice or SEBI-registered recommendations.
            Uses free learning data (yfinance); Opportunity Score is a prioritisation measure, not a
            probability of profit.
          </span>
        </div>
      </footer>
    </div>
  );
}
