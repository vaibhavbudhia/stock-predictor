import { useEffect, useState } from "react";
import { ChevronRight, Search, Star } from "lucide-react";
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
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Universe
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            {data
              ? `${data.summary.total_symbols} Nifty 50 stocks · ${data.summary.in_db_count} ready locally`
              : "Loading registry…"}
          </p>
        </div>
        <span className="self-start rounded-full bg-surface-raised px-3 py-1 text-xs font-medium text-ink-secondary sm:self-auto">
          Watchlist: {isAuthenticated ? "Synced to DB" : "Browser local"}
        </span>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search company or ticker…"
            className="control w-full rounded-full py-2.5 pr-4 pl-10"
          />
        </div>

        <select
          value={tier}
          onChange={(e) => setTier(e.target.value as "all" | "starter_10" | "nifty_50")}
          className="control rounded-full px-4 py-2.5"
        >
          <option value="all">All tiers</option>
          <option value="starter_10">Starter 10 (Ready)</option>
          <option value="nifty_50">Expanded Nifty 50</option>
        </select>

        <select
          value={sector}
          onChange={(e) => setSector(e.target.value)}
          className="control rounded-full px-4 py-2.5"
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
        <LoadingCard label="Loading universe…" />
      ) : items.length === 0 ? (
        <EmptyCard title="No matching stocks" message="Try another search or sector." />
      ) : (
        <div className="card overflow-hidden">
          <div className="divide-y divide-hairline">
            {items.map((item) => {
              const watched = watchlist.includes(item.symbol);
              return (
                <div
                  key={item.symbol}
                  onClick={() => onSelectStock(item.symbol)}
                  className="group flex cursor-pointer items-center justify-between gap-4 px-5 py-3.5 transition hover:bg-surface-hover"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleWatch(item.symbol);
                      }}
                      className="shrink-0 cursor-pointer text-ink-muted hover:text-warn"
                      title={watched ? "Remove from watchlist" : "Add to watchlist"}
                    >
                      <Star className={`h-4 w-4 ${watched ? "fill-warn text-warn" : ""}`} />
                    </button>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-ink group-hover:text-accent">
                          {item.symbol.replace(".NS", "")}
                        </span>
                        {item.in_starter_db && (
                          <span className="rounded-full bg-up-soft px-2 py-0.5 text-[10px] font-semibold text-up">
                            Ready
                          </span>
                        )}
                      </div>
                      <div className="truncate text-xs text-ink-muted">{item.name}</div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="hidden text-xs text-ink-secondary sm:inline">{item.sector}</span>
                    <ChevronRight className="h-4 w-4 text-ink-muted opacity-0 transition group-hover:opacity-100" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
