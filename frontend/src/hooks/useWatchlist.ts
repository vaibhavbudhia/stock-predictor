import { useCallback, useEffect, useState } from "react";

const KEY = "marketpulse.watchlist.v1";

export function useWatchlist() {
  const [symbols, setSymbols] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? (JSON.parse(raw) as string[]) : ["RELIANCE.NS", "HDFCBANK.NS", "INFY.NS"];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(symbols));
    } catch {
      /* ignore storage errors */
    }
  }, [symbols]);

  const toggle = useCallback((symbol: string) => {
    setSymbols((prev) =>
      prev.includes(symbol) ? prev.filter((s) => s !== symbol) : [...prev, symbol]
    );
  }, []);

  const has = useCallback((symbol: string) => symbols.includes(symbol), [symbols]);

  return { symbols, toggle, has };
}
