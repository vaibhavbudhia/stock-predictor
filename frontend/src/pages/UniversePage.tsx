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
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Expanded Universe Registry (Nifty 50)
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            {data
              ? `${data.summary.total_symbols} registered instruments • ${data.summary.in_db_count} ingested in local Postgres DB`
              : "Loading registry..."}
          </p>
        </div>
        <span className="self-start rounded-full bg-surface-raised px-3.5 py-1.5 text-xs text-ink-secondary sm:self-auto">
          Watchlist storage:{" "}
          <strong className={isAuthenticated ? "text-up" : "text-warn"}>
            {isAuthenticated ? "Postgres DB" : "Browser localStorage"}
          </strong>
        </span>
      </div>

      {/* Filters */}
      <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative flex-1 sm:min-w-[200px]">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search symbol, company, or sector..."
            className="control w-full rounded-full py-2 pr-4 pl-9"
          />
        </div>

        <select
          value={tier}
          onChange={(e) => setTier(e.target.value as "all" | "starter_10" | "nifty_50")}
          className="control rounded-full px-3.5 py-2"
        >
          <option value="all">All tiers (50)</option>
          <option value="starter_10">Starter 10 (in DB)</option>
          <option value="nifty_50">Expanded Nifty 50 (+40)</option>
        </select>

        <select
          value={sector}
          onChange={(e) => setSector(e.target.value)}
          className="control rounded-full px-3.5 py-2"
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
        <EmptyCard title="No symbols match" message="Try another search query, tier, or sector." />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-hairline">
                <tr>
                  <th className="th-cell">Watch</th>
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
                    <tr key={item.symbol} className="transition hover:bg-surface-hover">
                      <td className="px-5 py-3.5">
                        <button
                          onClick={() => onToggleWatch(item.symbol)}
                          className="cursor-pointer text-ink-muted hover:text-warn"
                          title={watched ? "Remove from watchlist" : "Add to watchlist"}
                        >
                          <Star className={`h-4 w-4 ${watched ? "fill-warn text-warn" : ""}`} />
                        </button>
                      </td>
                      <td className="px-5 py-3.5">
                        <button
                          onClick={() => onSelectStock(item.symbol)}
                          className="cursor-pointer font-mono font-bold text-accent hover:underline"
                        >
                          {item.symbol}
                        </button>
                      </td>
                      <td className="px-5 py-3.5 text-ink">{item.name}</td>
                      <td className="px-5 py-3.5 text-ink-secondary">{item.sector}</td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-medium ${
                            item.tier === "starter_10"
                              ? "bg-accent-soft text-accent"
                              : "bg-surface-raised text-ink-secondary"
                          }`}
                        >
                          {item.tier}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        {item.in_starter_db ? (
                          <span className="inline-flex items-center gap-1 font-medium text-up">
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
      )}
    </div>
  );
}
