import { useEffect, useState } from "react";
import { Database, Search, Star } from "lucide-react";
import { m5Api } from "../api/m5Client";
import type { UniverseResponse } from "../types/m5";
import { ErrorCard, LoadingCard } from "../components/StatusBanner";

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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white">Expanded Universe Registry (Nifty 50)</h2>
          <p className="text-xs text-slate-400">
            {data
              ? `${data.summary.total_symbols} registered instruments • ${data.summary.in_db_count} ingested in local Postgres DB`
              : "Loading registry..."}
          </p>
        </div>
        <span className="rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-[11px] text-slate-300">
          Watchlist storage:{" "}
          <strong className={isAuthenticated ? "text-emerald-400" : "text-amber-300"}>
            {isAuthenticated ? "Postgres DB" : "Browser localStorage"}
          </strong>
        </span>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search symbol, company, or sector..."
            className="w-full rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-3 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <select
          value={tier}
          onChange={(e) => setTier(e.target.value as "all" | "starter_10" | "nifty_50")}
          className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
        >
          <option value="all">All tiers (50)</option>
          <option value="starter_10">Starter 10 (in DB)</option>
          <option value="nifty_50">Expanded Nifty 50 (+40)</option>
        </select>

        <select
          value={sector}
          onChange={(e) => setSector(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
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
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-950/70 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Watch</th>
                <th className="px-4 py-2.5">Symbol</th>
                <th className="px-4 py-2.5">Company</th>
                <th className="px-4 py-2.5">Sector</th>
                <th className="px-4 py-2.5">Tier</th>
                <th className="px-4 py-2.5">Local DB</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {(data?.items ?? []).map((item) => {
                const watched = watchlist.includes(item.symbol);
                return (
                  <tr key={item.symbol} className="hover:bg-slate-800/40">
                    <td className="px-4 py-2.5">
                      <button
                        onClick={() => onToggleWatch(item.symbol)}
                        className="cursor-pointer text-slate-500 hover:text-amber-400"
                        title={watched ? "Remove from watchlist" : "Add to watchlist"}
                      >
                        <Star
                          className={`h-4 w-4 ${watched ? "fill-amber-400 text-amber-400" : ""}`}
                        />
                      </button>
                    </td>
                    <td className="px-4 py-2.5">
                      <button
                        onClick={() => onSelectStock(item.symbol)}
                        className="cursor-pointer font-mono font-bold text-sky-300 hover:underline"
                      >
                        {item.symbol}
                      </button>
                    </td>
                    <td className="px-4 py-2.5 text-slate-200">{item.name}</td>
                    <td className="px-4 py-2.5 text-slate-400">{item.sector}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-[10px] ${
                          item.tier === "starter_10"
                            ? "bg-sky-500/15 text-sky-300"
                            : "bg-slate-800 text-slate-300"
                        }`}
                      >
                        {item.tier}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      {item.in_starter_db ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400">
                          <Database className="h-3 w-3" /> Ready
                        </span>
                      ) : (
                        <span className="text-slate-500">Registry only</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
