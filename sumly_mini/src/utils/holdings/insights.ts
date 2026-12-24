/**
 * 持仓洞察与汇总摘要纯计算模块。
 *
 * 对齐 iOS 1.0.11 HoldingsInsights.swift：
 * - 按品类 / 按品牌聚合持仓构成占比；
 * - 计算加权平均成本、组合综合保本价与价差对比；
 * - 统计盈利/亏损笔数与克重分布；
 * - 生成可一键复制到剪贴板的持仓摘要文本。
 */
import { totalPurchaseCost } from "./disposal";
import { formatGrams, formatMoney, formatPercent, formatSignedMoney } from "./presentation";
import { aggregateReturn, calculateReturn, returnInput, validPrice } from "./returns";
import { displayName } from "./selection";
import { formatVaultGrams, summarizeGoldVault } from "./vault";
import type { HoldingRecord } from "@/types/holdings";

export type AllocationGrouping = "assetType" | "brand";

export interface HoldingAllocationSlice {
  id: string;
  label: string;
  grams: number;
  totalCost: number;
  count: number;
  /** 占总克重比例（0..1）。 */
  gramShare: number;
  /** 占总投入比例（0..1）。 */
  costShare: number;
}

export interface HoldingsInsightSummary {
  activeCount: number;
  totalGrams: number;
  totalCost: number;
  /** 加权平均成本（总投入 / 总克重），无持仓时为 null。 */
  weightedAvgCost: number | null;
  /** 组合综合保本价（含回收扣减/折价/纯度），无持仓时为 null。 */
  breakEvenPrice: number | null;
  /** 保本价相对加权成本的差额（反映纯度与回收损耗成本）。 */
  breakEvenSpread: number | null;
  /** 当前参考价。 */
  referencePrice: number | null;
  /** 当前参考价与保本价差额（正数表示已过保本线）。 */
  priceVsBreakEven: number | null;
  profitCount: number;
  lossCount: number;
  profitGrams: number;
  lossGrams: number;
  totalProfit: number | null;
  totalProfitPercent: number | null;
  allocationsByType: HoldingAllocationSlice[];
  allocationsByBrand: HoldingAllocationSlice[];
}

function activeRecordsOf(records: readonly HoldingRecord[]): HoldingRecord[] {
  return records.filter(
    (record) => record.disposition === "holding" && Number.isFinite(record.grams) && record.grams > 0,
  );
}

/** 按品类或品牌聚合有效持仓占比。 */
export function buildHoldingAllocations(
  records: readonly HoldingRecord[],
  grouping: AllocationGrouping,
): HoldingAllocationSlice[] {
  const active = activeRecordsOf(records);
  if (active.length === 0) return [];

  const totalGrams = active.reduce((sum, item) => sum + item.grams, 0);
  const totalCost = active.reduce((sum, item) => sum + Math.max(0, totalPurchaseCost(item)), 0);
  if (totalGrams <= 0) return [];

  const buckets = new Map<string, { grams: number; cost: number; count: number }>();
  for (const record of active) {
    let key: string;
    if (grouping === "assetType") {
      const cleaned = record.assetType.trim();
      key = cleaned || "其他";
    } else {
      const cleaned = record.brand.trim();
      key = cleaned || "未填品牌";
    }
    const current = buckets.get(key) ?? { grams: 0, cost: 0, count: 0 };
    current.grams += record.grams;
    current.cost += Math.max(0, totalPurchaseCost(record));
    current.count += 1;
    buckets.set(key, current);
  }

  return [...buckets.entries()]
    .map(([label, data]) => ({
      id: label,
      label,
      grams: data.grams,
      totalCost: data.cost,
      count: data.count,
      gramShare: data.grams / totalGrams,
      costShare: totalCost > 0 ? data.cost / totalCost : 0,
    }))
    .sort((a, b) => {
      if (b.grams !== a.grams) return b.grams - a.grams;
      return a.label.localeCompare(b.label, "zh-Hans-CN");
    });
}

/** 生成持仓洞察汇总。无报价时盈亏相关指标明确为 null，不自行补算。 */
export function summarizeHoldingsInsights(
  records: readonly HoldingRecord[],
  referencePrice: number | null,
): HoldingsInsightSummary {
  const active = activeRecordsOf(records);
  const quote = validPrice(referencePrice);

  if (active.length === 0) {
    return {
      activeCount: 0,
      totalGrams: 0,
      totalCost: 0,
      weightedAvgCost: null,
      breakEvenPrice: null,
      breakEvenSpread: null,
      referencePrice: quote,
      priceVsBreakEven: null,
      profitCount: 0,
      lossCount: 0,
      profitGrams: 0,
      lossGrams: 0,
      totalProfit: null,
      totalProfitPercent: null,
      allocationsByType: [],
      allocationsByBrand: [],
    };
  }

  const inputs = active.map(returnInput);
  const portfolio = aggregateReturn(inputs, quote);
  const totalGrams = active.reduce((sum, item) => sum + item.grams, 0);
  const totalCost = active.reduce((sum, item) => sum + totalPurchaseCost(item), 0);
  const weightedAvgCost = totalGrams > 0 ? totalCost / totalGrams : null;
  const breakEvenPrice = portfolio?.breakEvenPrice ?? null;
  const breakEvenSpread =
    breakEvenPrice !== null && weightedAvgCost !== null ? breakEvenPrice - weightedAvgCost : null;
  const priceVsBreakEven =
    quote !== null && breakEvenPrice !== null ? quote - breakEvenPrice : null;

  let profitCount = 0;
  let lossCount = 0;
  let profitGrams = 0;
  let lossGrams = 0;

  if (quote !== null) {
    for (const record of active) {
      const result = calculateReturn(returnInput(record), quote);
      if (result?.profit === null || result?.profit === undefined) continue;
      if (result.profit >= 0) {
        profitCount += 1;
        profitGrams += record.grams;
      } else {
        lossCount += 1;
        lossGrams += record.grams;
      }
    }
  }

  return {
    activeCount: active.length,
    totalGrams,
    totalCost,
    weightedAvgCost,
    breakEvenPrice,
    breakEvenSpread,
    referencePrice: quote,
    priceVsBreakEven,
    profitCount,
    lossCount,
    profitGrams,
    lossGrams,
    totalProfit: portfolio?.profit ?? null,
    totalProfitPercent: portfolio?.profitPercent ?? null,
    allocationsByType: buildHoldingAllocations(active, "assetType"),
    allocationsByBrand: buildHoldingAllocations(active, "brand"),
  };
}

/** 生成用于剪贴板分享的持仓摘要文本（替代 iOS 原生 CSV 导出）。 */
export function formatHoldingsSummaryText(
  records: readonly HoldingRecord[],
  bookLabel: string,
  referencePrice: number | null,
  hideAmounts: boolean,
): string {
  const active = activeRecordsOf(records);
  const scopeTitle = bookLabel.trim() ? bookLabel.trim() : "全部账本";
  const lines: string[] = [`【记金 · 持仓摘要】${scopeTitle}`];

  if (active.length === 0) {
    lines.push("当前暂无在持黄金记录。");
    return lines.join("\n");
  }

  const vault = summarizeGoldVault(active);
  const insights = summarizeHoldingsInsights(active, referencePrice);
  const portfolio = aggregateReturn(active.map(returnInput), referencePrice);

  lines.push(`在持笔数：${active.length} 笔`);
  lines.push(`累计克重：${hideAmounts ? "****" : `${formatVaultGrams(vault.totalGrams)}g`}`);
  if (vault.milestone.current && !hideAmounts) {
    lines.push(`里程碑称号：${vault.milestone.current.title}`);
  }
  lines.push(`累计投入：¥${formatMoney(insights.totalCost, hideAmounts)}`);
  lines.push(`预计到手：¥${formatMoney(portfolio?.proceeds ?? null, hideAmounts)}`);
  lines.push(
    `真实盈亏：${formatSignedMoney(portfolio?.profit ?? null, hideAmounts)} (${formatPercent(portfolio?.profitPercent, hideAmounts)})`,
  );
  if (insights.weightedAvgCost !== null) {
    lines.push(`加权成本：${formatMoney(insights.weightedAvgCost, hideAmounts)} 元/克`);
  }
  if (insights.breakEvenPrice !== null) {
    lines.push(`综合保本价：${formatMoney(insights.breakEvenPrice, hideAmounts)} 元/克`);
  }
  if (insights.referencePrice !== null) {
    lines.push(`参考金价：${formatMoney(insights.referencePrice, false)} 元/克`);
  }

  if (insights.allocationsByType.length > 0) {
    const breakdownText = insights.allocationsByType
      .map((slice) =>
        hideAmounts
          ? `${slice.label} ****`
          : `${slice.label} ${formatVaultGrams(slice.grams)}g (${Math.round(slice.gramShare * 100)}%)`,
      )
      .join(" / ");
    lines.push(`资产构成：${breakdownText}`);
  }

  if (!hideAmounts) {
    lines.push("--- 明细 ---");
    const sorted = [...active].sort((a, b) => b.timestamp - a.timestamp);
    for (const item of sorted.slice(0, 20)) {
      const cost = totalPurchaseCost(item);
      lines.push(
        `· ${displayName(item)}（${item.assetType || "其他"}） ${formatGrams(item.grams, false)} · 投入 ¥${formatMoney(cost, false)}`,
      );
    }
    if (sorted.length > 20) {
      lines.push(`… 共 ${sorted.length} 笔在持记录`);
    }
  }

  return lines.join("\n");
}
