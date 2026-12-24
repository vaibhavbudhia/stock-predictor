import { useEffect, useState } from "react";
import { api } from "./api/client";
import type { HealthResponse } from "./types/api";
import { useWatchlist } from "./hooks/useWatchlist";
import { Layout, type NavTab } from "./components/Layout";
import { ScannerPage } from "./pages/ScannerPage";
import { StockDetailPage } from "./pages/StockDetailPage";
import { PredictionLogPage } from "./pages/PredictionLogPage";
import { PerformancePage } from "./pages/PerformancePage";
import { DataStatusPage } from "./pages/DataStatusPage";

export function App() {
  const [tab, setTab] = useState<NavTab>("scanner");
  const [selectedSymbol, setSelectedSymbol] = useState("RELIANCE.NS");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const { symbols: watchlist, toggle: toggleWatch } = useWatchlist();

  useEffect(() => {
    const check = () => {
      api
        .health()
        .then(setHealth)
        .catch(() => setHealth(null));
    };
    check();
    const id = window.setInterval(check, 30_000);
    return () => window.clearInterval(id);
  }, []);

  const openStock = (symbol: string) => {
    setSelectedSymbol(symbol);
    setTab("stock");
  };

  return (
    <Layout activeTab={tab} onNavigate={setTab} health={health}>
      {tab === "scanner" && (
        <ScannerPage
          watchlist={watchlist}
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
      {tab === "log" && <PredictionLogPage onSelectStock={openStock} />}
      {tab === "performance" && <PerformancePage />}
      {tab === "data" && <DataStatusPage />}
    </Layout>
  );
}
