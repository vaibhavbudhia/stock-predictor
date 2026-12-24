import { ApiError } from "./client";
import type {
  AlertsResponse,
  AuthResponse,
  AuthUser,
  FeedStatusResponse,
  IntradayResponse,
  JobsStatusResponse,
  JobState,
  QuotesResponse,
  UniverseResponse,
} from "../types/m5";

const BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

async function m5Request<T>(
  path: string,
  init?: RequestInit,
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${BASE}${path}`, { ...init, headers });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const data = await res.json();
      detail = data.detail ?? JSON.stringify(data);
    } catch {
      /* ignore */
    }
    throw new ApiError(res.status, detail);
  }
  return res.json() as Promise<T>;
}

export const m5Api = {
  // Universe
  universe: (params?: { tier?: string; sector?: string; q?: string }) => {
    const qs = new URLSearchParams();
    if (params?.tier) qs.set("tier", params.tier);
    if (params?.sector) qs.set("sector", params.sector);
    if (params?.q) qs.set("q", params.q);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return m5Request<UniverseResponse>(`/api/v1/universe${suffix}`);
  },

  // Auth
  register: (body: { email: string; password: string; display_name: string }) =>
    m5Request<AuthResponse>("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  login: (body: { email: string; password: string }) =>
    m5Request<AuthResponse>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  me: (token: string) =>
    m5Request<{ user: AuthUser; watchlist: string[]; jwt_secret_from_env: boolean }>(
      "/api/v1/auth/me",
      undefined,
      token
    ),

  // DB-backed Watchlist
  getWatchlist: (token: string) =>
    m5Request<{ user_id: string; count: number; symbols: string[] }>(
      "/api/v1/watchlist",
      undefined,
      token
    ),

  addWatchlist: (token: string, symbol: string) =>
    m5Request<{ user_id: string; count: number; symbols: string[] }>(
      "/api/v1/watchlist",
      { method: "POST", body: JSON.stringify({ symbol }) },
      token
    ),

  removeWatchlist: (token: string, symbol: string) =>
    m5Request<{ user_id: string; count: number; symbols: string[] }>(
      `/api/v1/watchlist/${encodeURIComponent(symbol)}`,
      { method: "DELETE" },
      token
    ),

  // Feeds
  feedStatus: () => m5Request<FeedStatusResponse>("/api/v1/feeds/status"),

  quotes: (symbols: string[]) =>
    m5Request<QuotesResponse>(
      `/api/v1/feeds/quotes?symbols=${encodeURIComponent(symbols.join(","))}`
    ),

  intraday: (symbol: string, interval: "5m" | "15m" | "1h" = "15m", limit = 48) =>
    m5Request<IntradayResponse>(
      `/api/v1/feeds/intraday/${encodeURIComponent(symbol)}?interval=${interval}&limit=${limit}`
    ),

  // Alerts
  alerts: (unreadOnly = false) =>
    m5Request<AlertsResponse>(`/api/v1/alerts?unread_only=${unreadOnly}`),

  ackAlert: (alertId: string) =>
    m5Request<{ alert_id: string; acknowledged: boolean; unread_count: number }>(
      `/api/v1/alerts/${encodeURIComponent(alertId)}/ack`,
      { method: "POST" }
    ),

  evaluateAlerts: (body?: { model?: string; allow_delayed?: boolean }) =>
    m5Request<{ symbols_checked: number; emitted_count: number; unread_count: number }>(
      "/api/v1/alerts/evaluate",
      { method: "POST", body: JSON.stringify(body ?? {}) }
    ),

  // Jobs
  jobsStatus: () => m5Request<JobsStatusResponse>("/api/v1/jobs/status"),

  runJob: (name: string) =>
    m5Request<JobState>(`/api/v1/jobs/${encodeURIComponent(name)}/run`, {
      method: "POST",
    }),
};

export function wsStreamUrl(): string {
  const apiBase = (import.meta.env.VITE_API_BASE_URL ?? "").trim();
  if (apiBase) {
    return apiBase.replace(/^http/, "ws").replace(/\/$/, "") + "/ws/stream";
  }
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}/ws/stream`;
}
