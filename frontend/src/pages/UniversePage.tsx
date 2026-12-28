import { useEffect, useState } from "react";
import { Database, Search, Star } from "lucide-react";
import { m5Api } from "../api/m5Client";
import type { UniverseResponse } from "../types/m5";
import { EmptyCard, ErrorCard, LoadingCard } from "../components/StatusBanner";

export function UniversePage({
  watchlist,
  isAuthenticated,
  onToggleWatch,
  onSelectStock,
}: {
  watchlist: string[];
  isAuthenticated: boolean;
  onToggleWatch: (symbol: string) => void;
  onSelectStock: (symbol: string) => void;
}) {
  const [data, setData] = useState<UniverseResponse | null>(null);
  const [tier, setTier] = useState<"all" | "starter_10" | "nifty_50">("all");
  const [sector, setSector] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    setError(null);
    m5Api
      .universe({ tier, sector: sector || undefined, q: query || undefined })
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load universe"))
      .finally(() => setLoading(false));
  }, [tier, sector, query]);

  const items = data?.items ?? [];

  return (
    <div className="space-y-5">
      {/* Compact Stats + Storage Badge */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-ink-secondary">
          {data
            ? `${data.summary.total_symbols} registered instruments • ${data.summary.in_db_count} ingested locally`
            : "Loading registry..."}
        </p>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.04] px-3 py-1 text-[11px] text-ink-secondary">
          <span
            className={`h-1.5 w-1.5 rounded-full ${isAuthenticated ? "bg-up" : "bg-warn"}`}
          />
          Watchlist: {isAuthenticated ? "Postgres DB" : "Browser local"}
        </span>
      </div>

      {/* Filters */}
      <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative flex-1 sm:min-w-[220px]">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search symbol, company, or sector..."
            className="control w-full py-2 pr-3 pl-9 text-xs"
          />
        </div>

        <select
          value={tier}
          onChange={(e) => setTier(e.target.value as "all" | "starter_10" | "nifty_50")}
          aria-label="Filter by tier"
          className="control px-3 py-2 text-xs"
        >
          <option value="all">All tiers (50)</option>
          <option value="starter_10">Starter 10 (in DB)</option>
          <option value="nifty_50">Expanded Nifty 50 (+40)</option>
        </select>

        <select
          value={sector}
          onChange={(e) => setSector(e.target.value)}
          aria-label="Filter by sector"
          className="control px-3 py-2 text-xs"
        >
          <option value="">All sectors</option>
          {(data?.summary.sectors ?? []).map((s) => (
            <option key={s.sector} value={s.sector}>
              {s.sector} ({s.count})
            </option>
          ))}
        </select>
      </div>

      {error && <ErrorCard message={error} />}
      {loading && !data ? (
        <LoadingCard label="Loading Nifty 50 universe..." />
      ) : items.length === 0 ? (
        <EmptyCard
          title="No matching instruments"
          message="Try adjusting your search query, tier, or sector filter."
        />
      ) : (
        <>
          {/* Desktop Table */}
          <div className="card hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-hairline bg-white/[0.015]">
                  <tr>
                    <th className="th-cell w-10"></th>
                    <th className="th-cell">Symbol</th>
                    <th className="th-cell">Company</th>
                    <th className="th-cell">Sector</th>
                    <th className="th-cell">Tier</th>
                    <th className="th-cell">Local DB</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {items.map((item) => {
                    const watched = watchlist.includes(item.symbol);
                    return (
                      <tr key={item.symbol} className="transition hover:bg-white/[0.025]">
                        <td className="px-4 py-3 pr-1">
                          <button
                            onClick={() => onToggleWatch(item.symbol)}
                            className="cursor-pointer text-ink-muted transition hover:text-warn"
                            title={watched ? "Remove from watchlist" : "Add to watchlist"}
                          >
                            <Star className={`h-4 w-4 ${watched ? "fill-warn text-warn" : ""}`} />
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          <button
                            onClick={() => onSelectStock(item.symbol)}
                            className="cursor-pointer font-mono font-semibold text-ink transition hover:text-accent"
                          >
                            {item.symbol}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-ink-secondary">{item.name}</td>
                        <td className="px-4 py-3 text-ink-muted">{item.sector}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-md px-2 py-0.5 font-mono text-[10px] ${
                              item.tier === "starter_10"
                                ? "bg-accent-soft text-accent"
                                : "bg-white/[0.05] text-ink-secondary"
                            }`}
                          >
                            {item.tier}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {item.in_starter_db ? (
                            <span className="inline-flex items-center gap-1.5 text-up">
                              <Database className="h-3 w-3" /> Ready
                            </span>
                          ) : (
                            <span className="text-ink-muted">Registry only</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Card List */}
          <div className="grid grid-cols-1 gap-2.5 md:hidden">
            {items.map((item) => {
              const watched = watchlist.includes(item.symbol);
              return (
                <div key={item.symbol} className="card flex items-start justify-between gap-3 p-4">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <button
                      onClick={() => onToggleWatch(item.symbol)}
                      className="mt-0.5 shrink-0 cursor-pointer text-ink-muted hover:text-warn"
                    >
                      <Star className={`h-4 w-4 ${watched ? "fill-warn text-warn" : ""}`} />
                    </button>
                    <div className="min-w-0">
                      <button
                        onClick={() => onSelectStock(item.symbol)}
                        className="cursor-pointer font-mono text-sm font-semibold text-ink hover:text-accent"
                      >
                        {item.symbol}
                      </button>
                      <div className="truncate text-xs text-ink-secondary">{item.name}</div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                        <span>{item.sector}</span>
                        <span>•</span>
                        <span className={item.in_starter_db ? "text-up" : ""}>
                          {item.in_starter_db ? "Ready in DB" : "Registry"}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
