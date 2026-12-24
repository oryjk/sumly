/**
 * 走势图持仓保本线与买入红点叠加纯计算逻辑。
 * 对齐 iOS 端 HoldingsInsights.marketOverlay 与 ChartHoldingMarkerResolver：
 * - 按当前账本持有中记录聚合组合保本价与按自然日分组的买入标记；
 * - 合理幅度（±25%）微扩纵轴使买入红点落入视口；
 * - 支持休市插值大盘锚点与近 7 日待收盘末端挂靠；
 * - 22px 半径隐形热区命中检测与买入差价文案。
 */
import type { HoldingRecord } from "@/types/holdings";
import type { ChartPoint } from "@/types/market";
import { aggregateReturn, isValidInput, returnInput } from "@/utils/holdings/returns";
import { priceScale, scaleValue, type PriceDomain, type PriceScaleKind } from "./scale";
import { DAY_MS, type ChartWindow } from "./viewport";

export interface HoldingPurchaseItem {
  id: string;
  assetType: string;
  brand: string;
  displayName: string;
  grams: number;
  unitPrice: number;
  effectiveUnitCost: number;
  totalCost: number;
  laborFee: number;
  timestamp: number;
  note: string;
}

export interface HoldingPurchaseMarker {
  /** UTC 零点毫秒时间戳（与日线 parseDateKey 对齐）。 */
  dateMs: number;
  totalGrams: number;
  averageUnitPrice: number;
  count: number;
  items: HoldingPurchaseItem[];
  minUnitCost: number;
  maxUnitCost: number;
}

export interface MarketHoldingOverlay {
  breakEvenPrice: number | null;
  averageCostPerGram: number | null;
  totalGrams: number;
  markers: HoldingPurchaseMarker[];
}

export interface ResolvedHoldingMarker {
  marker: HoldingPurchaseMarker;
  /** 实际绘制在 X 轴上的时间戳；待收盘挂靠时等于曲线最右端交易日。 */
  plotTime: number;
  scaledCost: number;
  marketAnchorPrice: number | null;
  scaledMarketAnchor: number | null;
  isInterpolatedMarketAnchor: boolean;
  isPendingCloseAnchor: boolean;
}

export interface HoldingMarkerScreenPoint {
  resolved: ResolvedHoldingMarker;
  x: number;
  y: number;
}

export type MarkerSpreadSentiment = "favorable" | "unfavorable" | "neutral";

export interface MarkerSpreadMetric {
  diff: number;
  percent: number;
  capsuleText: string;
  compactText: string;
  sentiment: MarkerSpreadSentiment;
}

export const DEFAULT_MARKER_HIT_RADIUS = 22;

function utcDayStart(ms: number): number {
  const date = new Date(ms);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function itemDisplayName(record: HoldingRecord): string {
  const brand = record.brand.trim();
  if (brand) return brand;
  const assetType = record.assetType.trim();
  if (!assetType || assetType === "其他") return "黄金记录";
  return assetType;
}

function totalCostOfRecord(record: HoldingRecord): number {
  return (
    record.purchaseTotalOverride ??
    record.grams * record.unitPriceCNY + record.laborFee + record.extraFee
  );
}

/**
 * 从持仓列表构建行情走势图叠加模型（保本价 + 每日买入红点）。
 * 仅统计指定账本（若为空则全部账本）中 disposition === "holding" 且有效的记录。
 */
export function buildMarketHoldingOverlay(
  records: readonly HoldingRecord[],
  currentBook: string,
): MarketHoldingOverlay | null {
  const active = records.filter((record) => {
    if (record.disposition !== "holding") return false;
    if (currentBook && record.bookName !== currentBook) return false;
    if (!Number.isFinite(record.grams) || record.grams <= 0) return false;
    if (!Number.isFinite(record.timestamp)) return false;
    return isValidInput(returnInput(record));
  });
  if (active.length === 0) return null;

  const inputs = active.map(returnInput);
  const portfolio = aggregateReturn(inputs, null);
  const totalGrams = active.reduce((sum, r) => sum + r.grams, 0);
  const totalCost = active.reduce((sum, r) => sum + totalCostOfRecord(r), 0);
  const averageCostPerGram = totalGrams > 0 ? totalCost / totalGrams : null;

  const buckets = new Map<
    number,
    { grams: number; weightedCost: number; items: HoldingPurchaseItem[] }
  >();

  for (const record of active) {
    const dayMs = utcDayStart(record.timestamp);
    const cost = totalCostOfRecord(record);
    const effectiveUnitCost = record.grams > 0 ? cost / record.grams : record.unitPriceCNY;
    const item: HoldingPurchaseItem = {
      id: record.id,
      assetType: record.assetType,
      brand: record.brand,
      displayName: itemDisplayName(record),
      grams: record.grams,
      unitPrice: record.unitPriceCNY,
      effectiveUnitCost,
      totalCost: cost,
      laborFee: record.laborFee,
      timestamp: record.timestamp,
      note: record.note,
    };
    const existing = buckets.get(dayMs);
    if (existing) {
      existing.grams += record.grams;
      existing.weightedCost += cost;
      existing.items.push(item);
    } else {
      buckets.set(dayMs, { grams: record.grams, weightedCost: cost, items: [item] });
    }
  }

  const markers: HoldingPurchaseMarker[] = [...buckets.entries()]
    .map(([dateMs, bucket]) => {
      const sortedItems = [...bucket.items].sort((a, b) => {
        if (a.timestamp !== b.timestamp) return a.timestamp - b.timestamp;
        if (a.effectiveUnitCost !== b.effectiveUnitCost) {
          return b.effectiveUnitCost - a.effectiveUnitCost;
        }
        return a.displayName.localeCompare(b.displayName);
      });
      const averageUnitPrice = bucket.grams > 0 ? bucket.weightedCost / bucket.grams : 0;
      const validCosts = sortedItems
        .map((item) => item.effectiveUnitCost)
        .filter((v) => Number.isFinite(v) && v > 0);
      return {
        dateMs,
        totalGrams: bucket.grams,
        averageUnitPrice,
        count: sortedItems.length,
        items: sortedItems,
        minUnitCost: validCosts.length > 0 ? Math.min(...validCosts) : averageUnitPrice,
        maxUnitCost: validCosts.length > 0 ? Math.max(...validCosts) : averageUnitPrice,
      };
    })
    .sort((a, b) => a.dateMs - b.dateMs);

  const breakEvenPrice =
    portfolio?.breakEvenPrice !== null &&
    portfolio?.breakEvenPrice !== undefined &&
    Number.isFinite(portfolio.breakEvenPrice) &&
    portfolio.breakEvenPrice > 0
      ? portfolio.breakEvenPrice
      : null;

  if (breakEvenPrice === null && averageCostPerGram === null && markers.length === 0) {
    return null;
  }

  return {
    breakEvenPrice,
    averageCostPerGram,
    totalGrams,
    markers,
  };
}

interface MarkerPlacement {
  plotTime: number;
  isPendingCloseAnchor: boolean;
  trailingAnchorPrice: number | null;
}

function markerPlacement(
  marker: HoldingPurchaseMarker,
  lastCurvePoint: ChartPoint | null,
  xDomain: ChartWindow | null,
  maxPendingCloseDays: number,
): MarkerPlacement | null {
  if (lastCurvePoint) {
    const lastDay = utcDayStart(lastCurvePoint.time);
    const daysAfter = Math.round((marker.dateMs - lastDay) / DAY_MS);
    if (daysAfter > 0) {
      if (maxPendingCloseDays <= 0 || daysAfter > maxPendingCloseDays) {
        return null;
      }
      if (xDomain && (lastCurvePoint.time < xDomain.start || lastCurvePoint.time > xDomain.end)) {
        return null;
      }
      return {
        plotTime: lastCurvePoint.time,
        isPendingCloseAnchor: true,
        trailingAnchorPrice: lastCurvePoint.price,
      };
    }
  }

  if (xDomain && (marker.dateMs < xDomain.start || marker.dateMs > xDomain.end)) {
    return null;
  }
  return {
    plotTime: marker.dateMs,
    isPendingCloseAnchor: false,
    trailingAnchorPrice: null,
  };
}

/** 为指定买入日匹配大盘收盘参考价（同日精确命中，休市按前后交易日线性插值）。 */
export function marketAnchorPriceForDate(
  dateMs: number,
  sortedValidPoints: readonly ChartPoint[],
): { price: number; isInterpolated: boolean } | null {
  if (sortedValidPoints.length === 0) return null;
  const targetDay = utcDayStart(dateMs);

  for (let i = sortedValidPoints.length - 1; i >= 0; i -= 1) {
    if (utcDayStart(sortedValidPoints[i].time) === targetDay) {
      return { price: sortedValidPoints[i].price, isInterpolated: false };
    }
  }

  if (dateMs <= sortedValidPoints[0].time) {
    return { price: sortedValidPoints[0].price, isInterpolated: true };
  }
  const last = sortedValidPoints[sortedValidPoints.length - 1];
  if (dateMs >= last.time) {
    return { price: last.price, isInterpolated: true };
  }

  let low = 0;
  let high = sortedValidPoints.length - 1;
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2);
    if (sortedValidPoints[mid].time < dateMs) {
      low = mid;
    } else {
      high = mid;
    }
  }
  const prev = sortedValidPoints[low];
  const next = sortedValidPoints[high];
  const span = next.time - prev.time;
  if (span <= 0) {
    return { price: prev.price, isInterpolated: true };
  }
  const ratio = (dateMs - prev.time) / span;
  return {
    price: prev.price + (next.price - prev.price) * ratio,
    isInterpolated: true,
  };
}

/**
 * 开启持仓叠加时，在 ±25% 幅度内平滑微扩 Y 轴域，避免贴边买入红点被裁切。
 */
export function expandPriceDomainForHoldings(
  curvePoints: readonly ChartPoint[],
  markers: readonly HoldingPurchaseMarker[],
  xDomain: ChartWindow | null,
  scaleKind: PriceScaleKind,
  maxPaddingRatio = 0.25,
  maxPendingCloseDays = 7,
): PriceDomain {
  const validPoints = curvePoints
    .filter((p) => Number.isFinite(p.price) && p.price > 0)
    .sort((a, b) => a.time - b.time);
  if (validPoints.length === 0) {
    return priceScale(curvePoints, scaleKind);
  }
  let curveMin = Number.POSITIVE_INFINITY;
  let curveMax = Number.NEGATIVE_INFINITY;
  for (const point of validPoints) {
    if (point.price < curveMin) curveMin = point.price;
    if (point.price > curveMax) curveMax = point.price;
  }
  const ratio = Math.max(0, maxPaddingRatio);
  const lowerLimit = curveMin * Math.max(0, 1 - ratio);
  const upperLimit = curveMax * (1 + ratio);
  const lastCurvePoint = validPoints[validPoints.length - 1];

  const expandedPoints: ChartPoint[] = [...validPoints];
  for (const marker of markers) {
    if (!markerPlacement(marker, lastCurvePoint, xDomain, maxPendingCloseDays)) {
      continue;
    }
    const cost = marker.averageUnitPrice;
    if (Number.isFinite(cost) && cost > 0 && cost >= lowerLimit && cost <= upperLimit) {
      expandedPoints.push({
        time: marker.dateMs,
        price: cost,
        granularity: "daily",
        source: "holding",
      });
    }
  }
  return priceScale(expandedPoints, scaleKind);
}

/**
 * 把买入红点解析到当前视口与纵轴域内。
 */
export function resolveHoldingMarkers(
  markers: readonly HoldingPurchaseMarker[],
  curvePoints: readonly ChartPoint[],
  scaleKind: PriceScaleKind,
  domain: PriceDomain,
  xDomain: ChartWindow | null,
  maxPendingCloseDays = 7,
): ResolvedHoldingMarker[] {
  const validPoints = curvePoints
    .filter((p) => Number.isFinite(p.price) && p.price > 0)
    .sort((a, b) => a.time - b.time);
  const lastCurvePoint = validPoints.length > 0 ? validPoints[validPoints.length - 1] : null;
  const resolved: ResolvedHoldingMarker[] = [];

  for (const marker of markers) {
    const place = markerPlacement(marker, lastCurvePoint, xDomain, maxPendingCloseDays);
    if (!place) continue;
    const scaledCost = scaleValue(marker.averageUnitPrice, scaleKind);
    if (scaledCost === null || scaledCost < domain.min || scaledCost > domain.max) {
      continue;
    }

    let marketAnchorPrice: number | null = null;
    let isInterpolatedMarketAnchor = false;
    if (place.isPendingCloseAnchor) {
      marketAnchorPrice = place.trailingAnchorPrice;
      isInterpolatedMarketAnchor = true;
    } else {
      const anchor = marketAnchorPriceForDate(marker.dateMs, validPoints);
      if (anchor) {
        marketAnchorPrice = anchor.price;
        isInterpolatedMarketAnchor = anchor.isInterpolated;
      }
    }

    let scaledMarketAnchor: number | null = null;
    if (marketAnchorPrice !== null) {
      const scaled = scaleValue(marketAnchorPrice, scaleKind);
      if (scaled !== null && scaled >= domain.min && scaled <= domain.max) {
        scaledMarketAnchor = scaled;
      }
    }

    resolved.push({
      marker,
      plotTime: place.plotTime,
      scaledCost,
      marketAnchorPrice,
      scaledMarketAnchor,
      isInterpolatedMarketAnchor,
      isPendingCloseAnchor: place.isPendingCloseAnchor,
    });
  }

  return resolved;
}

/** 统计未落入当前视口的买入总笔数。 */
export function countOutOfViewportPurchases(
  allMarkers: readonly HoldingPurchaseMarker[],
  resolvedMarkers: readonly ResolvedHoldingMarker[],
): number {
  if (allMarkers.length === 0) return 0;
  const resolvedDates = new Set(resolvedMarkers.map((item) => item.marker.dateMs));
  let total = 0;
  for (const marker of allMarkers) {
    if (!resolvedDates.has(marker.dateMs)) {
      total += Math.max(0, marker.count);
    }
  }
  return total;
}

/** 点击热区检测：返回欧氏距离 <= hitRadius 内的最近买入红点。 */
export function hitTestHoldingMarker(
  tapX: number,
  tapY: number,
  screenPoints: readonly HoldingMarkerScreenPoint[],
  hitRadius = DEFAULT_MARKER_HIT_RADIUS,
): ResolvedHoldingMarker | null {
  if (hitRadius < 0 || !Number.isFinite(tapX) || !Number.isFinite(tapY)) return null;
  const maxDistSq = hitRadius * hitRadius;
  let best: { resolved: ResolvedHoldingMarker; distSq: number } | null = null;

  for (const candidate of screenPoints) {
    if (!Number.isFinite(candidate.x) || !Number.isFinite(candidate.y)) continue;
    const dx = candidate.x - tapX;
    const dy = candidate.y - tapY;
    const distSq = dx * dx + dy * dy;
    if (distSq > maxDistSq) continue;
    if (
      !best ||
      distSq < best.distSq ||
      (distSq === best.distSq && candidate.resolved.marker.dateMs > best.resolved.marker.dateMs)
    ) {
      best = { resolved: candidate.resolved, distSq };
    }
  }

  return best ? best.resolved : null;
}

/** 计算买入综合成本与当日大盘参考价的差额及情感语义。 */
export function formatMarkerSpread(
  unitCost: number,
  marketAnchor: number | null,
  isInterpolated = false,
  isPendingClose = false,
): MarkerSpreadMetric | null {
  if (
    marketAnchor === null ||
    !Number.isFinite(marketAnchor) ||
    marketAnchor <= 0 ||
    !Number.isFinite(unitCost) ||
    unitCost <= 0
  ) {
    return null;
  }
  const anchorLabel = isPendingClose
    ? "最近收盘"
    : isInterpolated
      ? "临近交易日"
      : "当日大盘";
  const diff = unitCost - marketAnchor;
  const percent = (diff / marketAnchor) * 100;
  if (Math.abs(diff) < 0.005) {
    return {
      diff: 0,
      percent: 0,
      capsuleText: `与${anchorLabel}持平 (¥0.00/g)`,
      compactText: isPendingClose ? "与最近收盘持平" : "与大盘持平",
      sentiment: "neutral",
    };
  }
  if (diff > 0) {
    return {
      diff,
      percent,
      capsuleText: `较${anchorLabel}多花 ¥${diff.toFixed(2)}/g（贵 ${percent.toFixed(2)}%）`,
      compactText: `多花 ¥${diff.toFixed(2)}`,
      sentiment: "unfavorable",
    };
  }
  return {
    diff,
    percent,
    capsuleText: `较${anchorLabel}省 ¥${(-diff).toFixed(2)}/g（省 ${(-percent).toFixed(2)}%）`,
    compactText: `省 ¥${(-diff).toFixed(2)}`,
    sentiment: "favorable",
  };
}

/** 买入明细弹窗的大盘锚点说明文案。 */
export function markerAnchorExplanation(
  isInterpolated: boolean,
  isPendingClose: boolean,
): string {
  if (isPendingClose) {
    return "买入日尚未产生收盘日线（休市或盘中），红点暂挂靠于最近交易日末端并参考该日收盘价；次交易日收盘后自动归位。";
  }
  if (isInterpolated) {
    return "买入日为非交易日，大盘参考价按前后临近交易日收盘价插值估算；红点为计入工费与溢价后的实际买入综合单价，虚线长度即与参考价差额。";
  }
  return "红点位置为计入工费与溢价后的实际买入综合单价，图中垂直虚线长度即与当日大盘参考价的差额。";
}

/** 极简箭头极值标注文案与对齐方向（`←高 xxx` / `高 xxx→` / `←低 xxx` / `低 xxx→`）。 */
export function extremaArrowLabel(
  kind: "high" | "low",
  price: number,
  x: number,
  width: number,
): { text: string; align: "left" | "right"; anchorX: number } {
  const tag = kind === "high" ? "高" : "低";
  const value = price.toFixed(2);
  const placeOnRight = x < width * 0.5;
  if (placeOnRight) {
    return {
      text: `←${tag} ${value}`,
      align: "left",
      anchorX: Math.min(width - 72, Math.max(4, x + 5)),
    };
  }
  return {
    text: `${tag} ${value}→`,
    align: "right",
    anchorX: Math.max(72, Math.min(width - 4, x - 5)),
  };
}
