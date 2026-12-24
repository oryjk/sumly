/**
 * 黄金温度计与宏观看板纯展示逻辑（对齐 sumly_ios 1.0.11 MacroModels / MacroSupplementaryGauges）。
 *
 * 约定：
 * - 零 Vue / DOM / uni 运行时依赖，所有函数可纯单测；
 * - 缺数据时一律展示 "—" 或明确空态文案，绝不自行补算；
 * - 全部文案客观描述历史分位、拥挤度与宏观状态，过滤任何投顾/买卖建议字样；
 * - 涨跌配色严格遵循国内红涨（--gold-color-up）绿跌（--gold-color-down）。
 */
import type {
  MacroActionGuide,
  MacroChangePeriod,
  MacroCotCrowdingLevel,
  MacroCotSummary,
  MacroDashboardTab,
  MacroExtendedRange,
  MacroFiscalLevel,
  MacroHistoryRange,
  MacroIndicatorDetail,
  MacroIndicatorSection,
  MacroIndicatorSummary,
  MacroPillar,
  MacroRealYieldLevel,
  MacroRegimeKind,
  MacroRegimeSummary,
  MacroTemperatureDimension,
  MacroTemperatureLevel,
  MacroTemperatureReport,
  MacroTreasuryReport,
} from "@/types/macro";

export const MACRO_DASHBOARD_TABS: ReadonlyArray<{ key: MacroDashboardTab; label: string }> = [
  { key: "temperature", label: "黄金温度" },
  { key: "treasury", label: "美国国债" },
  { key: "panorama", label: "宏观全景" },
];

export const MACRO_HISTORY_RANGES: ReadonlyArray<{ key: MacroHistoryRange; label: string }> = [
  { key: "1y", label: "1年" },
  { key: "3y", label: "3年" },
  { key: "5y", label: "5年" },
  { key: "all", label: "全部" },
];

export const MACRO_EXTENDED_RANGES: ReadonlyArray<{ key: MacroExtendedRange; label: string }> = [
  { key: "1y", label: "1年" },
  { key: "3y", label: "3年" },
  { key: "5y", label: "5年" },
  { key: "10y", label: "10年" },
  { key: "all", label: "全部" },
];

export const DEFAULT_MACRO_DISCLAIMER =
  "数据与温度模型基于公开宏观及市场统计测算，仅反映历史分位与市场热度状态，不构成任何投资建议。";

const ADVISORY_KEYWORDS: ReadonlyArray<string> = [
  "操作指南针",
  "逢低",
  "加配",
  "定投",
  "加仓",
  "减仓",
  "止盈",
  "建仓",
  "追高",
  "抄底",
  "知识星球",
  "付费社群",
  "建议",
  "适合",
  "划算",
  "黄金坑",
  "安全垫",
  "分批",
  "仓位",
  "买入",
  "卖出",
  "放慢节奏",
  "防守",
  "试探",
  "便宜",
  "贵",
  "买点",
  "卖点",
  "机会",
  "配置",
  "入场",
  "离场",
];

/** 短期交易热度（0~100°）与长期宏观背景（0~100分）双周期对照纯展示模型。 */
export interface MacroDualHorizonSummary {
  shortTermLevel: MacroTemperatureLevel;
  shortTermScore: number;
  shortTermLevelLabel: string;
  shortTermCompactTitle: string;
  shortTermState: string;
  shortTermCrowding: string;
  shortTermPlainNote: string;
  shortTermDetailNote: string;

  longTermRegime: MacroRegimeKind;
  longTermScore: number;
  longTermScoreText: string;
  longTermState: string;
  longTermPlainNote: string;
  longTermDetailNote: string;

  combinedPatternLabel: string;
  combinedSummary: string;
}

export interface MacroTreasuryPressureDriver {
  id: string;
  title: string;
  valueText: string;
  asOf: string | null;
  hasValue: boolean;
}

export interface MacroDimensionMetricEntry {
  key: string;
  label: string;
  valueText: string;
}

export interface MacroSectionScorePresentation {
  hasScore: boolean;
  scoreText: string;
  basisLabel: string;
  colorToken: string;
  bgToken: string;
  isMomentum: boolean;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function clampedTemperatureScore(score: number): number {
  if (!isFiniteNumber(score)) return 0;
  return Math.min(Math.max(score, 0), 100);
}

export function temperatureLevelFromScore(score: number): MacroTemperatureLevel {
  if (!isFiniteNumber(score)) return "neutral";
  if (score < 20) return "freezing";
  if (score < 40) return "cool";
  if (score < 60) return "neutral";
  if (score < 80) return "warm";
  return "hot";
}

export function normalizeTemperatureLevel(raw: string | null | undefined): MacroTemperatureLevel {
  const lower = (raw ?? "").trim().toLowerCase();
  if (lower === "freezing" || lower === "cool" || lower === "neutral" || lower === "warm" || lower === "hot") {
    return lower;
  }
  return "neutral";
}

export function temperatureLevelLabel(level: MacroTemperatureLevel, fallback?: string | null): string {
  const trimmed = (fallback ?? "").trim();
  if (trimmed && !containsAdvisoryTerms(trimmed)) return trimmed;
  switch (level) {
    case "freezing":
      return "极冷区间";
    case "cool":
      return "偏冷区间";
    case "neutral":
      return "中性区间";
    case "warm":
      return "偏热区间";
    case "hot":
      return "极热区间";
  }
}

export function temperatureColorToken(level: MacroTemperatureLevel): string {
  switch (level) {
    case "freezing":
      return "var(--gold-color-temp-freezing)";
    case "cool":
      return "var(--gold-color-temp-cool)";
    case "neutral":
      return "var(--gold-color-temp-neutral)";
    case "warm":
      return "var(--gold-color-temp-warm)";
    case "hot":
      return "var(--gold-color-temp-hot)";
  }
}

export function temperatureBgToken(level: MacroTemperatureLevel): string {
  switch (level) {
    case "freezing":
      return "var(--gold-color-freezing-bg)";
    case "cool":
      return "var(--gold-color-down-bg)";
    case "neutral":
      return "var(--gold-color-accent-bg)";
    case "warm":
      return "var(--gold-color-warm-bg)";
    case "hot":
      return "var(--gold-color-up-bg)";
  }
}

/** Canvas 绘制专用色值（与 gold-tokens.css 语义温度色一致）。 */
export function temperatureCanvasColor(level: MacroTemperatureLevel): string {
  switch (level) {
    case "freezing":
      return "#56b4e9";
    case "cool":
      return "#3dd68c";
    case "neutral":
      return "#ffe08a";
    case "warm":
      return "#f59e0b";
    case "hot":
      return "#ff5d5d";
  }
}

export function temperatureColorTokenForScore(score: number | null | undefined): string {
  if (!isFiniteNumber(score)) return "var(--gold-color-text-muted)";
  return temperatureColorToken(temperatureLevelFromScore(score));
}

export function temperatureBgTokenForScore(score: number | null | undefined): string {
  if (!isFiniteNumber(score)) return "var(--gold-color-surface-elevated)";
  return temperatureBgToken(temperatureLevelFromScore(score));
}

/** 判断黄金温度报告是否已完成冷启动同步并拥有有效观测数据。 */
export function hasAvailableTemperatureData(report: MacroTemperatureReport | null | undefined): boolean {
  if (!report) return false;
  if (!(report.as_of ?? "").trim()) return false;
  if (Array.isArray(report.dimensions) && report.dimensions.length > 0) {
    return report.dimensions.some((item) => item.available);
  }
  return isFiniteNumber(report.score);
}

// ============================================================================
// 长期宏观背景与正交五支柱
// ============================================================================

export function normalizeRegimeKind(raw: string | null | undefined): MacroRegimeKind {
  const lower = (raw ?? "").trim().toLowerCase();
  if (lower === "tailwind" || lower === "neutral" || lower === "headwind") {
    return lower;
  }
  return "neutral";
}

export function regimeLabel(regime: MacroRegimeKind, fallback?: string | null): string {
  const trimmed = (fallback ?? "").trim();
  if (trimmed && !containsAdvisoryTerms(trimmed)) return trimmed;
  switch (regime) {
    case "tailwind":
      return "支撑偏强";
    case "neutral":
      return "背景中性";
    case "headwind":
      return "支撑偏弱";
  }
}

export function regimeColorToken(regime: MacroRegimeKind): string {
  switch (regime) {
    case "tailwind":
      return "var(--gold-color-accent)";
    case "neutral":
      return "var(--gold-color-text-secondary)";
    case "headwind":
      return "var(--gold-color-temp-freezing)";
  }
}

export function regimeBgToken(regime: MacroRegimeKind): string {
  switch (regime) {
    case "tailwind":
      return "var(--gold-color-accent-bg)";
    case "neutral":
      return "var(--gold-color-surface-elevated)";
    case "headwind":
      return "var(--gold-color-freezing-bg)";
  }
}

export function pillarDisplayName(pillar: Pick<MacroPillar, "key" | "name">): string {
  switch (pillar.key) {
    case "debt_to_gdp":
      return "联邦债务 / GDP";
    case "fiscal_burden":
      return "财政负担";
    case "cb_gold_net":
      return "全球央行净购金";
    case "usd_reserve_share":
      return "美元全球外储占比";
    case "real_yield_10y":
      return "10Y TIPS 实际收益率";
    default: {
      const trimmed = (pillar.name ?? "").trim();
      return trimmed || pillar.key;
    }
  }
}

export function isPillarStale(pillar: MacroPillar, regime?: MacroRegimeSummary | null): boolean {
  if (pillar.stale) return true;
  return Boolean(regime?.stale_pillars?.includes(pillar.key));
}

export function formatPillarWeight(weight: number | null | undefined): string {
  if (!isFiniteNumber(weight)) return "—";
  return `${Math.round(weight * 100)}%`;
}

export function formatPillarScore(pillar: Pick<MacroPillar, "available" | "score">): string {
  if (!pillar.available || !isFiniteNumber(pillar.score)) return "—";
  return clampedTemperatureScore(pillar.score).toFixed(1);
}

// ============================================================================
// 短长双周期对比总结（对齐 MacroDualHorizonSummary）
// ============================================================================

export function containsAdvisoryTerms(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  return ADVISORY_KEYWORDS.some((keyword) => trimmed.includes(keyword));
}

const SHORT_TERM_COPY: Record<
  MacroTemperatureLevel,
  { compactTitle: string; state: string; crowding: string; plainNote: string; detailNote: string }
> = {
  freezing: {
    compactTitle: "极冷 · 交投清淡",
    state: "交投极冷",
    crowding: "拥挤度极低",
    plainNote: "近期交投极冷，市场关注度低迷",
    detailNote: "短期五维热度处于近 3 年极低分位，市场交投清淡、拥挤度极低。",
  },
  cool: {
    compactTitle: "偏冷 · 拥挤度低",
    state: "交投偏冷",
    crowding: "拥挤度较低",
    plainNote: "近期交投偏冷，市场情绪未过热",
    detailNote: "短期五维热度处于近 3 年偏低分位，交易拥挤度较低、情绪尚未过热。",
  },
  neutral: {
    compactTitle: "中性 · 多空均衡",
    state: "热度适中",
    crowding: "热度均衡",
    plainNote: "近期交投平稳，多空力量较均衡",
    detailNote: "短期五维热度处于近 3 年中位区间，多空力量与交投活跃度相对均衡。",
  },
  warm: {
    compactTitle: "偏热 · 关注升温",
    state: "交投偏热",
    crowding: "关注度偏高",
    plainNote: "近期交投升温，资金关注度偏高",
    detailNote: "短期五维热度处于近 3 年偏高分位，资金关注度升温、交投活跃度偏高。",
  },
  hot: {
    compactTitle: "过热 · 拥挤度高",
    state: "交易过热",
    crowding: "拥挤度偏高",
    plainNote: "近期交投过热，多头拥挤度偏高",
    detailNote: "短期五维热度处于近 3 年高位区间，短期偏离与多头拥挤度均处于高位。",
  },
};

const LONG_TERM_COPY: Record<
  MacroRegimeKind,
  { state: string; plainNote: string; detailNote: string }
> = {
  tailwind: {
    state: "支撑偏强",
    plainNote: "美债与央行购金等长期支撑较强",
    detailNote: "美债规模、财政压力与央行购金等长期宏观指标整体偏强，中长期基本面支撑较强。",
  },
  neutral: {
    state: "背景中性",
    plainNote: "实际利率与美债等长期因素均衡",
    detailNote: "实际利率水平与美债规模、央行购金等长期宏观指标力量相对均衡，整体处于中性背景。",
  },
  headwind: {
    state: "支撑偏弱",
    plainNote: "实际利率偏高等使长期背景偏弱",
    detailNote: "实际利率水平相对偏高且财政与外储端驱动偏弱，中长期宏观支撑相对偏弱。",
  },
};

const COMBINED_PATTERNS: Record<
  `${MacroTemperatureLevel}:${MacroRegimeKind}`,
  { label: string; summary: string }
> = {
  "freezing:tailwind": {
    label: "极冷长强",
    summary: "短期交投极冷、拥挤度处于近 3 年极低分位，而长期美债与央行购金等宏观支撑偏强，短长周期呈现明显错位。",
  },
  "freezing:neutral": {
    label: "极冷长平",
    summary: "短期交投极冷、市场关注度低迷，同时长期实际利率与美债等宏观背景处于中性常态。",
  },
  "freezing:headwind": {
    label: "极冷长弱",
    summary: "短期交投极冷、市场活跃度处于近 3 年低位，同时长期宏观指标支撑偏弱，短期低迷与长期偏弱并存。",
  },
  "cool:tailwind": {
    label: "短冷长强",
    summary: "短期交投偏冷、交易拥挤度较低，而长期美债与央行购金等宏观支撑依然偏强，短长周期呈现温和错位。",
  },
  "cool:neutral": {
    label: "短冷长平",
    summary: "短期交投偏冷、交易拥挤度较低，同时长期宏观基本面各项指标力量相对均衡。",
  },
  "cool:headwind": {
    label: "短冷长弱",
    summary: "短期交投偏冷、交易活跃度偏低，同时长期实际利率与财政端等宏观支撑整体偏弱。",
  },
  "neutral:tailwind": {
    label: "短平长强",
    summary: "短期交投热度适中、多空力量相对均衡，同时长期美债与央行购金等宏观指标整体偏强。",
  },
  "neutral:neutral": {
    label: "双端中性",
    summary: "短期交易热度与长期宏观背景均处于近 3 年中位常态，市场多空与基本面力量相对均衡。",
  },
  "neutral:headwind": {
    label: "短平长弱",
    summary: "短期交投热度适中、多空力量均衡，但长期实际利率等宏观指标支撑相对偏弱。",
  },
  "warm:tailwind": {
    label: "短热长强",
    summary: "短期交投升温、资金关注度偏高，同时长期美债与央行购金等宏观支撑偏强，短长周期同步偏强。",
  },
  "warm:neutral": {
    label: "短热长平",
    summary: "短期交投偏热、资金关注度处于近 3 年偏高分位，而长期宏观基本面整体处于中性常态。",
  },
  "warm:headwind": {
    label: "短热长弱",
    summary: "短期交投偏热、资金关注度升温，但长期宏观指标支撑偏弱，短长周期呈现错位特征。",
  },
  "hot:tailwind": {
    label: "过热长强",
    summary: "短期交投过热、多头拥挤度处于近 3 年高位，虽有长期宏观支撑偏强，历史同期短期振幅往往放大。",
  },
  "hot:neutral": {
    label: "过热长平",
    summary: "短期交投过热、多头拥挤度处于近 3 年高位，长期宏观背景处于中性常态，历史同期短期波动往往放大。",
  },
  "hot:headwind": {
    label: "过热长弱",
    summary: "短期交投过热、多头拥挤度处于近 3 年高位，且长期宏观支撑偏弱，短长周期明显错位，历史同期波动往往放大。",
  },
};

export function buildDualHorizonSummary(
  levelInput: MacroTemperatureLevel | string,
  shortScore: number,
  regimeInput: MacroRegimeKind | string,
  longScore: number,
): MacroDualHorizonSummary {
  const level = normalizeTemperatureLevel(levelInput);
  const regime = normalizeRegimeKind(regimeInput);
  const clampedShort = clampedTemperatureScore(shortScore);
  const clampedLong = clampedTemperatureScore(longScore);
  const shortCopy = SHORT_TERM_COPY[level];
  const longCopy = LONG_TERM_COPY[regime];
  const combined = COMBINED_PATTERNS[`${level}:${regime}`];

  return {
    shortTermLevel: level,
    shortTermScore: clampedShort,
    shortTermLevelLabel: temperatureLevelLabel(level),
    shortTermCompactTitle: shortCopy.compactTitle,
    shortTermState: shortCopy.state,
    shortTermCrowding: shortCopy.crowding,
    shortTermPlainNote: shortCopy.plainNote,
    shortTermDetailNote: shortCopy.detailNote,
    longTermRegime: regime,
    longTermScore: clampedLong,
    longTermScoreText: `${Math.round(clampedLong)}分`,
    longTermState: longCopy.state,
    longTermPlainNote: longCopy.plainNote,
    longTermDetailNote: longCopy.detailNote,
    combinedPatternLabel: combined.label,
    combinedSummary: combined.summary,
  };
}

export function dualHorizonSummaryForReport(report: MacroTemperatureReport): MacroDualHorizonSummary {
  return buildDualHorizonSummary(
    report.level,
    report.score,
    report.macro_regime?.regime ?? "neutral",
    report.macro_regime?.score ?? 0,
  );
}

export function objectiveVolatilityNote(report: MacroTemperatureReport): string {
  const trimmed = (report.volatility_note ?? "").trim();
  if (trimmed && !containsAdvisoryTerms(trimmed)) return trimmed;
  return "黄金隐含波动率处于近 3 年偏高分位，历史同期短期振幅往往放大。";
}

export function objectiveMa200Note(guide: MacroActionGuide | null | undefined): string {
  const trimmed = (guide?.ma200_note ?? "").trim();
  if (trimmed && !containsAdvisoryTerms(trimmed)) return trimmed;
  if (!isFiniteNumber(guide?.ma200_deviation_pct)) {
    return "暂无 200 日均线偏离统计";
  }
  return `200日均线偏离 ${formatPercent(guide?.ma200_deviation_pct, true)}`;
}

export function objectiveDomesticPremiumNote(guide: MacroActionGuide | null | undefined): string {
  const trimmed = (guide?.domestic_premium_note ?? "").trim();
  if (trimmed && !containsAdvisoryTerms(trimmed)) return trimmed;
  if (!isFiniteNumber(guide?.domestic_premium_pct)) {
    return "暂无上海金溢价统计";
  }
  return `上海金溢价率 ${formatPercent(guide?.domestic_premium_pct, true)}`;
}

export function objectiveDisclaimer(guide: MacroActionGuide | null | undefined): string {
  const trimmed = (guide?.disclaimer ?? "").trim();
  return trimmed || DEFAULT_MACRO_DISCLAIMER;
}

// ============================================================================
// 短期五维因子格式化
// ============================================================================

export function factorDisplayName(key: string): string {
  switch (key.trim().toLowerCase()) {
    case "trend_momentum":
      return "趋势与动量";
    case "positioning":
      return "期货持仓拥挤度";
    case "domestic_premium":
      return "国内金价溢价";
    case "flow_cross_asset":
      return "资金流与跨资产";
    case "macro_pulse":
      return "宏观脉冲";
    default:
      return key;
  }
}

export function dimensionDisplayName(dim: MacroTemperatureDimension): string {
  const trimmed = (dim.name ?? "").trim();
  return trimmed || factorDisplayName(dim.key);
}

export function dimensionDisplaySummary(dim: MacroTemperatureDimension): string {
  const trimmed = (dim.summary ?? "").trim();
  if (trimmed && !containsAdvisoryTerms(trimmed)) return trimmed;
  if (!dim.available) {
    return "该维度历史样本不足或暂未同步，已自动降级并按其余维度重分配权重。";
  }
  return `维度读数 ${clampedTemperatureScore(dim.score).toFixed(1)}°`;
}

const DIMENSION_METRIC_META: Record<string, { label: string; unit: string; signed?: boolean }> = {
  ma200_deviation_pct: { label: "200日均线偏离", unit: "%", signed: true },
  ma200_dev: { label: "200日均线偏离", unit: "%", signed: true },
  rsi14: { label: "14日 RSI", unit: "score" },
  rsi_14: { label: "14日 RSI", unit: "score" },
  return_20d_pct: { label: "20日涨跌幅", unit: "%", signed: true },
  mm_net_ratio_pct: { label: "基金净多占比", unit: "%" },
  mm_net_contracts: { label: "基金净多头寸", unit: "contracts" },
  mm_net_percentile_3y: { label: "净多3年分位", unit: "%" },
  shanghai_premium_pct: { label: "上海金溢价", unit: "%", signed: true },
  shanghai_premium_cny_g: { label: "上海金溢价(元/克)", unit: "cny/g", signed: true },
  gld_flow_20d_pct: { label: "ETF 20日持仓变化", unit: "%", signed: true },
  gold_silver_ratio: { label: "金银比", unit: "ratio" },
  gold_oil_ratio: { label: "金油比", unit: "ratio" },
  real_yield_20d_change: { label: "实际利率20日变动", unit: "%", signed: true },
  dxy_20d_change_pct: { label: "美元指数20日变动", unit: "%", signed: true },
  gvz: { label: "黄金波动率(GVZ)", unit: "index" },
};

export function dimensionMetricEntries(dim: MacroTemperatureDimension): MacroDimensionMetricEntry[] {
  const metrics = dim.metrics;
  if (!metrics || typeof metrics !== "object") return [];
  const entries: MacroDimensionMetricEntry[] = [];
  for (const [key, value] of Object.entries(metrics)) {
    if (!isFiniteNumber(value)) continue;
    const meta = DIMENSION_METRIC_META[key];
    if (meta) {
      const valueText =
        meta.unit === "%"
          ? formatPercent(value, Boolean(meta.signed))
          : formatValue(value, meta.unit);
      entries.push({ key, label: meta.label, valueText });
    } else {
      entries.push({ key, label: key, valueText: value.toFixed(2) });
    }
  }
  return entries;
}

// ============================================================================
// 美国国债：财政压力 5 档与实际利率 3 档
// ============================================================================

export function fiscalLevelLabel(level?: MacroFiscalLevel | string | null): string {
  switch ((level ?? "").trim().toLowerCase()) {
    case "low":
      return "压力偏低";
    case "moderate":
      return "温和区间";
    case "elevated":
      return "压力偏高";
    case "high":
      return "高压区间";
    case "extreme":
      return "极高压力";
    default:
      return "待同步";
  }
}

export function fiscalLevelColorToken(level?: MacroFiscalLevel | string | null): string {
  switch ((level ?? "").trim().toLowerCase()) {
    case "low":
      return "var(--gold-color-temp-freezing)";
    case "moderate":
      return "var(--gold-color-accent-soft)";
    case "elevated":
      return "var(--gold-color-accent)";
    case "high":
      return "var(--gold-color-temp-warm)";
    case "extreme":
      return "var(--gold-color-temp-hot)";
    default:
      return "var(--gold-color-text-muted)";
  }
}

export function fiscalLevelBgToken(level?: MacroFiscalLevel | string | null): string {
  switch ((level ?? "").trim().toLowerCase()) {
    case "low":
      return "var(--gold-color-freezing-bg)";
    case "moderate":
    case "elevated":
      return "var(--gold-color-accent-bg)";
    case "high":
      return "var(--gold-color-warm-bg)";
    case "extreme":
      return "var(--gold-color-up-bg)";
    default:
      return "var(--gold-color-surface-elevated)";
  }
}

export function fiscalLevelNote(level?: MacroFiscalLevel | string | null): string {
  switch ((level ?? "").trim().toLowerCase()) {
    case "low":
      return "当前美国财政压力处于低位，债务与付息负担相对可控，美元长期信用面较为平稳。";
    case "moderate":
      return "当前美国财政压力处于温和区间，偿债支出与债务比率处于常规范围，长期信用压力相对缓和。";
    case "elevated":
      return "当前美国财政压力处于偏高区间，债务扩张与付息支出逐步抬升，黄金的长期信用对冲属性受关注。";
    case "high":
      return "当前美国财政压力处于高压区间，联邦偿债负担与美元信用承压较明显，反映黄金长期信用属性偏强。";
    case "extreme":
      return "当前美国财政压力处于极高区间，债务规模与利息支出占比均处历史高位，美元信用压力持续凸显。";
    default:
      return "财政压力指数待同步，待美国财政部与美联储基础数据更新后自动计算呈现。";
  }
}

export function realYieldLevelLabel(level?: MacroRealYieldLevel | string | null): string {
  switch ((level ?? "").trim().toLowerCase()) {
    case "low":
      return "实际利率偏低";
    case "moderate":
      return "实际利率温和";
    case "high":
      return "实际利率偏高";
    default:
      return "待同步";
  }
}

export function realYieldLevelColorToken(level?: MacroRealYieldLevel | string | null): string {
  switch ((level ?? "").trim().toLowerCase()) {
    case "low":
      return "var(--gold-color-temp-cool)";
    case "moderate":
      return "var(--gold-color-accent-soft)";
    case "high":
      return "var(--gold-color-temp-hot)";
    default:
      return "var(--gold-color-text-muted)";
  }
}

export function realYieldLevelBgToken(level?: MacroRealYieldLevel | string | null): string {
  switch ((level ?? "").trim().toLowerCase()) {
    case "low":
      return "var(--gold-color-down-bg)";
    case "moderate":
      return "var(--gold-color-accent-bg)";
    case "high":
      return "var(--gold-color-up-bg)";
    default:
      return "var(--gold-color-surface-elevated)";
  }
}

export function realYieldLevelNote(
  level?: MacroRealYieldLevel | string | null,
  realYieldPct?: number | null,
): string {
  const valueText = formatPercent(realYieldPct);
  switch ((level ?? "").trim().toLowerCase()) {
    case "low":
      return `10Y 实际利率 ${valueText} 处于偏低区间，持有无息黄金的机会成本较低。`;
    case "moderate":
      return `10Y 实际利率 ${valueText} 处于温和区间，利率端对黄金的压制与支撑相对均衡。`;
    case "high":
      return `10Y 实际利率 ${valueText} 处于偏高区间，无风险真实收益较高，持有黄金的利率成本偏高。`;
    default:
      return "10Y 美债实际利率待同步，更新后自动展示分档状态与机会成本说明。";
  }
}

function findCardBySeriesIds(
  cards: MacroIndicatorSummary[],
  ids: string[],
): MacroIndicatorSummary | undefined {
  for (const target of ids) {
    const upper = target.toUpperCase();
    const hit = cards.find((card) => card.series_id.toUpperCase() === upper && isFiniteNumber(card.latest_value));
    if (hit) return hit;
  }
  return undefined;
}

export function resolveTreasuryFiscalScore(report: MacroTreasuryReport): number | null {
  if (isFiniteNumber(report.summary.fiscal_stress_score)) {
    return clampedTemperatureScore(report.summary.fiscal_stress_score);
  }
  const fallback = findCardBySeriesIds(report.cards ?? [], ["FISCAL_STRESS"]);
  if (fallback && isFiniteNumber(fallback.latest_value)) {
    return clampedTemperatureScore(fallback.latest_value);
  }
  return null;
}

export function buildTreasuryPressureDrivers(report: MacroTreasuryReport): MacroTreasuryPressureDriver[] {
  const summary = report.summary;
  const cards = report.cards ?? [];

  const reading = (
    value: number | null | undefined,
    date: string | null | undefined,
    ids: string[],
  ): { value: number | null; asOf: string | null } => {
    const card = findCardBySeriesIds(cards, ids);
    if (isFiniteNumber(value)) {
      return { value, asOf: (date && date.trim()) || card?.latest_date || null };
    }
    if (card && isFiniteNumber(card.latest_value)) {
      return { value: card.latest_value, asOf: card.latest_date };
    }
    return { value: null, asOf: null };
  };

  const debt = reading(summary.debt_to_gdp_pct, summary.debt_to_gdp_as_of, ["GFDEGDQ188S"]);
  const interest = reading(summary.interest_to_revenue_pct, summary.interest_ratio_as_of, ["INTEREST_RATIO"]);
  const deficit = reading(summary.deficit_to_gdp_pct, summary.deficit_to_gdp_as_of, ["FYFSGDA188S"]);
  const total = reading(summary.total_debt_trillion_usd, null, ["US_DEBT_DAILY", "GFDEBTN"]);

  const thirdDriver: MacroTreasuryPressureDriver =
    deficit.value !== null
      ? {
          id: "deficit_to_gdp",
          title: "财政赤字 / GDP",
          valueText: formatPercent(deficit.value),
          asOf: deficit.asOf,
          hasValue: true,
        }
      : {
          id: "total_debt",
          title: "国债总规模",
          valueText: formatTrillionUSD(total.value),
          asOf: total.asOf,
          hasValue: total.value !== null,
        };

  return [
    {
      id: "debt_to_gdp",
      title: "债务 / GDP",
      valueText: formatPercent(debt.value),
      asOf: debt.asOf,
      hasValue: debt.value !== null,
    },
    {
      id: "interest_to_revenue",
      title: "付息 / 财政收入",
      valueText: formatPercent(interest.value),
      asOf: interest.asOf,
      hasValue: interest.value !== null,
    },
    thirdDriver,
  ];
}

export function hasAnyTreasuryData(report: MacroTreasuryReport | null | undefined): boolean {
  if (!report) return false;
  const s = report.summary;
  return (
    isFiniteNumber(s?.total_debt_trillion_usd) ||
    isFiniteNumber(s?.yield_10y_real_pct) ||
    isFiniteNumber(s?.yield_10y_nominal_pct) ||
    (report.debt_series?.length ?? 0) > 0 ||
    (report.real_yield_series?.length ?? 0) > 0 ||
    (report.nominal_yield_series?.length ?? 0) > 0 ||
    (report.cards?.length ?? 0) > 0
  );
}

// ============================================================================
// CFTC 黄金期货 COT 拥挤度与格式化
// ============================================================================

export function cotCrowdingLabel(level?: MacroCotCrowdingLevel | string | null): string {
  switch ((level ?? "").trim().toLowerCase()) {
    case "low":
      return "筹码偏轻";
    case "neutral":
      return "中性均衡";
    case "elevated":
      return "多头偏拥挤";
    case "extreme":
      return "极度拥挤";
    default:
      return "待同步";
  }
}

export function cotCrowdingColorToken(level?: MacroCotCrowdingLevel | string | null): string {
  switch ((level ?? "").trim().toLowerCase()) {
    case "low":
      return "var(--gold-color-temp-cool)";
    case "neutral":
      return "var(--gold-color-accent-soft)";
    case "elevated":
      return "var(--gold-color-temp-warm)";
    case "extreme":
      return "var(--gold-color-temp-hot)";
    default:
      return "var(--gold-color-text-muted)";
  }
}

export function cotCrowdingBgToken(level?: MacroCotCrowdingLevel | string | null): string {
  switch ((level ?? "").trim().toLowerCase()) {
    case "low":
      return "var(--gold-color-down-bg)";
    case "neutral":
      return "var(--gold-color-accent-bg)";
    case "elevated":
      return "var(--gold-color-warm-bg)";
    case "extreme":
      return "var(--gold-color-up-bg)";
    default:
      return "var(--gold-color-surface-elevated)";
  }
}

export function cotDisplayPercentile(summary: MacroCotSummary | null | undefined): number | null {
  if (!summary) return null;
  if (isFiniteNumber(summary.percentile_value)) return summary.percentile_value;
  if (isFiniteNumber(summary.mm_net_ratio_percentile_3y)) return summary.mm_net_ratio_percentile_3y;
  return null;
}

export function cotWindowTitle(window?: string | null): string {
  switch ((window ?? "").trim().toLowerCase()) {
    case "10y":
      return "10年分位";
    case "all":
      return "全历史分位";
    default:
      return "3年分位";
  }
}

// ============================================================================
// 通用数值、日期、分位、板块与元数据格式化
// ============================================================================

function signPrefix(value: number, signed: boolean): string {
  if (value < 0) return "-";
  if (signed && value > 0) return "+";
  return "";
}

export function displayDay(raw?: string | null): string {
  const trimmed = (raw ?? "").trim();
  return trimmed || "—";
}

export function displaySyncedAt(raw?: string | null): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "尚未同步";
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return trimmed;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())} ${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
}

export function formatScore(value: number | null | undefined): string {
  if (!isFiniteNumber(value)) return "—";
  return `${clampedTemperatureScore(value).toFixed(1)}°`;
}

export function formatSignedPoints(value: number | null | undefined): string {
  if (!isFiniteNumber(value)) return "—";
  const prefix = value > 0 ? "+" : "";
  return `${prefix}${value.toFixed(1)}°`;
}

export function formatPercent(value: number | null | undefined, signed = false): string {
  if (!isFiniteNumber(value)) return "—";
  const prefix = signPrefix(value, signed);
  return `${prefix}${Math.abs(value).toFixed(2)}%`;
}

export function formatTrillionUSD(value: number | null | undefined, signed = false): string {
  if (!isFiniteNumber(value)) return "—";
  const prefix = signPrefix(value, signed);
  return `${prefix}$${Math.abs(value).toFixed(2)} 万亿`;
}

export function formatContracts(value: number | null | undefined, signed = false): string {
  if (!isFiniteNumber(value)) return "—";
  const absVal = Math.abs(value);
  const prefix = signPrefix(value, signed);
  if (absVal >= 10_000) {
    return `${prefix}${(absVal / 10_000).toFixed(2)} 万手`;
  }
  return `${prefix}${Math.round(absVal)} 手`;
}

export function formatTonnes(value: number | null | undefined, signed = false): string {
  if (!isFiniteNumber(value)) return "—";
  const prefix = signPrefix(value, signed);
  return `${prefix}${Math.abs(value).toFixed(1)} 吨`;
}

function formatGroupedDecimal(absVal: number, fractionDigits = 2): string {
  const fixed = absVal.toFixed(fractionDigits);
  const [intPart, decPart] = fixed.split(".");
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return decPart !== undefined ? `${grouped}.${decPart}` : grouped;
}

export function formatValue(value: number | null | undefined, unit: string): string {
  if (!isFiniteNumber(value)) return "—";
  const normalized = (unit ?? "").trim().toLowerCase();
  const sign = signPrefix(value, false);
  const absVal = Math.abs(value);
  switch (normalized) {
    case "%":
    case "pct":
    case "percent":
    case "percentage":
      return `${value.toFixed(2)}%`;
    case "trillion_usd":
    case "usd_trillion":
      return `${sign}$${absVal.toFixed(2)} 万亿`;
    case "billion_usd":
    case "usd_billion":
      if (absVal >= 1_000) return `${sign}$${(absVal / 1_000).toFixed(2)} 万亿`;
      return `${sign}$${absVal.toFixed(1)}B`;
    case "million_usd":
    case "usd_million":
      if (absVal >= 1_000_000) return `${sign}$${(absVal / 1_000_000).toFixed(2)} 万亿`;
      if (absVal >= 1_000) return `${sign}$${(absVal / 1_000).toFixed(1)}B`;
      return `${sign}$${absVal.toFixed(1)}M`;
    case "tons":
    case "tonnes":
      return `${value.toFixed(1)} 吨`;
    case "usd":
    case "usd/oz":
    case "usd_oz":
    case "usd/troy_oz":
    case "usd/bbl":
      return `${sign}$${formatGroupedDecimal(absVal, 2)}`;
    case "cny/g":
    case "cny_g":
      return `${sign}¥${formatGroupedDecimal(absVal, 2)}`;
    case "contracts":
      return formatContracts(value, false);
    case "index":
    case "score":
    case "ratio":
    case "points":
    case "":
      return value.toFixed(2);
    default:
      return `${value.toFixed(2)} ${unit}`;
  }
}

export function formatDelta(value: number | null | undefined, unit: string): string {
  if (!isFiniteNumber(value)) return "—";
  const normalized = (unit ?? "").trim().toLowerCase();
  const sign = signPrefix(value, true);
  const absVal = Math.abs(value);
  switch (normalized) {
    case "%":
    case "pct":
    case "percent":
    case "percentage":
      return `${sign}${absVal.toFixed(2)}%`;
    case "trillion_usd":
    case "usd_trillion":
      return `${sign}${absVal.toFixed(2)} 万亿`;
    case "billion_usd":
    case "usd_billion":
      if (absVal >= 1_000) return `${sign}${(absVal / 1_000).toFixed(2)} 万亿`;
      return `${sign}${absVal.toFixed(1)}B`;
    case "million_usd":
    case "usd_million":
      if (absVal >= 1_000_000) return `${sign}${(absVal / 1_000_000).toFixed(2)} 万亿`;
      if (absVal >= 1_000) return `${sign}${(absVal / 1_000).toFixed(1)}B`;
      return `${sign}${absVal.toFixed(1)}M`;
    case "tons":
    case "tonnes":
      return `${sign}${absVal.toFixed(1)} 吨`;
    case "contracts":
      return formatContracts(value, true);
    default:
      return `${sign}${absVal.toFixed(2)}`;
  }
}

/** 国内红涨绿跌配色 token。 */
export function changeColorToken(value: number | null | undefined): string {
  if (!isFiniteNumber(value) || value === 0) return "var(--gold-color-text-muted)";
  return value > 0 ? "var(--gold-color-up)" : "var(--gold-color-down)";
}

export function changeLabel(window: string, short = false): string {
  switch (window) {
    case "5d":
      return short ? "5日" : "近5日";
    case "20d":
      return short ? "20日" : "近20日";
    case "1w":
      return short ? "周环比" : "较上周";
    case "4w":
      return short ? "4周" : "近4周";
    case "1m":
      return short ? "月环比" : "较上月";
    case "3m":
      return short ? "3月" : "近3月";
    case "1q":
      return short ? "季环比" : "较上季";
    case "yoy":
      return "同比";
    default:
      return window;
  }
}

export function resolveDisplayedChanges(
  item: Pick<
    MacroIndicatorSummary | MacroIndicatorDetail,
    "frequency" | "primary_change" | "change_periods" | "change_5d" | "change_20d" | "change_3m" | "change_yoy"
  >,
): MacroChangePeriod[] {
  if (Array.isArray(item.change_periods) && item.change_periods.length > 0) {
    return item.change_periods.filter((entry) => isFiniteNumber(entry.value));
  }
  if (item.primary_change && isFiniteNumber(item.primary_change.value)) {
    return [item.primary_change];
  }
  const entries: Array<[string, number | null | undefined]> = [];
  switch (item.frequency) {
    case "annual":
      break;
    case "quarterly":
      entries.push(["1q", item.change_5d ?? item.change_20d ?? item.change_3m]);
      break;
    case "monthly":
      entries.push(["1m", item.change_5d ?? item.change_20d], ["3m", item.change_3m]);
      break;
    case "weekly":
      entries.push(["1w", item.change_5d], ["4w", item.change_20d], ["3m", item.change_3m]);
      break;
    default:
      entries.push(["5d", item.change_5d], ["20d", item.change_20d], ["3m", item.change_3m]);
      break;
  }
  entries.push(["yoy", item.change_yoy]);
  return entries
    .filter((entry): entry is [string, number] => isFiniteNumber(entry[1]))
    .map(([window, value]) => ({
      window,
      label_zh: changeLabel(window),
      value,
      base_date: "",
    }));
}

export function resolveDisplayedPercentile(
  item: Pick<
    MacroIndicatorSummary | MacroIndicatorDetail,
    "percentile_window" | "percentile_value" | "percentile_3y"
  >,
): { value: number | null; window: string; label: string } {
  const hasNew = isFiniteNumber(item.percentile_value);
  const value = hasNew ? item.percentile_value! : isFiniteNumber(item.percentile_3y) ? item.percentile_3y : null;
  if (value === null) {
    return { value: null, window: "", label: "—" };
  }
  const window = hasNew ? item.percentile_window ?? "3y" : "3y";
  const pct = formatPercentile(value);
  switch (window) {
    case "10y":
      return { value, window, label: `10年分位 ${pct}` };
    case "all":
      return { value, window, label: `历史分位 ${pct}` };
    case "3y":
      return { value, window, label: `3年分位 ${pct}` };
    default:
      return { value, window, label: "—" };
  }
}

export function formatPercentile(value: number | null | undefined): string {
  if (!isFiniteNumber(value)) return "—";
  return `${Math.round(Math.min(Math.max(value, 0), 100))}%`;
}

export function percentileBadgeText(value: number | null | undefined): string {
  if (!isFiniteNumber(value)) return "分位待积累";
  const clamped = Math.min(Math.max(value, 0), 100);
  let tier = "极高位";
  if (clamped < 20) tier = "极低位";
  else if (clamped < 40) tier = "偏低位";
  else if (clamped < 60) tier = "中位区";
  else if (clamped < 80) tier = "偏高位";
  return `${Math.round(clamped)}% · ${tier}`;
}

export function percentileWindowTitle(window: string): string {
  switch (window.trim().toLowerCase()) {
    case "1y":
      return "近1年";
    case "3y":
      return "近3年";
    case "5y":
      return "近5年";
    case "10y":
      return "近10年";
    case "all":
      return "全部历史";
    default:
      return window;
  }
}

export function goldRelationLabel(raw: string | null | undefined): string {
  switch ((raw ?? "").trim().toLowerCase()) {
    case "positive":
    case "bullish":
    case "same":
      return "与金价同向";
    case "negative":
    case "inverse":
    case "bearish":
      return "与金价反向";
    case "neutral":
    case "mixed":
    case "reference":
      return "综合参考";
    case "":
      return "宏观关联";
    default:
      return raw ?? "宏观关联";
  }
}

export function frequencyLabel(raw: string | null | undefined): string {
  switch ((raw ?? "").trim().toLowerCase()) {
    case "daily":
      return "日频";
    case "weekly":
      return "周频";
    case "monthly":
      return "月频";
    case "quarterly":
      return "季频";
    case "annual":
    case "yearly":
      return "年频";
    case "":
      return "—";
    default:
      return raw ?? "—";
  }
}

export function sourceLabel(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "—";
  switch (trimmed.toLowerCase()) {
    case "treasury":
      return "美国财政部";
    case "fred":
      return "美联储经济数据（FRED）";
    case "yahoo":
      return "雅虎财经";
    case "spdr":
      return "SPDR 黄金 ETF 官方";
    case "cftc":
      return "美国商品期货交易委员会（CFTC）";
    case "bitcoin":
      return "Blockchain.com";
    case "imf":
      return "国际货币基金组织（IMF）";
    case "seedcsv":
      return "历史统计归档";
    case "derived":
      return "公开数据衍生计算";
    default:
      return trimmed;
  }
}

export function unitLabel(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "—";
  switch (trimmed.toLowerCase()) {
    case "trillion_usd":
      return "万亿美元";
    case "billion_usd":
      return "十亿美元";
    case "million_usd":
      return "百万美元";
    case "usd":
      return "美元";
    case "percent":
    case "%":
      return "百分比（%）";
    case "index":
      return "指数点";
    case "tons":
    case "tonnes":
      return "吨";
    case "contracts":
      return "手（期货合约）";
    case "ratio":
      return "比值";
    case "cny/usd":
      return "人民币/美元";
    case "cny/g":
      return "人民币/克";
    default:
      return trimmed;
  }
}

export function syncStatusLabel(raw: string | null | undefined): string {
  switch ((raw ?? "").trim().toLowerCase()) {
    case "ok":
    case "success":
    case "synced":
      return "数据正常";
    case "error":
    case "failed":
      return "同步异常";
    case "degraded":
      return "降级回退";
    case "skipped":
      return "已跳过（未配置数据源）";
    case "pending":
    case "":
      return "待同步";
    default:
      return raw ?? "待同步";
  }
}

export function syncStatusColorToken(raw: string | null | undefined): string {
  switch ((raw ?? "").trim().toLowerCase()) {
    case "ok":
    case "success":
    case "synced":
      return "var(--gold-color-success)";
    case "error":
    case "failed":
      return "var(--gold-color-danger)";
    case "degraded":
      return "var(--gold-color-temp-warm)";
    case "skipped":
    case "pending":
      return "var(--gold-color-accent-soft)";
    default:
      return "var(--gold-color-text-muted)";
  }
}

export function sectionDisplayName(section: Pick<MacroIndicatorSection, "id" | "kind" | "name_zh">): string {
  if (section.kind === "momentum") return "贵金属热度";
  const trimmed = (section.name_zh ?? "").trim();
  if (trimmed) return trimmed;
  switch (section.id) {
    case "treasury_fiscal":
      return "美债与财政信用";
    case "opportunity_cost":
      return "利率与机会成本";
    case "dollar_liquidity":
      return "美元与流动性";
    case "inflation_growth":
      return "通胀与增长";
    case "official_market":
      return "贵金属与跨资产";
    case "risk_temperature":
      return "资金情绪与波动";
    case "cross_asset":
      return "跨资产比较";
    default:
      return section.id;
  }
}

export function sectionScorePresentation(section: MacroIndicatorSection): MacroSectionScorePresentation {
  const isMomentum = section.kind === "momentum" || section.score_basis === "momentum";
  const hasScore = isFiniteNumber(section.score);
  if (!hasScore) {
    return {
      hasScore: false,
      scoreText: "—",
      basisLabel: section.kind === "comparison" ? "跨资产对比" : "待同步",
      colorToken: "var(--gold-color-text-muted)",
      bgToken: "var(--gold-color-surface-elevated)",
      isMomentum,
    };
  }
  const score = clampedTemperatureScore(section.score!);
  const level = section.level ? normalizeTemperatureLevel(section.level) : temperatureLevelFromScore(score);
  const basisLabel = isMomentum
    ? "短期热度"
    : section.score_basis === "gold_tailwind_percentile"
      ? "顺风分位"
      : "3年分位";
  return {
    hasScore: true,
    scoreText: `${score.toFixed(1)}${isMomentum ? "°" : "%"}`,
    basisLabel,
    colorToken: temperatureColorToken(level),
    bgToken: temperatureBgToken(level),
    isMomentum,
  };
}

/** 将原始序列归一化到 0..1，用于迷你趋势条渲染。 */
export function normalizedSparkline(values: number[]): number[] {
  const valid = values.filter(isFiniteNumber);
  if (valid.length === 0) return [];
  let low = valid[0];
  let high = valid[0];
  for (const val of valid) {
    if (val < low) low = val;
    if (val > high) high = val;
  }
  const span = high - low;
  if (span <= 1e-12) {
    return valid.map(() => 0.5);
  }
  return valid.map((val) => (val - low) / span);
}

/** 极值保留降采样：在点数过多时分桶保留首尾与每桶最小/最大值，避免失真。 */
export function downsampleSeries<T>(
  items: T[],
  maxPoints: number,
  getValue: (item: T) => number,
): T[] {
  if (items.length <= maxPoints || maxPoints < 4) return items;
  const result: T[] = [items[0]];
  const innerCount = items.length - 2;
  const bucketCount = Math.max(1, Math.floor((maxPoints - 2) / 2));
  const bucketSize = innerCount / bucketCount;

  for (let b = 0; b < bucketCount; b += 1) {
    const start = 1 + Math.floor(b * bucketSize);
    const end = Math.min(items.length - 1, 1 + Math.floor((b + 1) * bucketSize));
    if (start >= end) continue;
    let minIdx = start;
    let maxIdx = start;
    let minVal = getValue(items[start]);
    let maxVal = minVal;
    for (let i = start + 1; i < end; i += 1) {
      const val = getValue(items[i]);
      if (!Number.isFinite(val)) continue;
      if (val < minVal) {
        minVal = val;
        minIdx = i;
      }
      if (val > maxVal) {
        maxVal = val;
        maxIdx = i;
      }
    }
    if (minIdx === maxIdx) {
      result.push(items[minIdx]);
    } else if (minIdx < maxIdx) {
      result.push(items[minIdx], items[maxIdx]);
    } else {
      result.push(items[maxIdx], items[minIdx]);
    }
  }
  result.push(items[items.length - 1]);
  return result;
}
