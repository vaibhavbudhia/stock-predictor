import { useEffect, useState } from "react";
import { Zap } from "lucide-react";

const BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

export type BigReport = { flagged: number; any: number };
type Feed = {
  bigmove?: BigReport;
  signals: Record<string, Record<string, { signal: string; big_move?: boolean }>>;
};

export function useBigMoves() {
  const [feed, setFeed] = useState<Feed | null>(null);
  useEffect(() => {
    const load = () =>
      fetch(`${BASE}/api/v1/multi/signals`)
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then(setFeed)
        .catch(() => undefined);
    load();
    const id = window.setInterval(load, 60_000);
    return () => window.clearInterval(id);
  }, []);
  return (symbol: string) => {
    const cell = feed?.signals["1d"]?.[symbol];
    return cell?.big_move && cell.signal !== "Stale" ? feed?.bigmove : undefined;
  };
}

export function BigMoveBadge({ report, explain = false }: { report?: BigReport; explain?: boolean }) {
  if (!report) return null;
  const text =
    `May move >3% next trading day. Historically hit ${Math.round(report.flagged * 100)}% of flagged stocks vs ${Math.round(report.any * 100)}% overall.`;
  return (
    <span className={explain ? "mt-2 block" : "inline-flex align-middle"}>
      <span
        title={text}
        className="inline-flex items-center gap-0.5 rounded-full bg-warn-soft px-2 py-0.5 text-[10px] font-semibold text-warn"
      >
        <Zap className="h-2.5 w-2.5 fill-current" />
        Big move
      </span>
      {explain && <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">{text}</p>}
    </span>
  );
}
