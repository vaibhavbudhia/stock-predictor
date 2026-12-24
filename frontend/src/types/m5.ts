export interface AuthUser {
  user_id: string;
  email: string;
  display_name: string;
  role: string;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: AuthUser;
  jwt_secret_from_env: boolean;
}

export interface InstrumentInfo {
  symbol: string;
  name: string;
  sector: string;
  tier: "starter_10" | "nifty_50";
  exchange: string;
  in_starter_db: boolean;
}

export interface UniverseResponse {
  summary: {
    total_symbols: number;
    starter_10_count: number;
    in_db_count: number;
    sectors: Array<{ sector: string; count: number }>;
    note: string;
  };
  count: number;
  items: InstrumentInfo[];
  disclaimer: string;
}

export interface FeedStatusResponse {
  provider: string;
  feed_mode: string;
  delayed_minutes: number;
  is_licensed_commercial: boolean;
  supported_intervals: string[];
  intraday_ml_enabled: boolean;
  cache_ttl_seconds?: number;
  cached_quotes?: number;
  last_error?: string | null;
  notice: string;
  disclaimer: string;
}

export interface QuoteSnapshot {
  symbol: string;
  price: number;
  prev_close: number;
  change_pct: number;
  volume: number;
  timestamp_utc: string;
  source: string;
  feed_status: "live" | "delayed" | "simulated" | "unavailable";
  delayed_minutes: number;
  is_licensed_commercial: boolean;
}

export interface QuotesResponse {
  provider: string;
  feed_mode: string;
  is_licensed_commercial: boolean;
  count: number;
  items: QuoteSnapshot[];
  disclaimer: string;
}

export interface IntradayBar {
  timestamp_utc: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface IntradayResponse {
  symbol: string;
  interval: string;
  source: string;
  feed_status: string;
  is_licensed_commercial: boolean;
  model_inference_enabled: boolean;
  note: string;
  bars: IntradayBar[];
  disclaimer: string;
}

export interface AlertRecord {
  alert_id: string;
  symbol: string;
  alert_type: "signal_change" | "data_quality_drop" | "high_confidence";
  severity: "info" | "warning" | "critical";
  title: string;
  message: string;
  previous_state: string | null;
  new_state: string;
  model_version: string;
  as_of_date: string;
  created_at: string;
  acknowledged: boolean;
}

export interface AlertsResponse {
  count: number;
  unread_count: number;
  items: AlertRecord[];
}

export interface JobState {
  name: string;
  description: string;
  interval_seconds: number;
  run_count: number;
  error_count: number;
  last_run_utc: string | null;
  last_status: string;
  last_summary: Record<string, unknown> | null;
  last_error: string | null;
}

export interface JobsStatusResponse {
  running: boolean;
  backend: string;
  celery_ready: boolean;
  jobs: JobState[];
}

export interface WsHealthPayload {
  status: string;
  database_status: string;
  models_available: number;
  unread_alerts: number;
  feed_provider: string;
  feed_mode: string;
  connections: number;
  timestamp_ist: string;
}

export interface WsEnvelope {
  channel: "health" | "quotes" | "alerts" | "signals" | "subscribed" | "pong";
  timestamp_utc: string;
  data: Record<string, unknown>;
}
