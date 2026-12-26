import { ApiError } from "./client";
import type {
  ComplianceReadinessResponse,
  MonitoringSummaryResponse,
  PaperOrder,
  PaperPortfolioResponse,
  SecurityAuditResponse,
} from "../types/m6";

const BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

async function m6Request<T>(path: string, init?: RequestInit, token?: string | null): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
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

export const m6Api = {
  portfolio: (token: string) =>
    m6Request<PaperPortfolioResponse>("/api/v1/paper/portfolio", undefined, token),

  orders: (token: string, limit = 50) =>
    m6Request<{ count: number; mode: string; items: PaperOrder[] }>(
      `/api/v1/paper/orders?limit=${limit}`,
      undefined,
      token
    ),

  placeOrder: (
    token: string,
    body: {
      symbol: string;
      side: "BUY" | "SELL";
      quantity: number;
      price?: number;
      cost_preset: "india_delivery" | "india_intraday" | "zero";
      note?: string;
    }
  ) =>
    m6Request<{ order: PaperOrder; portfolio: PaperPortfolioResponse; price_source: string }>(
      "/api/v1/paper/orders",
      { method: "POST", body: JSON.stringify(body) },
      token
    ),

  resetPaper: (token: string, initial_cash = 100000) =>
    m6Request<PaperPortfolioResponse>(
      "/api/v1/paper/reset",
      { method: "POST", body: JSON.stringify({ initial_cash }) },
      token
    ),

  monitoringSummary: () => m6Request<MonitoringSummaryResponse>("/api/v1/monitoring/summary"),

  metricsText: async (): Promise<string> => {
    const res = await fetch(`${BASE}/metrics`);
    if (!res.ok) throw new ApiError(res.status, "Failed to fetch /metrics");
    return res.text();
  },

  securityAudit: () => m6Request<SecurityAuditResponse>("/api/v1/security/audit"),

  complianceReadiness: () =>
    m6Request<ComplianceReadinessResponse>("/api/v1/compliance/readiness"),
};
