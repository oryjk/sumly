/**
 * 首页图表域合并与统计格式化纯函数辅助（页面模块，保持 home/index.vue ≤ 600 行）。
 */
import type { ChartPoint, MarketRegime } from "@/types/market";
import { expandPriceDomainForHoldings, type MarketHoldingOverlay } from "@/utils/market/holdingOverlay";
import { priceScale, scaleValue, type PriceDomain, type PriceScaleKind } from "@/utils/market/scale";
import { expandPriceDomainForBox, type IndicatorPlotData } from "@/utils/market/technicals";
import type { ChartWindow } from "@/utils/market/viewport";

export interface CombinedChartDomainInput {
  visiblePoints: readonly ChartPoint[];
  window: ChartWindow | null;
  daily: boolean;
  scaleKind: PriceScaleKind;
  prevCloseCny: number | null;
  mainIndicator: IndicatorPlotData | null;
  holdingOverlay: MarketHoldingOverlay | null;
  showHoldingOverlay: boolean;
  showsBox: boolean;
  regime: MarketRegime | null;
  displayFactor: number;
}

/** 合并曲线、昨收基准、持仓红点、主图指标与箱体范围的纵轴域。 */
export function computeCombinedChartDomain(input: CombinedChartDomainInput): PriceDomain {
  const baseDomain =
    input.daily && input.showHoldingOverlay && input.holdingOverlay
      ? expandPriceDomainForHoldings(
          input.visiblePoints,
          input.holdingOverlay.markers,
          input.window,
          input.scaleKind,
        )
      : priceScale(input.visiblePoints, input.scaleKind);

  let min = baseDomain.min;
  let max = baseDomain.max;

  if (!input.daily && input.prevCloseCny) {
    const scaledRef = scaleValue(input.prevCloseCny, input.scaleKind);
    if (scaledRef !== null) {
      const pad = Math.max((max - min) * 0.12, input.scaleKind === "linear" ? 0.3 : 0.005);
      min = Math.min(min, scaledRef - pad);
      max = Math.max(max, scaledRef + pad);
    }
  }

  if (input.mainIndicator && input.mainIndicator.values.length > 0) {
    for (const v of input.mainIndicator.values) {
      const s = scaleValue(v, input.scaleKind);
      if (s !== null) {
        if (s < min) min = s;
        if (s > max) max = s;
      }
    }
  }

  let combined: PriceDomain = { min, max };
  if (input.showsBox && input.window) {
    combined = expandPriceDomainForBox(
      combined,
      input.regime,
      input.window,
      input.scaleKind,
      input.displayFactor,
    );
  }
  return combined;
}

export function formatHomePrice(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return value.toFixed(2);
}

export function formatHomeStatTime(value: number | null | undefined, daily: boolean): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  if (daily) {
    return `${parsed.getUTCFullYear()}-${pad(parsed.getUTCMonth() + 1)}-${pad(parsed.getUTCDate())}`;
  }
  return `${pad(parsed.getMonth() + 1)}.${pad(parsed.getDate())} ${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
}

export function homeTrendClass(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value === 0) return "";
  return value > 0 ? "gold-up" : "gold-down";
}
