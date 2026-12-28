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
      className={compact ? "w-full max-w-[140px]" : "w-full"}
      title={`Down ${dn}% • Sideways ${sw}% • Up ${up}%`}
    >
      <div className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-surface-raised">
        <div
          style={{ width: `${dn}%` }}
          className="rounded-l-full bg-down transition-all duration-300"
        />
        <div
          style={{ width: `${sw}%` }}
          className="bg-ink-muted/35 transition-all duration-300"
        />
        <div
          style={{ width: `${up}%` }}
          className="rounded-r-full bg-up transition-all duration-300"
        />
      </div>
      {!compact && (
        <div className="mt-2 flex items-center justify-between text-xs font-medium tabular">
          <span className="text-down">Down {dn.toFixed(1)}%</span>
          <span className="text-ink-muted">Flat {sw.toFixed(1)}%</span>
          <span className="text-up">Up {up.toFixed(1)}%</span>
        </div>
      )}
    </div>
  );
}
