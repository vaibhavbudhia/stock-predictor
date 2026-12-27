import type {
  BacktestDetail,
  BacktestListItem,
  DataStatusResponse,
  ExplanationResponse,
  HealthResponse,
  ModelBundleSummary,
  PerformanceResponse,
  PredictionContract,
  PredictionLogEntry,
  ScannerResponse,
} from "../types/api";

const BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const data = await res.json();
      detail = data.detail ?? JSON.stringify(data);
    } catch {
      /* ignore non-JSON error body */
    }
    throw new ApiError(res.status, detail);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<HealthResponse>("/health"),

  models: () =>
    request<{ models: ModelBundleSummary[]; disclaimer: string }>("/api/v1/models"),

  dataStatus: () => request<DataStatusResponse>("/api/v1/data-status"),

  scanner: (params: {
    timeframe?: string;
    model?: string;
    abstain_threshold?: number;
    min_margin?: number;
    allow_delayed?: boolean;
    signal_filter?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params.model) qs.set("model", params.model);
    if (params.timeframe) qs.set("timeframe", params.timeframe);
    if (params.abstain_threshold !== undefined)
      qs.set("abstain_threshold", String(params.abstain_threshold));
    if (params.min_margin !== undefined) qs.set("min_margin", String(params.min_margin));
    if (params.allow_delayed) qs.set("allow_delayed", "true");
    if (params.signal_filter) qs.set("signal_filter", params.signal_filter);
    return request<ScannerResponse>(`/api/v1/scanner?${qs.toString()}`);
  },

  prediction: (symbol: string, params?: { timeframe?: string; model?: string; allow_delayed?: boolean }) => {
    const qs = new URLSearchParams();
    if (params?.model) qs.set("model", params.model);
    if (params?.allow_delayed) qs.set("allow_delayed", "true");
    if (params?.timeframe) qs.set("timeframe", params.timeframe);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request<{ prediction: PredictionContract; logged: boolean; disclaimer: string }>(
      `/api/v1/predictions/${encodeURIComponent(symbol)}${suffix}`
    );
  },

  explanation: (symbol: string, params?: { timeframe?: string; model?: string; target_class?: string; top_k?: number }) => {
    const qs = new URLSearchParams();
    if (params?.model) qs.set("model", params.model);
    if (params?.target_class) qs.set("target_class", params.target_class);
    if (params?.top_k) qs.set("top_k", String(params.top_k));
    if (params?.timeframe) qs.set("timeframe", params.timeframe);
    return request<ExplanationResponse>(
      `/api/v1/explanations/${encodeURIComponent(symbol)}?${qs.toString()}`
    );
  },

  generatePredictions: (body: {
    model?: string;
    symbols?: string[];
    abstain_threshold?: number;
    min_margin?: number;
    allow_delayed?: boolean;
  }) =>
    request<{ count: number; inserted_into_log: number; items: PredictionContract[] }>(
      "/api/v1/predictions/generate",
      { method: "POST", body: JSON.stringify(body) }
    ),

  predictionHistory: (params?: { symbol?: string; signal?: string; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.symbol) qs.set("symbol", params.symbol);
    if (params?.signal) qs.set("signal", params.signal);
    if (params?.limit) qs.set("limit", String(params.limit));
    return request<{ count: number; items: PredictionLogEntry[] }>(
      `/api/v1/predictions?${qs.toString()}`
    );
  },

  resolvePredictions: () =>
    request<{ checked: number; resolved: number; skipped_pending: number }>(
      "/api/v1/predictions/resolve",
      { method: "POST" }
    ),

  performance: () => request<PerformanceResponse>("/api/v1/performance"),

  backtests: () =>
    request<{ count: number; items: BacktestListItem[] }>("/api/v1/backtests"),

  backtestDetail: (runId: string) =>
    request<BacktestDetail>(`/api/v1/backtests/${encodeURIComponent(runId)}`),
};
