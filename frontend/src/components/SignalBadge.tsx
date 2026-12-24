import type { SignalValue, DataStatus } from "../types/api";

const SIGNAL_STYLES: Record<SignalValue, string> = {
  Bullish: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
  Bearish: "bg-rose-500/15 text-rose-300 border-rose-500/40",
  Neutral: "bg-amber-500/15 text-amber-300 border-amber-500/40",
  "No-signal": "bg-slate-700/60 text-slate-300 border-slate-600",
};

export function SignalBadge({ signal, reason }: { signal: SignalValue; reason?: string }) {
  return (
    <span
      title={reason ?? signal}
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${SIGNAL_STYLES[signal]}`}
    >
      {signal}
    </span>
  );
}

const DATA_STYLES: Record<DataStatus, string> = {
  fresh: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
  delayed: "bg-amber-500/15 text-amber-300 border-amber-500/40",
  incomplete: "bg-orange-500/15 text-orange-300 border-orange-500/40",
  stale: "bg-rose-500/15 text-rose-300 border-rose-500/40",
  unavailable: "bg-rose-500/20 text-rose-200 border-rose-500/50",
};

export function DataStatusBadge({ status, title }: { status: DataStatus; title?: string }) {
  return (
    <span
      title={title ?? status}
      className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide ${DATA_STYLES[status]}`}
    >
      {status}
    </span>
  );
}
