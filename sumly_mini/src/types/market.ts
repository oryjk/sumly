/**
 * 行情类型定义。
 * DTO 字段按 sumly_go OpenAPI 的原始 snake_case 声明，
 * 不在传输层改���，避免与后端契约漂移。
 */

/** 行情口径：国内 Au99.99 / 国际伦敦金。 */
export type MarketBasis = "domestic" | "international";

/** 历史序列品种，与后端 sync 的 series 取值一致。 */
export type MarketSeries = "au9999" | "xauusd";

/** 原始单位：国内元/克，国际美元/金衡盎司。 */
export type MarketUnit = "CNY/g" | "USD/troy_oz";

/** 金衡盎司换算：1 盎司 = 31.1034768 克（与后端 domain.GramsPerTroyOunce 一致）。 */
export const GRAMS_PER_TROY_OUNCE = 31.1034768;

/** 报价超过该秒数视为过期，图表进入暂停。 */
export const QUOTE_STALE_SECONDS = 180;

/** 行情品种元数据（后端 GoldInstrument）。 */
export interface GoldInstrument {
  id: string;
  name: string;
  symbol: string;
  kind: "spot" | "future";
  currency: "CNY" | "USD";
  unit: MarketUnit;
  quote_source: string;
  daily_source: string;
  delay_seconds: number;
  exchange?: string;
  contract?: string;
}

/** 人民币涨跌口径（盘中时段 session 或全天 day）。 */
export interface QuoteMove {
  close: number | null;
  change: number | null;
  percent: number | null;
}

/** 后端统一提供的人民币每克盘口与沪伦价差展示字段。 */
export interface QuoteDisplay {
  open: number | null;
  high: number | null;
  low: number | null;
  session?: QuoteMove | null;
  day?: QuoteMove | null;
  international?: number | null;
  spread?: number | null;
  spread_pct?: number | null;
}

/** 报价响应 data。 */
export interface GoldQuote {
  symbol: string;
  price: number;
  open: number;
  high: number;
  low: number;
  prev_close: number;
  change: number;
  change_percent: number;
  /** 美元兑人民币中间价；0 表示不可用 */
  usd_cny: number;
  cny_per_gram: number;
  /** 上游报价时间，分钟精度 */
  source_time: string;
  instrument?: GoldInstrument;
  /** 服务端统一计算的人民币盘口与沪伦实时价差 */
  display?: QuoteDisplay | null;
}

/** 技术指标种类：主图叠加（MA/BOLL）与副图面板（MACD/RSI/KDJ）。 */
export type TechnicalKind = "MA" | "BOLL" | "MACD" | "RSI" | "KDJ";

/** 已收盘日线技术指标单日数据点（原生单位，展示时按口径折算）。 */
export interface TechnicalPoint {
  date: string;
  ma5: number | null;
  ma10: number | null;
  ma20: number | null;
  boll: [number, number, number] | null;
  macd: [number, number, number] | null;
  rsi: number | null;
  kdj: [number, number, number] | null;
}

export type MarketRegimeState = "ranging" | "trending_up" | "trending_down" | "transition" | "unknown";
export type MarketRegimeBreakout = "none" | "up" | "down" | "unknown";
export type OscillatorSuitability = "high" | "medium" | "low" | "unknown";

/** 后端基于全量日线计算的近 N 日走势形态与箱体区间。 */
export interface MarketRegime {
  state: MarketRegimeState;
  window_days: number;
  as_of_date?: string | null;
  adx14?: number | null;
  plus_di14?: number | null;
  minus_di14?: number | null;
  efficiency_ratio?: number | null;
  box_start_date?: string | null;
  box_end_date?: string | null;
  box_low?: number | null;
  box_high?: number | null;
  box_width_pct?: number | null;
  breakout_direction?: MarketRegimeBreakout;
  oscillator_suitability?: OscillatorSuitability;
}

/** GET /market/gold/instruments/{instrument}/technicals 响应 data。 */
export interface TechnicalSeries {
  instrument: string;
  unit: string;
  points: TechnicalPoint[];
  regime?: MarketRegime | null;
}

/** 实时走势的一个采样点。 */
export interface RealtimePoint {
  /** 服务端采样时间 */
  time: string;
  /** 上游报价时间（分钟精度） */
  source_time: string;
  price: number;
}

/** 实时走势响应 data。 */
export interface GoldRealtime {
  symbol: string;
  unit: string;
  /** 5 为五秒采样；60 为秒级历史缺失时的真实分钟记录回退 */
  interval_seconds: 5 | 60;
  window_seconds: number;
  points: RealtimePoint[];
}

/** 历史记录粒度。 */
export type Granularity = "annual" | "daily";

/** 一条历史记录或删除墓碑（后端 HistoryChange）。 */
export interface MarketSyncPoint {
  date: string;
  granularity: Granularity;
  open: number;
  high: number;
  low: number;
  close: number;
  source: string;
  deleted: boolean;
}

/** 增量同步响应 data（后端 HistorySync）。 */
export interface MarketSyncPage {
  series: string;
  unit: string;
  cursor: string;
  reset: boolean;
  points: MarketSyncPoint[];
}

/** 图表点的统一粒度标记，含实时。 */
export type ChartGranularity = "annual" | "daily" | "realtime";

/** 折算为人民币元/克后的图表点。 */
export interface ChartPoint {
  time: number;
  price: number;
  granularity: ChartGranularity;
  source: string;
}

/** 实时窗口状态。 */
export type RealtimeState = "live" | "paused" | "empty";
