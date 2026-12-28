import type { SignalValue, DataStatus } from "../types/api";

const SIGNAL_STYLES: Record<SignalValue, { wrap: string; dot: string }> = {
  Bullish: { wrap: "bg-up-soft text-up", dot: "bg-up" },
  Bearish: { wrap: "bg-down-soft text-down", dot: "bg-down" },
  Neutral: { wrap: "bg-warn-soft text-warn", dot: "bg-warn" },
  "No-signal": { wrap: "bg-white/[0.06] text-ink-secondary", dot: "bg-ink-muted" },
};

export function SignalBadge({ signal, reason }: { signal: SignalValue; reason?: string }) {
  const s = SIGNAL_STYLES[signal];
  return (
    <span
      title={reason ?? signal}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium ${s.wrap}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {signal}
    </span>
  );
}

const DATA_STYLES: Record<DataStatus, string> = {
  fresh: "bg-up-soft text-up",
  delayed: "bg-warn-soft text-warn",
  incomplete: "bg-orange-500/12 text-orange-300",
  stale: "bg-down-soft text-down",
  unavailable: "bg-down-soft text-down",
};

export function DataStatusBadge({ status, title }: { status: DataStatus; title?: string }) {
  return (
    <span
      title={title ?? status}
      className={`inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide ${DATA_STYLES[status]}`}
    >
      {status}
    </span>
  );
}
