interface Point {
  date: string;
  equity_net: number;
  equity_gross: number;
  equity_bh: number;
}

export function EquityCurveChart({ data }: { data: Point[] }) {
  if (!data.length) {
    return <p className="text-xs text-slate-400">No equity curve points saved.</p>;
  }

  const width = 760;
  const height = 250;
  const padL = 62;
  const padR = 16;
  const padT = 16;
  const padB = 30;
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

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => minV + t * span);

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-64 w-full">
        {ticks.map((v, i) => (
          <g key={i}>
            <line
              x1={padL}
              y1={y(v)}
              x2={width - padR}
              y2={y(v)}
              stroke="#1e293b"
              strokeWidth="1"
            />
            <text
              x={padL - 8}
              y={y(v) + 4}
              textAnchor="end"
              fill="#64748b"
              fontSize="10"
              fontFamily="monospace"
            >
              {(v / 1000).toFixed(1)}k
            </text>
          </g>
        ))}

        <path d={path((d) => d.equity_bh)} fill="none" stroke="#94a3b8" strokeWidth="1.5" strokeDasharray="4 3" />
        <path d={path((d) => d.equity_gross)} fill="none" stroke="#38bdf8" strokeWidth="1.8" />
        <path d={path((d) => d.equity_net)} fill="none" stroke="#34d399" strokeWidth="2.2" />

        <text x={padL} y={height - 8} fill="#64748b" fontSize="10" fontFamily="monospace">
          {data[0].date}
        </text>
        <text x={width - padR} y={height - 8} textAnchor="end" fill="#64748b" fontSize="10" fontFamily="monospace">
          {data[data.length - 1].date}
        </text>
      </svg>

      <div className="mt-2 flex flex-wrap gap-5 text-xs text-slate-300">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 bg-emerald-400" /> Net (after Indian costs)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 bg-sky-400" /> Gross (zero cost)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 border-t border-dashed border-slate-400" /> Buy &amp; Hold (eq. weight)
        </span>
      </div>
    </div>
  );
}
