import type { PredictionContract } from "../types/api";

/** Simple trend rule: assumes the latest move continues. It is not the model. */
export function trendOf(features: Record<string, number | null | undefined>) {
  const last = features.ret_1;
  const vsAverage = features.sma_ratio_20;
  if (typeof last !== "number" || typeof vsAverage !== "number") return null;
  if (last > 0 && vsAverage > 0) return "Bullish";
  if (last < 0 && vsAverage < 0) return "Bearish";
  return "Mixed";
}

const COLOR = { Bullish: "text-emerald-500", Bearish: "text-rose-500", Mixed: "text-ink-muted" };

export function TrendTag({ pred }: { pred: PredictionContract }) {
  const trend = trendOf(pred.key_features);
  if (!trend) return null;
  return <div className={`mt-1 text-[10px] font-semibold ${COLOR[trend]}`}>Trend rule: {trend}</div>;
}

export function TrendOutlook({ pred }: { pred: PredictionContract }) {
  const trend = trendOf(pred.key_features);
  if (!trend) return null;
  const daily = pred.timeframe === "1d";
  const basis = daily ? `the ${pred.as_of_date} close` : "the latest candle";
  const next = daily ? `on ${pred.target_date}` : "for the next candle";
  return (
    <div className="card grid gap-4 p-5 sm:grid-cols-2">
      <div>
        <div className="text-xs text-ink-muted">By today’s trend ({basis})</div>
        <div className={`text-xl font-bold ${COLOR[trend]}`}>
          {trend === "Mixed" ? "No clear trend" : `${trend} ${next}`}
        </div>
        <p className="mt-1 text-[11px] text-ink-muted">
          Simple rule: the last move and the 20-candle average point the same way, and it assumes
          that continues. This is not proof it will.
        </p>
      </div>
      <div>
        <div className="text-xs text-ink-muted">By the model ({next})</div>
        <div className="text-xl font-bold text-ink">{pred.signal}</div>
        <p className="mt-1 text-[11px] text-ink-muted">
          Based on what followed similar past cases. It has not shown a tradable edge.
        </p>
      </div>
    </div>
  );
}
