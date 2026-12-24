import type { ExplanationItem } from "../types/api";

export function ExplanationChart({ items, unit }: { items: ExplanationItem[]; unit: string }) {
  if (!items.length) {
    return <p className="text-xs text-slate-400">No feature contributions available.</p>;
  }
  const maxAbs = Math.max(...items.map((i) => Math.abs(i.contribution)), 1e-6);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-[11px] text-slate-400">
        <span className="text-rose-300">&larr; Opposes class ({unit})</span>
        <span className="text-emerald-300">Supports class ({unit}) &rarr;</span>
      </div>
      {items.map((item) => {
        const pct = (Math.abs(item.contribution) / maxAbs) * 48;
        const pos = item.contribution >= 0;
        return (
          <div key={item.feature} className="grid grid-cols-12 items-center gap-3 text-xs">
            <div className="col-span-4 truncate">
              <div className="font-medium text-slate-200">{item.label}</div>
              <div className="font-mono text-[10px] text-slate-500">
                {item.feature} = {item.value !== null ? item.value.toFixed(4) : "n/a"}
              </div>
            </div>
            <div className="relative col-span-6 h-4 rounded bg-slate-800/80">
              <div className="absolute top-0 bottom-0 left-1/2 w-px bg-slate-600" />
              <div
                style={{
                  width: `${pct}%`,
                  left: pos ? "50%" : `${50 - pct}%`,
                }}
                className={`absolute top-0.5 bottom-0.5 rounded-sm ${
                  pos ? "bg-emerald-500/85" : "bg-rose-500/85"
                }`}
              />
            </div>
            <div
              className={`col-span-2 text-right font-mono text-[11px] ${
                pos ? "text-emerald-300" : "text-rose-300"
              }`}
            >
              {item.contribution >= 0 ? "+" : ""}
              {item.contribution.toFixed(4)}
            </div>
          </div>
        );
      })}
    </div>
  );
}
