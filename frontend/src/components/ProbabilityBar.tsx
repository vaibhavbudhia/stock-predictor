import type { DirectionProbabilities } from "../types/api";

export function ProbabilityBar({
  probs,
  compact = false,
}: {
  probs: DirectionProbabilities;
  compact?: boolean;
}) {
  const dn = Math.round(probs.down * 1000) / 10;
  const sw = Math.round(probs.sideways * 1000) / 10;
  const up = Math.round(probs.up * 1000) / 10;

  return (
    <div className={compact ? "w-full min-w-[120px] max-w-[168px]" : "w-full"}>
      <div className="flex h-1.5 w-full gap-px overflow-hidden rounded-full bg-white/[0.06]">
        <div
          style={{ width: `${dn}%` }}
          className="bg-down/85 transition-all duration-300"
          title={`Down ${dn}%`}
        />
        <div
          style={{ width: `${sw}%` }}
          className="bg-slate-400/45 transition-all duration-300"
          title={`Sideways ${sw}%`}
        />
        <div
          style={{ width: `${up}%` }}
          className="bg-up/85 transition-all duration-300"
          title={`Up ${up}%`}
        />
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2 font-mono text-[10px] text-ink-muted tabular">
        <span className="text-down/90">D {dn.toFixed(compact ? 0 : 1)}%</span>
        <span>S {sw.toFixed(compact ? 0 : 1)}%</span>
        <span className="text-up/90">U {up.toFixed(compact ? 0 : 1)}%</span>
      </div>
    </div>
  );
}
