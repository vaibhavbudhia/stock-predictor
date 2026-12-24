export type DataStatus = "fresh" | "delayed" | "incomplete" | "stale" | "unavailable";
export type SignalValue = "Bullish" | "Bearish" | "Neutral" | "No-signal";
export type PredictedClass = "down" | "sideways" | "up";

export interface DirectionProbabilities {
  down: number;
  sideways: number;
  up: number;
}

export interface UncertaintyInfo {
  entropy_normalized: number;
  margin: number;
  top_probability: number;
  level: "low" | "medium" | "high";
}

export interface OpportunityBreakdown {
  confidence: number;
  margin: number;
  directional: number;
  data_quality: number;
}

export interface PredictionContract {
  prediction_id: string;
  instrument_id: string;
  timeframe: string;
  prediction_timestamp: string;
  as_of_date: string;
  target_date: string;
  target_horizon: string;
  horizon_days: number;
  direction_probabilities: DirectionProbabilities;
  predicted_class: PredictedClass;
  expected_return: number | null;
  uncertainty: UncertaintyInfo;
  signal: SignalValue;
  signal_reason: string;
  opportunity_score: number;
  opportunity_breakdown: OpportunityBreakdown | null;
  model_name: string;
  model_version: string;
  model_verdict: string;
  feature_version: string;
  label_version: string;
  dataset_fingerprint: string | null;
  data_status: DataStatus;
  data_status_reason: string;
  expiry: string;
  research_only: boolean;
  key_features: Record<string, number>;
}

export interface PredictionOutcome {
  prediction_id: string;
  instrument_id: string;
  target_date: string;
  base_close: number;
  actual_close: number;
  realized_return: number;
  threshold_used: number;
  actual_class: PredictedClass;
  is_class_correct: boolean;
  is_signal_hit: boolean | null;
  log_loss: number;
  resolved_at: string;
}

export interface PredictionLogEntry {
  prediction: PredictionContract;
  outcome: PredictionOutcome | null;
}

export interface SymbolDataStatus {
  symbol: string;
  data_status: DataStatus;
  reason: string;
  expected_date: string;
  latest_date: string | null;
  stale_trading_days: number | null;
  row_count: number;
  quarantined_count: number;
}

export interface ModelBundleSummary {
  model_name: string;
  version: string;
  model_version: string;
  status: string;
  verdict: string;
  feature_version: string | null;
  label_version: string | null;
  dataset_fingerprint: string | null;
  calibration: string | null;
  created_utc: string | null;
  holdout_test_metrics_calibrated: Record<string, unknown>;
  label_config: Record<string, unknown>;
}

export interface HealthResponse {
  status: string;
  service: string;
  month: string;
  database_status: string;
  models_available: number;
  timestamp_ist: string;
  disclaimer: string;
}

export interface ScannerResponse {
  timeframe: string;
  model_version: string;
  count: number;
  actionable_count: number;
  abstained_count: number;
  logged: boolean;
  items: PredictionContract[];
  disclaimer: string;
}

export interface DataStatusResponse {
  items: SymbolDataStatus[];
  fresh_count: number;
  non_fresh_count: number;
  disclaimer: string;
}

export interface ExplanationItem {
  feature: string;
  label: string;
  value: number | null;
  contribution: number;
  direction: "supports" | "opposes" | "neutral";
}

export interface ExplanationResponse {
  instrument_id: string;
  as_of_date: string;
  model_name: string;
  model_version: string;
  model_verdict: string;
  explained_class: PredictedClass;
  method: string;
  unit: string;
  base_value: number;
  direction_probabilities: DirectionProbabilities;
  summary: string;
  contributions: ExplanationItem[];
  supporting_count: number;
  opposing_count: number;
  caveat: string;
  disclaimer: string;
}

export interface PerformanceResponse {
  total_logged: number;
  total_resolved: number;
  total_pending: number;
  coverage: number;
  metrics: {
    n: number;
    accuracy: number;
    balanced_accuracy: number;
    macro_f1: number;
    log_loss: number;
    brier: number;
    ece: number;
  } | null;
  majority_baseline_accuracy: number | null;
  signal_hit_rate: number | null;
  by_signal: Record<string, { n: number; hit_rate: number | null; mean_realized_return: number }>;
  by_symbol: Record<string, { n: number; class_accuracy: number; actionable_n: number; signal_hit_rate: number | null }>;
  by_model_version: Record<string, { n: number; class_accuracy: number; mean_log_loss: number; actionable_n: number; signal_hit_rate: number | null }>;
  disclaimer: string;
}

export interface BacktestListItem {
  run_id: string;
  model_name: string | null;
  period_start: string | null;
  period_end: string | null;
  cost_preset: string | null;
  net_total_return: number | null;
  net_sharpe: number | null;
  verdict: string | null;
  created_utc: string | null;
}

export interface StrategyMetrics {
  n_days: number;
  total_return: number;
  cagr: number;
  annualized_vol: number;
  sharpe: number;
  sortino: number;
  max_drawdown: number;
  max_drawdown_days: number;
  win_day_rate: number;
  ending_capital: number;
}

export interface BacktestDetail {
  run_id: string;
  model_name: string;
  proba_prefix: string;
  period_start: string;
  period_end: string;
  verdict: string;
  cost_model: { name: string; round_trip_bps: number; buy_cost_bps: number; sell_cost_bps: number };
  summary: {
    n_trades: number;
    total_turnover: number;
    total_cost_drag_pct: number;
    cost_drag_return_gap_pct: number;
    active_days_pct: number;
    avg_exposure_pct: number;
    liquidity_capped_orders: number;
    position_day_win_rate: number;
    profit_factor: number;
  };
  strategies: {
    net: StrategyMetrics;
    gross: StrategyMetrics;
    buy_and_hold_eq_weight: StrategyMetrics;
    no_trade_cash: StrategyMetrics;
  };
  regimes: Array<{
    regime: string;
    n_days: number;
    exposure_pct: number;
    net_total_return: number;
    net_sharpe: number;
    bh_total_return: number;
  }>;
  equity_curve: Array<{
    date: string;
    equity_net: number;
    equity_gross: number;
    equity_bh: number;
    n_positions: number;
  }>;
  disclaimer: string;
}
