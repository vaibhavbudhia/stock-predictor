import { useEffect, useState } from "react";
import { api } from "./api/client";
import type { HealthResponse } from "./types/api";
import { AuthModal } from "./components/AuthModal";
import { Layout, type NavTab } from "./components/Layout";
import { useAuth } from "./hooks/useAuth";
import { useLiveStream } from "./hooks/useLiveStream";
import { useWatchlist } from "./hooks/useWatchlist";
import { DataStatusPage } from "./pages/DataStatusPage";
import { LiveMonitorPage } from "./pages/LiveMonitorPage";
import { MultiPage } from "./pages/MultiPage";
import { PaperTradingPage } from "./pages/PaperTradingPage";
import { PerformancePage } from "./pages/PerformancePage";
import { PredictionLogPage } from "./pages/PredictionLogPage";
import { ReadinessPage } from "./pages/ReadinessPage";
import { ScannerPage } from "./pages/ScannerPage";
import { StockDetailPage } from "./pages/StockDetailPage";
import { UniversePage } from "./pages/UniversePage";

export function App() {
  const [tab, setTab] = useState<NavTab>("multi");
  const [symbol, setSymbol] = useState("RELIANCE.NS");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const auth = useAuth();
  const stream = useLiveStream();
  const local = useWatchlist();

  useEffect(() => {
    const load = () => api.health().then(setHealth).catch(() => setHealth(null));
    load();
    const id = window.setInterval(load, 30_000);
    return () => window.clearInterval(id);
  }, []);

  const watchlist = auth.isAuthenticated ? auth.serverWatchlist : local.symbols;
  const toggleWatch = auth.isAuthenticated ? auth.toggleServerSymbol : local.toggle;
  const openStock = (s: string) => {
    setSymbol(s);
    setTab("stock");
  };

  return (
    <Layout
      activeTab={tab}
      onNavigate={setTab}
      health={health}
      streamStatus={stream.status}
      unreadAlerts={stream.unreadAlerts}
      user={auth.user}
      onOpenAuth={() => setAuthOpen(true)}
      onLogout={auth.logout}
    >
      {tab === "multi" && <MultiPage onSelectStock={openStock} />}
      {tab === "scanner" && (
        <ScannerPage watchlist={watchlist} onToggleWatch={toggleWatch} onSelectStock={openStock} />
      )}
      {tab === "stock" && (
        <StockDetailPage symbol={symbol} onBack={() => setTab("scanner")} onChangeSymbol={setSymbol} />
      )}
      {tab === "live" && (
        <LiveMonitorPage
          streamStatus={stream.status}
          wsQuotes={stream.quotes}
          wsLastEventUtc={stream.lastEventUtc}
          onUnreadChange={stream.setUnreadAlerts}
          onSelectStock={openStock}
        />
      )}
      {tab === "universe" && (
        <UniversePage
          watchlist={watchlist}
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
      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} onLogin={auth.login} onRegister={auth.register} />
    </Layout>
  );
}
