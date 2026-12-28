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
    <div
      className={compact ? "w-full max-w-[164px]" : "w-full"}
      title={`Down ${dn}% • Sideways ${sw}% • Up ${up}%`}
    >
      <div className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-surface-raised">
        <div
          style={{ width: `${dn}%` }}
          className="rounded-l-full bg-down transition-all duration-300"
          title={`Down ${dn}%`}
        />
        <div
          style={{ width: `${sw}%` }}
          className="bg-ink-muted/35 transition-all duration-300"
          title={`Sideways ${sw}%`}
        />
        <div
          style={{ width: `${up}%` }}
          className="rounded-r-full bg-up transition-all duration-300"
          title={`Up ${up}%`}
        />
      </div>
      <div className="mt-1.5 flex justify-between gap-2 font-mono text-[10px] text-ink-muted tabular">
        <span className="text-down">D {dn.toFixed(1)}%</span>
        <span>S {sw.toFixed(1)}%</span>
        <span className="text-up">U {up.toFixed(1)}%</span>
      </div>
    </div>
  );
}
