/**
 * 黄金温度计与宏观看板类型定义（严格对齐 sumly_go/docs/openapi.yaml）。
 */

export type MacroHistoryRange = "1y" | "3y" | "5y" | "all";
export type MacroExtendedRange = "1y" | "3y" | "5y" | "10y" | "all";
export type MacroDashboardTab = "temperature" | "treasury" | "panorama";
export type MacroTemperatureLevel = "freezing" | "cool" | "neutral" | "warm" | "hot";
export type MacroRegimeKind = "tailwind" | "neutral" | "headwind";
export type MacroFiscalLevel = "low" | "moderate" | "elevated" | "high" | "extreme";
export type MacroRealYieldLevel = "low" | "moderate" | "high";
export type MacroCotCrowdingLevel = "low" | "neutral" | "elevated" | "extreme";

export interface MacroDateValuePoint {
  date: string;
  value: number;
}

export interface MacroPillar {
  key: string;
  name: string;
  weight: number;
  score: number;
  available: boolean;
  stale: boolean;
  value: number | null;
  unit: string;
  as_of: string;
  note: string;
}

export interface MacroRegimeSummary {
  score: number;
  regime: MacroRegimeKind;
  label: string;
  summary: string;
  degraded?: boolean;
  missing_pillars?: string[];
  stale_pillars?: string[];
  pillars?: MacroPillar[];
}

export interface MacroActionGuide {
  signal: string;
  title: string;
  summary: string;
  dca_multiplier: number;
  dca_label: string;
  ma200_deviation_pct: number | null;
  ma200_note: string;
  domestic_premium_pct: number | null;
  domestic_premium_note: string;
  disclaimer: string;
}

export interface MacroTemperatureDimension {
  key: string;
  name: string;
  weight: number;
  score: number;
  available: boolean;
  status: string;
  summary: string;
  metrics: Record<string, number>;
}

export interface MacroGuideLevel {
  range: string;
  level: string;
  label: string;
  description: string;
}

export interface MacroGuideHelp {
  title: string;
  methodology: string;
  levels: MacroGuideLevel[];
  official_account_name?: string;
  official_account_note?: string;
}

export interface MacroTemperatureReport {
  as_of: string;
  model_version: string;
  degraded: boolean;
  missing_factors: string[];
  score: number;
  level: MacroTemperatureLevel;
  level_label: string;
  change_1d: number | null;
  change_5d: number | null;
  volatility_alert: boolean;
  volatility_note: string;
  macro_regime: MacroRegimeSummary;
  action_guide: MacroActionGuide;
  dimensions: MacroTemperatureDimension[];
  guide_help?: MacroGuideHelp | null;
}

export interface MacroTemperatureHistoryPoint {
  date: string;
  score: number;
  level: string;
  gold_price_usd: number | null;
}

export interface MacroTemperatureHistory {
  range: string;
  model_version: string;
  points: MacroTemperatureHistoryPoint[];
}

export interface MacroChangePeriod {
  window: "5d" | "20d" | "1w" | "4w" | "1m" | "3m" | "1q" | "yoy" | string;
  label_zh: string;
  value: number;
  base_date: string;
}

export interface MacroIndicatorSummary {
  series_id: string;
  name_zh: string;
  section: string;
  unit: string;
  frequency: string;
  source: string;
  gold_relation: string;
  plain_note: string;
  latest_date: string | null;
  latest_value: number | null;
  change_5d: number | null;
  change_20d: number | null;
  change_3m: number | null;
  change_yoy: number | null;
  percentile_3y: number | null;
  primary_change?: MacroChangePeriod | null;
  change_periods?: MacroChangePeriod[];
  percentile_window?: "3y" | "10y" | "all" | string;
  percentile_value?: number | null;
  percentile_obs_count?: number;
  sparkline: number[];
}

export interface MacroTreasurySummary {
  total_debt_trillion_usd: number | null;
  debt_change_yoy_trillion: number | null;
  debt_to_gdp_pct: number | null;
  interest_to_revenue_pct: number | null;
  fiscal_stress_score: number | null;
  fiscal_stress_as_of?: string;
  interest_ratio_as_of?: string;
  debt_to_gdp_as_of?: string;
  deficit_to_gdp_pct?: number | null;
  deficit_to_gdp_as_of?: string;
  fiscal_level?: MacroFiscalLevel;
  real_yield_level?: MacroRealYieldLevel;
  yield_10y_nominal_pct: number | null;
  yield_2y_nominal_pct: number | null;
  spread_10y_2y_pct: number | null;
  yield_10y_real_pct: number | null;
  breakeven_10y_pct: number | null;
  tlt_price: number | null;
  gold_impact_note: string;
}

export interface MacroTreasuryReport {
  as_of: string;
  summary: MacroTreasurySummary;
  cards: MacroIndicatorSummary[];
  debt_series: MacroDateValuePoint[];
  real_yield_series: MacroDateValuePoint[];
  nominal_yield_series: MacroDateValuePoint[];
}

export interface MacroIndicatorSection {
  id: string;
  kind?: "percentile" | "momentum" | "comparison" | string;
  score?: number;
  level?: MacroTemperatureLevel;
  score_basis?: string;
  scored_count?: number;
  name_zh: string;
  description: string;
  indicators: MacroIndicatorSummary[];
}

export interface MacroIndicatorsList {
  sections: MacroIndicatorSection[];
}

export interface MacroPercentileItem {
  window: string;
  percentile: number;
  observation_count: number;
}

export interface MacroIndicatorDetail extends MacroIndicatorSummary {
  range: string;
  percentiles: MacroPercentileItem[];
  last_synced_at: string | null;
  sync_status: "ok" | "error" | "skipped" | "pending" | "degraded" | string;
  observations: MacroDateValuePoint[];
}

export interface MacroCotPoint {
  date: string;
  mm_long: number;
  mm_short: number;
  mm_net: number;
  swap_long: number;
  swap_short: number;
  swap_net: number;
  open_interest: number;
  mm_net_ratio_pct: number | null;
}

export interface MacroCotSummary {
  mm_net_change_1w: number | null;
  mm_net_tonnes: number;
  mm_net_ratio_percentile_3y: number | null;
  percentile_window?: string;
  percentile_value?: number | null;
  percentile_obs_count?: number;
  crowding_level?: MacroCotCrowdingLevel;
}

export interface MacroGoldCotReport {
  series_id: string;
  range: string;
  latest: MacroCotPoint | null;
  summary: MacroCotSummary | null;
  points: MacroCotPoint[];
}
