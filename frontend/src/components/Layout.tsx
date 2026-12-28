import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Activity,
  BarChart3,
  ChevronDown,
  Database,
  Globe,
  HelpCircle,
  History,
  Layers,
  LineChart,
  LogOut,
  Menu,
  Moon,
  Radar,
  Radio,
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

type NavItem = { id: NavTab; label: string; desc?: string; icon: typeof Activity };

const PRIMARY_NAV: NavItem[] = [
  { id: "multi", label: "Nifty 500", icon: Layers },
  { id: "scanner", label: "Scanner", icon: Radar },
  { id: "live", label: "Live", icon: Radio },
  { id: "paper", label: "Paper", icon: Wallet },
  { id: "performance", label: "Backtests", icon: BarChart3 },
];

const MORE_NAV: NavItem[] = [
  { id: "stock", label: "Stock & XAI", desc: "Single-stock forecast & drivers", icon: LineChart },
  { id: "universe", label: "Universe", desc: "Browse Nifty 50 registry", icon: Globe },
  { id: "log", label: "Prediction Log", desc: "Past daily forecasts & hits", icon: History },
  { id: "data", label: "Data & Models", desc: "Freshness & model bundles", icon: Database },
  { id: "ops", label: "Ops & Beta", desc: "Metrics, drift & readiness", icon: ShieldCheck },
];

const ALL_NAV = [...PRIMARY_NAV, ...MORE_NAV];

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
  const [moreOpen, setMoreOpen] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const { dark, toggle: toggleTheme } = useTheme();

  const dbOk = health?.database_status === "ok";
  const moreActive = MORE_NAV.some((item) => item.id === activeTab);

  useEffect(() => {
    setShowGuide(false);
    setMoreOpen(false);
    setDrawerOpen(false);
  }, [activeTab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDrawerOpen(false);
        setMoreOpen(false);
      }
    };
    const onClick = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, []);

  const pick = (id: NavTab) => {
    onNavigate(id);
    setMoreOpen(false);
    setDrawerOpen(false);
  };

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      {/* Airy Top Bar */}
      <header className="sticky top-0 z-30 border-b border-hairline bg-surface/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          {/* Left: Brand */}
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setDrawerOpen(true)}
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-ink-secondary hover:bg-surface-raised hover:text-ink lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <button
              onClick={() => pick("multi")}
              className="flex cursor-pointer items-center gap-2.5"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent text-accent-ink shadow-xs">
                <Activity className="h-4 w-4" strokeWidth={2.5} />
              </div>
              <span className="font-display text-[15px] font-bold tracking-tight text-ink">
                MarketPulse
              </span>
            </button>
          </div>

          {/* Center: Clean Floating Pill Nav (Desktop) */}
          <nav
            className="hidden items-center gap-1 rounded-full bg-surface-raised p-1 lg:flex"
            aria-label="Primary"
          >
            {PRIMARY_NAV.map(({ id, label }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  onClick={() => pick(id)}
                  aria-current={active ? "page" : undefined}
                  className={`relative cursor-pointer rounded-full px-3.5 py-1.5 text-[13px] font-medium transition ${
                    active
                      ? "bg-surface text-ink shadow-xs"
                      : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  {label}
                  {id === "live" && unreadAlerts > 0 && (
                    <span className="ml-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-down px-1 text-[10px] font-semibold text-white">
                      {unreadAlerts}
                    </span>
                  )}
                </button>
              );
            })}

            {/* More Dropdown */}
            <div ref={moreRef} className="relative">
              <button
                onClick={() => setMoreOpen((v) => !v)}
                aria-expanded={moreOpen}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition ${
                  moreActive || moreOpen
                    ? "bg-surface text-ink shadow-xs"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                {moreActive
                  ? MORE_NAV.find((m) => m.id === activeTab)?.label
                  : "More"}
                <ChevronDown
                  className={`h-3.5 w-3.5 transition ${moreOpen ? "rotate-180" : ""}`}
                />
              </button>

              {moreOpen && (
                <div className="card-pop absolute right-0 mt-2.5 w-64 p-2">
                  {MORE_NAV.map(({ id, label, desc, icon: Icon }) => {
                    const active = activeTab === id;
                    return (
                      <button
                        key={id}
                        onClick={() => pick(id)}
                        className={`flex w-full cursor-pointer items-start gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                          active ? "bg-accent-soft text-accent" : "hover:bg-surface-hover"
                        }`}
                      >
                        <Icon
                          className={`mt-0.5 h-4 w-4 shrink-0 ${
                            active ? "text-accent" : "text-ink-muted"
                          }`}
                        />
                        <div className="min-w-0">
                          <div className={`text-xs font-semibold ${active ? "text-accent" : "text-ink"}`}>
                            {label}
                          </div>
                          {desc && <div className="text-[11px] text-ink-muted">{desc}</div>}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </nav>

          {/* Right: Calm Utilities */}
          <div className="flex items-center gap-1.5">
            <span
              className="mr-1 hidden h-2 w-2 rounded-full sm:inline-block"
              title={
                !health
                  ? "API offline"
                  : dbOk
                    ? `Connected • ${health.models_available} model(s) • WS ${streamStatus}`
                    : `DB issue: ${health.database_status}`
              }
              style={{ backgroundColor: dbOk ? "var(--mp-up)" : "var(--mp-down)" }}
            />

            <button
              onClick={() => setShowGuide((v) => !v)}
              aria-label="How this page works"
              title="How this page works"
              className={`inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full transition ${
                showGuide
                  ? "bg-accent-soft text-accent"
                  : "text-ink-secondary hover:bg-surface-raised hover:text-ink"
              }`}
            >
              <HelpCircle className="h-[18px] w-[18px]" />
            </button>

            <button
              onClick={toggleTheme}
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
              title={dark ? "Light mode" : "Dark mode"}
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-ink-secondary transition hover:bg-surface-raised hover:text-ink"
            >
              {dark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
            </button>

            {user ? (
              <div className="ml-1 inline-flex items-center gap-2 rounded-full border border-hairline bg-surface px-2.5 py-1">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent-soft text-accent">
                  <User className="h-3.5 w-3.5" />
                </span>
                <span className="hidden max-w-[100px] truncate text-xs font-medium text-ink sm:inline">
                  {user.display_name}
                </span>
                <button
                  onClick={onLogout}
                  className="cursor-pointer rounded-full p-1 text-ink-muted hover:text-down"
                  title="Sign out"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button onClick={onOpenAuth} className="btn-primary ml-1">
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-surface shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-hairline px-5">
              <span className="font-display text-sm font-bold text-ink">MarketPulse</span>
              <button
                onClick={() => setDrawerOpen(false)}
                className="cursor-pointer rounded-full p-1.5 text-ink-muted hover:bg-surface-raised"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto p-3">
              {ALL_NAV.map(({ id, label, icon: Icon }) => {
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
                    <Icon className="h-4 w-4" />
                    <span>{label}</span>
                    {id === "live" && unreadAlerts > 0 && (
                      <span className="ml-auto rounded-full bg-down px-1.5 py-0.5 text-[10px] font-semibold text-white">
                        {unreadAlerts}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-hairline px-5 py-3.5 text-xs text-ink-muted">
              <div className="flex items-center gap-2">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: dbOk ? "var(--mp-up)" : "var(--mp-down)" }}
                />
                <span>
                  {!health ? "API offline" : dbOk ? `Connected • WS ${streamStatus}` : "DB issue"}
                </span>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-7 sm:px-6 sm:py-9">
        {showGuide && <TabGuide tab={activeTab} onClose={() => setShowGuide(false)} />}
        {children}
      </main>

      {/* Whisper-quiet Footer */}
      <footer className="mt-auto border-t border-hairline bg-surface/60 px-4 py-5 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-col gap-1 text-[11px] text-ink-muted sm:flex-row sm:items-center sm:justify-between">
          <span>
            Research estimates only — powered by delayed free data (yfinance). Not investment advice.
          </span>
          <span>Opportunity Score ≠ probability of profit</span>
        </div>
      </footer>
    </div>
  );
}
