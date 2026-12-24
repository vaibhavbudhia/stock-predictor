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
    <div className={compact ? "w-44" : "w-full"}>
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
        <div style={{ width: `${dn}%` }} className="bg-rose-500" title={`Down ${dn}%`} />
        <div style={{ width: `${sw}%` }} className="bg-slate-400" title={`Sideways ${sw}%`} />
        <div style={{ width: `${up}%` }} className="bg-emerald-500" title={`Up ${up}%`} />
      </div>
      <div className="mt-1 flex justify-between text-[11px] font-mono text-slate-400">
        <span className="text-rose-300">D {dn.toFixed(1)}%</span>
        <span>S {sw.toFixed(1)}%</span>
        <span className="text-emerald-300">U {up.toFixed(1)}%</span>
      </div>
    </div>
  );
}
