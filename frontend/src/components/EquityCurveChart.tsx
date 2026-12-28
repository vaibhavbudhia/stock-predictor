interface Point {
  date: string;
  equity_net: number;
  equity_gross: number;
  equity_bh: number;
}

export function EquityCurveChart({ data }: { data: Point[] }) {
  if (!data.length) {
    return <p className="text-xs text-ink-muted">No equity curve points saved.</p>;
  }

  const width = 780;
  const height = 260;
  const padL = 56;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const allVals = data.flatMap((d) => [d.equity_net, d.equity_gross, d.equity_bh]);
  const minV = Math.min(...allVals);
  const maxV = Math.max(...allVals);
  const span = Math.max(maxV - minV, 1);

  const x = (i: number) => padL + (data.length === 1 ? innerW / 2 : (i / (data.length - 1)) * innerW);
  const y = (v: number) => padT + innerH - ((v - minV) / span) * innerH;

  const path = (getter: (d: Point) => number) =>
    data.map((d, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(getter(d)).toFixed(1)}`).join(" ");

  const areaPath = `${path((d) => d.equity_net)} L${x(data.length - 1).toFixed(1)},${(padT + innerH).toFixed(1)} L${x(0).toFixed(1)},${(padT + innerH).toFixed(1)} Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => minV + t * span);

  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-surface-raised/60 p-3 sm:p-4">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-56 w-full sm:h-64">
          <defs>
            <linearGradient id="mp-eq-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--mp-up)" stopOpacity="0.18" />
              <stop offset="100%" stopColor="var(--mp-up)" stopOpacity="0" />
            </linearGradient>
          </defs>

          {ticks.map((v, i) => (
            <g key={i}>
              <line
                x1={padL}
                y1={y(v)}
                x2={width - padR}
                y2={y(v)}
                stroke="var(--mp-hairline)"
                strokeWidth="1"
              />
              <text
                x={padL - 10}
                y={y(v) + 4}
                textAnchor="end"
                fill="var(--mp-ink-muted)"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                {(v / 1000).toFixed(1)}k
              </text>
            </g>
          ))}

          <path d={areaPath} fill="url(#mp-eq-fill)" />
          <path
            d={path((d) => d.equity_bh)}
            fill="none"
            stroke="var(--mp-ink-muted)"
            strokeWidth="1.4"
            strokeDasharray="4 4"
            opacity="0.7"
          />
          <path
            d={path((d) => d.equity_gross)}
            fill="none"
            stroke="var(--mp-accent)"
            strokeWidth="1.8"
            opacity="0.85"
          />
          <path d={path((d) => d.equity_net)} fill="none" stroke="var(--mp-up)" strokeWidth="2.4" />

          <text
            x={padL}
            y={height - 6}
            fill="var(--mp-ink-muted)"
            fontSize="10"
            fontFamily="JetBrains Mono, monospace"
          >
            {data[0].date}
          </text>
          <text
            x={width - padR}
            y={height - 6}
            textAnchor="end"
            fill="var(--mp-ink-muted)"
            fontSize="10"
            fontFamily="JetBrains Mono, monospace"
          >
            {data[data.length - 1].date}
          </text>
        </svg>
      </div>

      <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs font-medium text-ink-secondary">
        <span className="inline-flex items-center gap-2">
          <span className="h-0.5 w-4 rounded-full bg-up" /> Net (after Indian costs)
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-0.5 w-4 rounded-full bg-accent" /> Gross (zero cost)
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-0 w-4 border-t border-dashed border-ink-muted" /> Buy &amp; Hold (eq. weight)
        </span>
      </div>
    </div>
  );
}
