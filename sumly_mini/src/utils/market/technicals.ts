/**
 * 日线技术指标与近 20 日走势形态（箱体震荡 / 单边趋势）纯计算逻辑。
 * 对齐 iOS 端 TechnicalChart.swift：无视图状态、确定性可单测。
 */
import type {
  ChartPoint,
  MarketRegime,
  MarketRegimeState,
  TechnicalKind,
  TechnicalPoint,
} from "@/types/market";
import { parseDateKey } from "./conversion";
import { scaleValue, type PriceDomain, type PriceScaleKind } from "./scale";
import { formatUtcDate } from "./timing";
import type { ChartWindow } from "./viewport";

export interface TechnicalSelection {
  main: TechnicalKind | null;
  panels: TechnicalKind[];
}

export interface TechnicalSpec {
  kind: TechnicalKind;
  overlay: boolean;
  label: string;
  title: string;
  names: readonly string[];
  knowledgeId: string;
}

export const TECHNICAL_SPECS: Record<TechnicalKind, TechnicalSpec> = {
  MA: {
    kind: "MA",
    overlay: true,
    label: "MA",
    title: "均线 5 / 10 / 20",
    names: ["MA5", "MA10", "MA20"],
    knowledgeId: "tech-ma",
  },
  BOLL: {
    kind: "BOLL",
    overlay: true,
    label: "BOLL",
    title: "布林带 20 / 2",
    names: ["UP", "MID", "LOW"],
    knowledgeId: "tech-boll",
  },
  MACD: {
    kind: "MACD",
    overlay: false,
    label: "MACD",
    title: "平滑异同均线 12 / 26 / 9",
    names: ["DIF", "DEA", "MACD"],
    knowledgeId: "tech-macd",
  },
  RSI: {
    kind: "RSI",
    overlay: false,
    label: "RSI",
    title: "相对强弱指标 14",
    names: ["RSI14"],
    knowledgeId: "tech-rsi",
  },
  KDJ: {
    kind: "KDJ",
    overlay: false,
    label: "KDJ",
    title: "随机指标 9 / 3 / 3",
    names: ["K", "D", "J"],
    knowledgeId: "tech-kdj",
  },
};

export const MAIN_TECHNICAL_KINDS: readonly TechnicalKind[] = ["MA", "BOLL"];
export const PANEL_TECHNICAL_KINDS: readonly TechnicalKind[] = ["MACD", "RSI", "KDJ"];
export const MAX_TECHNICAL_PANELS = 2;

export function emptyTechnicalSelection(): TechnicalSelection {
  return { main: null, panels: [] };
}

export function isOverlayTechnical(kind: TechnicalKind): boolean {
  return kind === "MA" || kind === "BOLL";
}

export function technicalSelectionCount(selection: TechnicalSelection): number {
  return (selection.main ? 1 : 0) + selection.panels.length;
}

/** 主图单选切换，副图多选最多 2 个。 */
export function toggleTechnicalSelection(
  selection: TechnicalSelection,
  kind: TechnicalKind,
): TechnicalSelection {
  if (isOverlayTechnical(kind)) {
    return {
      main: selection.main === kind ? null : kind,
      panels: [...selection.panels],
    };
  }
  if (selection.panels.includes(kind)) {
    return {
      main: selection.main,
      panels: selection.panels.filter((item) => item !== kind),
    };
  }
  if (selection.panels.length >= MAX_TECHNICAL_PANELS) {
    return selection;
  }
  return {
    main: selection.main,
    panels: [...selection.panels, kind],
  };
}

/** 校验并规范化持久化的指标选择。 */
export function sanitizeTechnicalSelection(raw: unknown): TechnicalSelection {
  if (!raw || typeof raw !== "object") return emptyTechnicalSelection();
  const candidate = raw as { main?: unknown; panels?: unknown };
  const main =
    candidate.main === "MA" || candidate.main === "BOLL" ? candidate.main : null;
  const rawPanels = Array.isArray(candidate.panels) ? candidate.panels : [];
  const panels: TechnicalKind[] = [];
  for (const item of rawPanels) {
    if (
      (item === "MACD" || item === "RSI" || item === "KDJ") &&
      !panels.includes(item) &&
      panels.length < MAX_TECHNICAL_PANELS
    ) {
      panels.push(item);
    }
  }
  return { main, panels };
}

function finiteOrNull(value: number | null | undefined): number | null {
  return value !== null && value !== undefined && Number.isFinite(value) ? value : null;
}

/** 按展示单位折算单个技术指标点；汇率不可用时价格类指标返回全 null。 */
export function extractTechnicalValues(
  point: TechnicalPoint,
  kind: TechnicalKind,
  factor: number,
): (number | null)[] {
  const validFactor = Number.isFinite(factor) && factor > 0;
  switch (kind) {
    case "MA": {
      if (!validFactor) return [null, null, null];
      return [point.ma5, point.ma10, point.ma20].map((v) => {
        const clean = finiteOrNull(v);
        return clean === null ? null : clean * factor;
      });
    }
    case "RSI":
      return [finiteOrNull(point.rsi)];
    case "BOLL": {
      if (!validFactor || !Array.isArray(point.boll) || point.boll.length !== 3) {
        return [null, null, null];
      }
      return point.boll.map((v) => {
        const clean = finiteOrNull(v);
        return clean === null ? null : clean * factor;
      });
    }
    case "MACD": {
      if (!validFactor || !Array.isArray(point.macd) || point.macd.length !== 3) {
        return [null, null, null];
      }
      return point.macd.map((v) => {
        const clean = finiteOrNull(v);
        return clean === null ? null : clean * factor;
      });
    }
    case "KDJ": {
      if (!Array.isArray(point.kdj) || point.kdj.length !== 3) {
        return [null, null, null];
      }
      return point.kdj.map((v) => finiteOrNull(v));
    }
  }
}

export interface IndicatorPlotRow {
  time: number;
  values: (number | null)[];
}

export interface IndicatorPlotData {
  kind: TechnicalKind;
  names: readonly string[];
  rows: IndicatorPlotRow[];
  /** 所有有效数值（用于主图纵轴合并或副图域计算）。 */
  values: number[];
  /** 副图纵轴域（主图叠加不使用此域）。 */
  domain: PriceDomain;
  /** 当前展示的图例读数（选中点优先，否则取窗口内最新有效点）。 */
  legendValues: (number | null)[];
  referenceLevels: readonly number[];
}

export function buildIndicatorPlot(
  kind: TechnicalKind,
  visiblePoints: readonly ChartPoint[],
  technicalsByDate: Record<string, TechnicalPoint>,
  factor: number,
  selectedTime: number | null = null,
): IndicatorPlotData {
  const spec = TECHNICAL_SPECS[kind];
  const emptyRow: (number | null)[] = spec.names.map(() => null);
  const rows: IndicatorPlotRow[] = [];
  const allValues: number[] = [];

  for (const point of visiblePoints) {
    const raw = point.granularity === "daily" ? technicalsByDate[formatUtcDate(point.time)] : undefined;
    const rowValues = raw ? extractTechnicalValues(raw, kind, factor) : emptyRow;
    rows.push({ time: point.time, values: rowValues });
    for (const v of rowValues) {
      if (v !== null && Number.isFinite(v)) {
        allValues.push(v);
      }
    }
  }

  let legendValues: (number | null)[] = emptyRow;
  if (selectedTime !== null) {
    const matched = rows.find((row) => row.time === selectedTime);
    if (matched) legendValues = matched.values;
  } else {
    for (let index = rows.length - 1; index >= 0; index -= 1) {
      if (rows[index].values.some((v) => v !== null)) {
        legendValues = rows[index].values;
        break;
      }
    }
  }

  let minVal = allValues.length > 0 ? Math.min(...allValues, 0) : 0;
  let maxVal =
    allValues.length > 0
      ? Math.max(...allValues, kind === "MACD" ? 0 : 100)
      : kind === "MACD"
        ? 1
        : 100;

  if (kind === "MACD") {
    const pad = Math.max((maxVal - minVal) * 0.1, 0.01);
    minVal -= pad;
    maxVal += pad;
  } else if (!spec.overlay) {
    minVal = Math.min(minVal, 0);
    maxVal = Math.max(maxVal, 100);
  }
  if (maxVal <= minVal) {
    maxVal = minVal + 0.0001;
  }

  const referenceLevels =
    kind === "MACD" ? [0] : kind === "KDJ" ? [20, 80] : kind === "RSI" ? [30, 70] : [];

  return {
    kind,
    names: spec.names,
    rows,
    values: allValues,
    domain: { min: minVal, max: maxVal },
    legendValues,
    referenceLevels,
  };
}

// ============================================================================
// 走势形态（箱体震荡 / 单边趋势 / 方向过渡）
// ============================================================================

export type RegimeBadgeTone = "favorable" | "caution" | "weak";

export interface RegimeOscillatorBadge {
  text: string;
  tone: RegimeBadgeTone;
}

export interface RegimeBoxPrices {
  low: number;
  high: number;
}

export interface RegimeBoxGeometry {
  low: number;
  high: number;
  startFraction: number;
  endFraction: number;
  topFraction: number;
  bottomFraction: number;
  highVisible: boolean;
  lowVisible: boolean;
}

export interface RegimePresentation {
  regime: MarketRegime;
  state: Exclude<MarketRegimeState, "unknown">;
  stateTitle: string;
  windowDays: number;
  windowTitle: string;
  adxText: string;
  efficiencyText: string;
  boxPrices: RegimeBoxPrices | null;
  bannerDetail: string;
  isBreakout: boolean;
  canShowBox: boolean;
}

export function regimeBoxPrices(
  regime: MarketRegime | null | undefined,
  factor: number,
): RegimeBoxPrices | null {
  if (!regime || !Number.isFinite(factor) || factor <= 0) return null;
  const rawLow = finiteOrNull(regime.box_low);
  const rawHigh = finiteOrNull(regime.box_high);
  if (rawLow === null || rawHigh === null) return null;
  const low = rawLow * factor;
  const high = rawHigh * factor;
  if (!Number.isFinite(low) || !Number.isFinite(high) || low <= 0 || low >= high) {
    return null;
  }
  return { low, high };
}

export function buildRegimePresentation(
  regime: MarketRegime | null | undefined,
  factor: number,
): RegimePresentation | null {
  if (!regime || regime.state === "unknown") return null;
  const state = regime.state;
  const windowDays =
    Number.isFinite(regime.window_days) && regime.window_days > 0
      ? Math.round(regime.window_days)
      : 20;
  const stateTitle =
    state === "ranging"
      ? "箱体震荡"
      : state === "trending_up"
        ? "单边偏强"
        : state === "trending_down"
          ? "单边偏弱"
          : "方向过渡";
  const adx = finiteOrNull(regime.adx14);
  const er = finiteOrNull(regime.efficiency_ratio);
  const adxText = adx !== null ? adx.toFixed(1) : "—";
  const efficiencyText = er !== null ? `${Math.round(er * 100)}%` : "—";
  const boxPrices = regimeBoxPrices(regime, factor);

  let bannerDetail: string;
  let isBreakout = false;
  if (regime.breakout_direction === "up") {
    bannerDetail = "已向上突破箱体";
    isBreakout = true;
  } else if (regime.breakout_direction === "down") {
    bannerDetail = "已向下跌破箱体";
    isBreakout = true;
  } else if (state === "ranging" && boxPrices) {
    bannerDetail = `¥${boxPrices.low.toFixed(2)}–${boxPrices.high.toFixed(2)}`;
  } else {
    bannerDetail = `ADX ${adxText}`;
  }

  return {
    regime,
    state,
    stateTitle,
    windowDays,
    windowTitle: `近 ${windowDays} 日`,
    adxText,
    efficiencyText,
    boxPrices,
    bannerDetail,
    isBreakout,
    canShowBox: state === "ranging" && boxPrices !== null,
  };
}

/** KDJ / RSI 副图右上角形态语境徽章。 */
export function oscillatorRegimeBadge(
  regime: MarketRegime | null | undefined,
  kind: TechnicalKind,
): RegimeOscillatorBadge | null {
  if (!regime || regime.state === "unknown") return null;
  if (kind !== "KDJ" && kind !== "RSI") return null;
  switch (regime.oscillator_suitability) {
    case "high":
      return { text: "箱体震荡 · 参考度高", tone: "favorable" };
    case "medium":
      return { text: "方向过渡 · 谨慎参考", tone: "caution" };
    case "low":
      return { text: "单边易钝化", tone: "weak" };
    default:
      return null;
  }
}

function visibleBoxInWindow(
  regime: MarketRegime | null | undefined,
  xDomain: ChartWindow,
  factor: number,
): { start: number; end: number; low: number; high: number } | null {
  if (!regime || regime.state !== "ranging") return null;
  if (xDomain.end <= xDomain.start) return null;
  const box = regimeBoxPrices(regime, factor);
  if (!box || !regime.box_start_date || !regime.box_end_date) return null;
  const rawStart = parseDateKey(regime.box_start_date);
  const rawEnd = parseDateKey(regime.box_end_date);
  if (!Number.isFinite(rawStart) || !Number.isFinite(rawEnd) || rawStart > rawEnd) return null;
  const start = Math.max(rawStart, xDomain.start);
  const end = Math.min(rawEnd, xDomain.end);
  if (start > end) return null;
  return { start, end, low: box.low, high: box.high };
}

/** 箱体处于当前视口内时，把箱体上下沿纳入价格轴避免被裁切。 */
export function expandPriceDomainForBox(
  domain: PriceDomain,
  regime: MarketRegime | null | undefined,
  xDomain: ChartWindow,
  scaleKind: PriceScaleKind,
  factor: number,
): PriceDomain {
  const visible = visibleBoxInWindow(regime, xDomain, factor);
  if (!visible) return domain;
  const scaledLow = scaleValue(visible.low, scaleKind);
  const scaledHigh = scaleValue(visible.high, scaleKind);
  if (scaledLow === null || scaledHigh === null) return domain;
  const padding = (scaledHigh - scaledLow) * 0.12;
  return {
    min: Math.min(domain.min, scaledLow - padding),
    max: Math.max(domain.max, scaledHigh + padding),
  };
}

/** 计算箱体在当前可视窗口内的归一化几何（0..1，纵向 0 为顶部）。 */
export function computeRegimeBoxGeometry(
  regime: MarketRegime | null | undefined,
  xDomain: ChartWindow,
  priceDomain: PriceDomain,
  scaleKind: PriceScaleKind,
  factor: number,
): RegimeBoxGeometry | null {
  const visible = visibleBoxInWindow(regime, xDomain, factor);
  if (!visible) return null;
  const scaledLow = scaleValue(visible.low, scaleKind);
  const scaledHigh = scaleValue(visible.high, scaleKind);
  if (scaledLow === null || scaledHigh === null) return null;
  const priceSpan = priceDomain.max - priceDomain.min;
  if (priceSpan <= 0 || scaledHigh <= priceDomain.min || scaledLow >= priceDomain.max) {
    return null;
  }
  const timeSpan = xDomain.end - xDomain.start;
  const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
  return {
    low: visible.low,
    high: visible.high,
    startFraction: clamp01((visible.start - xDomain.start) / timeSpan),
    endFraction: clamp01((visible.end - xDomain.start) / timeSpan),
    topFraction: clamp01((priceDomain.max - scaledHigh) / priceSpan),
    bottomFraction: clamp01((priceDomain.max - scaledLow) / priceSpan),
    highVisible: scaledHigh >= priceDomain.min && scaledHigh <= priceDomain.max,
    lowVisible: scaledLow >= priceDomain.min && scaledLow <= priceDomain.max,
  };
}
