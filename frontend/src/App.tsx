import { useEffect, useState } from "react";
import { api } from "./api/client";
import type { HealthResponse } from "./types/api";
import { useWatchlist } from "./hooks/useWatchlist";
import { useAuth } from "./hooks/useAuth";
import { useLiveStream } from "./hooks/useLiveStream";
import { AuthModal } from "./components/AuthModal";
import { Layout, type NavTab } from "./components/Layout";
import { MultiPage } from "./pages/MultiPage";
import { ScannerPage } from "./pages/ScannerPage";
import { StockDetailPage } from "./pages/StockDetailPage";
import { LiveMonitorPage } from "./pages/LiveMonitorPage";
import { UniversePage } from "./pages/UniversePage";
import { PaperTradingPage } from "./pages/PaperTradingPage";
import { ReadinessPage } from "./pages/ReadinessPage";
import { PredictionLogPage } from "./pages/PredictionLogPage";
import { PerformancePage } from "./pages/PerformancePage";
import { DataStatusPage } from "./pages/DataStatusPage";

export function App() {
  const [tab, setTab] = useState<NavTab>("multi");
  const [selectedSymbol, setSelectedSymbol] = useState("RELIANCE.NS");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [authOpen, setAuthOpen] = useState(false);

  const localWatch = useWatchlist();
  const auth = useAuth();
  const live = useLiveStream();

  // Prefer DB-backed watchlist when authenticated; fall back to localStorage otherwise
  const activeWatchlist = auth.isAuthenticated ? auth.serverWatchlist : localWatch.symbols;
  const toggleWatch = (symbol: string) => {
    if (auth.isAuthenticated) {
      void auth.toggleServerSymbol(symbol);
    } else {
      localWatch.toggle(symbol);
    }
  };

  // Sync WebSocket health updates into header pill (keeps initial REST health fetch as fallback)
  useEffect(() => {
    const wh = live.health;
    if (!wh) return;
    setHealth((prev) => ({
      service: prev?.service ?? "marketpulse-api",
      month: prev?.month ?? "month5",
      status: wh.status,
      database_status: wh.database_status,
      models_available: wh.models_available,
      timestamp_ist: wh.timestamp_ist,
      disclaimer: prev?.disclaimer ?? "",
    }));
  }, [live.health]);

  useEffect(() => {
    const check = () => {
      api
        .health()
        .then(setHealth)
        .catch(() => setHealth(null));
    };
    check();
    const id = window.setInterval(check, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const openStock = (symbol: string) => {
    setSelectedSymbol(symbol);
    setTab("stock");
  };

  return (
    <Layout
      activeTab={tab}
      onNavigate={setTab}
      health={health}
      streamStatus={live.status}
      unreadAlerts={live.unreadAlerts}
      user={auth.user}
      onOpenAuth={() => setAuthOpen(true)}
      onLogout={auth.logout}
    >
      {tab === "multi" && <MultiPage />}
      {tab === "scanner" && (
        <ScannerPage
          watchlist={activeWatchlist}
          onToggleWatch={toggleWatch}
          onSelectStock={openStock}
        />
      )}
      {tab === "stock" && (
        <StockDetailPage
          symbol={selectedSymbol}
          onBack={() => setTab("scanner")}
          onChangeSymbol={setSelectedSymbol}
        />
      )}
      {tab === "live" && (
        <LiveMonitorPage
          streamStatus={live.status}
          wsQuotes={live.quotes}
          wsLastEventUtc={live.lastEventUtc}
          onUnreadChange={live.setUnreadAlerts}
          onSelectStock={openStock}
        />
      )}
      {tab === "universe" && (
        <UniversePage
          watchlist={activeWatchlist}
          isAuthenticated={auth.isAuthenticated}
          onToggleWatch={toggleWatch}
          onSelectStock={openStock}
        />
      )}
      {tab === "paper" && (
        <PaperTradingPage
          token={auth.token}
          isAuthenticated={auth.isAuthenticated}
          onOpenAuth={() => setAuthOpen(true)}
        />
      )}
      {tab === "log" && <PredictionLogPage onSelectStock={openStock} />}
      {tab === "performance" && <PerformancePage />}
      {tab === "data" && <DataStatusPage />}
      {tab === "ops" && <ReadinessPage />}

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onLogin={auth.login}
        onRegister={auth.register}
      />
    </Layout>
  );
}
