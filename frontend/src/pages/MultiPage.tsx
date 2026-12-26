import { useEffect, useState } from "react";

type Cell = { signal: string; confidence: number; candle: string };
type Data = {
  updated: string | null;
  refreshing?: boolean;
  source?: string;
  timeframes: Record<string, { accuracy: number; baseline: number }>;
  signals: Record<string, Record<string, Cell>>;
};
const TFS = ["5m", "15m", "1h", "1d"];
const COLOR: Record<string, string> = { Up: "text-emerald-400", Down: "text-rose-400", Sideways: "text-amber-300" };
const BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

export function MultiPage() {
  const [data, setData] = useState<Data | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState(false);
  const [asked, setAsked] = useState(0);
  const [note, setNote] = useState("");

  const refresh = () =>
    fetch(`${BASE}/api/v1/multi/refresh`, { method: "POST" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((r) => {
        setNote(r.refreshing ? "" : "Just refreshed. Try again in a minute.");
        setAsked((n) => n + 1);
      })
      .catch(() => setNote("Refresh failed. Try again."));

  useEffect(() => {
    const load = () =>
      fetch(`${BASE}/api/v1/multi/signals`)
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d) => { setData(d); setError(false); })
        .catch(() => setError(true));
    load();
    const id = window.setInterval(load, 15_000);
    return () => window.clearInterval(id);
  }, [asked]);

  if (error && !data) return <p>Could not reach the API. Start marketpulse.multi.app.</p>;
  if (!data) return <p>Loading signals…</p>;
  if (!data.updated) return (
    <div className="space-y-3">
      <p>{data.refreshing ? "Fetching signals. This can take a few minutes." : "No signals yet."}</p>
      <button onClick={refresh} className="rounded bg-sky-600 px-4 py-2 text-sm font-semibold">Refresh now</button>
    </div>
  );

  const symbols = [...new Set(TFS.flatMap((t) => Object.keys(data.signals[t] ?? {})))]
    .filter((s) => s.includes(query.toUpperCase()))
    .sort();

  return (
    <section className="space-y-3">
      <h2 className="text-xl font-bold">Nifty 500 signals</h2>
      <p className="text-sm text-slate-400">
        Updated {data.updated} IST.{data.refreshing && " Refreshing now."} Data: {data.source ?? "Yahoo (delayed)"}.
        {error && " Connection lost, showing the last result."}
      </p>
      <button
        onClick={refresh}
        disabled={data.refreshing}
        className="rounded bg-sky-600 px-4 py-2 text-sm font-semibold disabled:opacity-50"
      >
        {data.refreshing ? "Refreshing…" : "Refresh now"}
      </button>
      {note && <p role="status" className="text-sm text-slate-400">{note}</p>}
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="Search stocks"
        placeholder="Search stock"
        className="w-full max-w-xs rounded border border-slate-700 bg-slate-900 px-3 py-2"
      />
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-700">
              <th className="py-2">Stock</th>
              {TFS.map((t) => {
                const r = data.timeframes[t];
                return (
                  <th key={t} className="px-3 py-2">
                    {t}
                    {r && (
                      <span className="block text-xs font-normal text-slate-400">
                        test {(r.accuracy * 100).toFixed(1)}%, simple guess {(r.baseline * 100).toFixed(1)}%
                      </span>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {symbols.map((s) => (
              <tr key={s} className="border-b border-slate-800">
                <td className="py-1.5 font-medium">{s.replace(".NS", "")}</td>
                {TFS.map((t) => {
                  const c = data.signals[t]?.[s];
                  return (
                    <td key={t} className={`px-3 ${COLOR[c?.signal ?? ""] ?? "text-slate-500"}`} title={c?.candle}>
                      {c ? c.signal : "No data"}
                      {c && COLOR[c.signal] && ` ${Math.round(c.confidence * 100)}%`}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
