import type { ExplanationItem } from "../types/api";

export function ExplanationChart({ items, unit }: { items: ExplanationItem[]; unit: string }) {
  if (!items.length) {
    return <p className="text-xs text-ink-muted">No feature contributions available.</p>;
  }
  const maxAbs = Math.max(...items.map((i) => Math.abs(i.contribution)), 1e-6);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px] font-medium text-ink-muted">
        <span className="text-down">&larr; Pushes down ({unit})</span>
        <span className="text-up">Pushes up ({unit}) &rarr;</span>
      </div>
      <div className="divide-y divide-hairline">
        {items.map((item) => {
          const pct = (Math.abs(item.contribution) / maxAbs) * 48;
          const pos = item.contribution >= 0;
          return (
            <div
              key={item.feature}
              className="grid grid-cols-1 gap-2 py-3 sm:grid-cols-12 sm:items-center sm:gap-4"
            >
              <div className="min-w-0 sm:col-span-5">
                <div className="truncate text-[13px] font-medium text-ink">{item.label}</div>
                <div
                  className="truncate text-[11px] text-ink-muted"
                  title={item.feature}
                >
                  Value: {item.value !== null ? item.value.toFixed(3) : "n/a"}
                </div>
              </div>
              <div className="flex items-center gap-3 sm:col-span-7">
                <div className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-surface-raised">
                  <div className="absolute inset-y-0 left-1/2 w-px bg-hairline-strong" />
                  <div
                    style={{
                      width: `${pct}%`,
                      left: pos ? "50%" : `${50 - pct}%`,
                    }}
                    className={`absolute inset-y-0 rounded-full transition-all duration-300 ${
                      pos ? "bg-up" : "bg-down"
                    }`}
                  />
                </div>
                <div
                  className={`w-16 shrink-0 text-right font-mono text-xs font-medium tabular ${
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
