import type { ExplanationItem } from "../types/api";

export function ExplanationChart({ items, unit }: { items: ExplanationItem[]; unit: string }) {
  if (!items.length) {
    return <p className="text-xs text-ink-muted">No feature contributions available.</p>;
  }
  const maxAbs = Math.max(...items.map((i) => Math.abs(i.contribution)), 1e-6);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-[11px] text-ink-muted">
        <span className="text-down/85">&larr; Opposes class ({unit})</span>
        <span className="text-up/85">Supports class ({unit}) &rarr;</span>
      </div>
      <div className="divide-y divide-hairline">
        {items.map((item) => {
          const pct = (Math.abs(item.contribution) / maxAbs) * 48;
          const pos = item.contribution >= 0;
          return (
            <div
              key={item.feature}
              className="grid grid-cols-1 gap-2 py-2.5 sm:grid-cols-12 sm:items-center sm:gap-3"
            >
              <div className="sm:col-span-4 min-w-0">
                <div className="truncate text-xs font-medium text-ink">{item.label}</div>
                <div className="truncate font-mono text-[10px] text-ink-muted">
                  {item.feature} = {item.value !== null ? item.value.toFixed(4) : "n/a"}
                </div>
              </div>
              <div className="flex items-center gap-3 sm:col-span-8">
                <div className="relative h-3 flex-1 overflow-hidden rounded-full bg-white/[0.05]">
                  <div className="absolute inset-y-0 left-1/2 w-px bg-white/15" />
                  <div
                    style={{
                      width: `${pct}%`,
                      left: pos ? "50%" : `${50 - pct}%`,
                    }}
                    className={`absolute inset-y-0.5 rounded-full transition-all duration-300 ${
                      pos ? "bg-up/80" : "bg-down/80"
                    }`}
                  />
                </div>
                <div
                  className={`w-16 shrink-0 text-right font-mono text-[11px] tabular ${
                    pos ? "text-up" : "text-down"
                  }`}
                >
                  {item.contribution >= 0 ? "+" : ""}
                  {item.contribution.toFixed(4)}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
