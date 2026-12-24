import { useEffect, useRef, useState } from "react";
import { wsStreamUrl } from "../api/m5Client";
import type { AlertRecord, QuoteSnapshot, WsEnvelope, WsHealthPayload } from "../types/m5";

export type StreamStatus = "connecting" | "live" | "disconnected";

export function useLiveStream() {
  const [status, setStatus] = useState<StreamStatus>("connecting");
  const [health, setHealth] = useState<WsHealthPayload | null>(null);
  const [quotes, setQuotes] = useState<Record<string, QuoteSnapshot>>({});
  const [lastAlerts, setLastAlerts] = useState<AlertRecord[]>([]);
  const [unreadAlerts, setUnreadAlerts] = useState<number>(0);
  const [lastEventUtc, setLastEventUtc] = useState<string | null>(null);
  const retryRef = useRef<number | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    let closed = false;

    const connect = () => {
      if (closed) return;
      setStatus("connecting");
      let ws: WebSocket;
      try {
        ws = new WebSocket(wsStreamUrl());
      } catch {
        setStatus("disconnected");
        retryRef.current = window.setTimeout(connect, 5000);
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        if (closed) return;
        setStatus("live");
        ws.send(
          JSON.stringify({
            action: "subscribe",
            channels: ["health", "quotes", "alerts", "signals"],
          })
        );
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data) as WsEnvelope;
          setLastEventUtc(msg.timestamp_utc);
          if (msg.channel === "health") {
            const h = msg.data as unknown as WsHealthPayload;
            setHealth(h);
            setUnreadAlerts(h.unread_alerts ?? 0);
          } else if (msg.channel === "quotes") {
            const list = (msg.data.quotes ?? []) as QuoteSnapshot[];
            if (Array.isArray(list)) {
              setQuotes((prev) => {
                const next = { ...prev };
                for (const q of list) next[q.symbol] = q;
                return next;
              });
            }
          } else if (msg.channel === "alerts") {
            const incoming = (msg.data.alerts ?? []) as AlertRecord[];
            if (Array.isArray(incoming) && incoming.length > 0) {
              setLastAlerts((prev) => [...incoming, ...prev].slice(0, 20));
            }
            if (typeof msg.data.unread_count === "number") {
              setUnreadAlerts(msg.data.unread_count);
            }
          }
        } catch {
          /* ignore malformed frame */
        }
      };

      ws.onclose = () => {
        if (closed) return;
        setStatus("disconnected");
        retryRef.current = window.setTimeout(connect, 4000);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();
    const pingId = window.setInterval(() => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ action: "ping" }));
      }
    }, 25_000);

    return () => {
      closed = true;
      window.clearInterval(pingId);
      if (retryRef.current !== null) window.clearTimeout(retryRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, []);

  return {
    status,
    health,
    quotes,
    lastAlerts,
    unreadAlerts,
    setUnreadAlerts,
    lastEventUtc,
  };
}
