export interface PaperPosition {
  symbol: string;
  quantity: number;
  avg_cost: number;
  market_price: number;
  cost_basis: number;
  market_value: number;
  unrealized_pnl: number;
  unrealized_pnl_pct: number;
}

export interface PaperOrder {
  order_id: string;
  user_id: string;
  symbol: string;
  side: "BUY" | "SELL";
  quantity: number;
  fill_price: number;
  gross_value: number;
  cost_preset: string;
  costs_inr: number;
  net_cash_delta: number;
  realized_pnl: number;
  status: string;
  note: string;
  created_at: string;
}

export interface PaperPortfolioResponse {
  user_id: string;
  mode: string;
  real_orders_enabled: boolean;
  initial_cash: number;
  cash_balance: number;
  holdings_value: number;
  total_equity: number;
  realized_pnl: number;
  unrealized_pnl: number;
  total_pnl: number;
  total_return_pct: number;
  total_costs_paid: number;
  position_count: number;
  positions: PaperPosition[];
  disclaimer: string;
}

export interface DriftReport {
  status: "insufficient_data" | "stable" | "watch" | "drift_detected";
  resolved_count: number;
  min_required: number;
  message: string;
  baseline?: { n: number; accuracy: number; log_loss: number; abstention_rate: number };
  recent?: { n: number; accuracy: number; log_loss: number; abstention_rate: number };
  accuracy_delta?: number;
  log_loss_delta?: number;
}

export interface MonitoringSummaryResponse {
  service: string;
  version: string;
  metrics: {
    started_utc: string;
    uptime_seconds: number;
    total_requests: number;
    error_requests: number;
    error_rate_pct: number;
    paper_orders_filled: number;
    ws_active_connections: number;
    latency_ms: {
      samples: number;
      avg: number;
      p50: number;
      p95: number;
      p99: number;
      max: number;
    };
    top_routes: Array<{ method: string; path: string; status: number; count: number }>;
  };
  drift: DriftReport;
}

export interface SecurityAuditResponse {
  overall_status: string;
  summary: { pass: number; warn: number; blocked_external: number; total: number };
  checks: Array<{
    id: string;
    label: string;
    status: "pass" | "warn" | "blocked_external";
    detail: string;
  }>;
}

export interface ComplianceReadinessResponse {
  beta_gate_status: string;
  commercial_launch_allowed: boolean;
  summary: Record<string, number>;
  criteria: Array<{
    area: string;
    status: "ready" | "partial" | "research_only" | "blocked_external";
    evidence: string;
    next_step: string;
  }>;
  disclaimer: string;
}
