/**
 * 我的攒金盒与 6 档里程碑纯计算模块。
 *
 * 对齐 iOS 1.0.11 GoldVaultCard.swift：
 * - 汇总当前账本有效持仓（disposition === "holding" && grams > 0）；
 * - 6 档里程碑阶梯：首克 1g → 10g 初成 → 50g 筑底 → 100g 小金砖 → 500g 金库 → 1kg 典藏；
 * - 按资产类型（金条/金豆/金饰/积存金/其他）生成展示盒陈列元素与分类胶囊。
 */
import type { HoldingRecord } from "@/types/holdings";

export type VaultAssetKind = "bar" | "bean" | "jewelry" | "accumulation" | "other";

export interface GoldMilestone {
  id: string;
  targetGrams: number;
  shortLabel: string;
  title: string;
}

export const GOLD_MILESTONES: readonly GoldMilestone[] = [
  { id: "1g", targetGrams: 1, shortLabel: "首克", title: "首克 1g" },
  { id: "10g", targetGrams: 10, shortLabel: "10g", title: "10g 初成" },
  { id: "50g", targetGrams: 50, shortLabel: "50g", title: "50g 筑底" },
  { id: "100g", targetGrams: 100, shortLabel: "100g", title: "100g 小金砖" },
  { id: "500g", targetGrams: 500, shortLabel: "500g", title: "500g 金库" },
  { id: "1kg", targetGrams: 1000, shortLabel: "1kg", title: "1kg 典藏" },
] as const;

export interface GoldMilestoneProgress {
  totalGrams: number;
  unlocked: GoldMilestone[];
  current: GoldMilestone | null;
  next: GoldMilestone | null;
  remainingToNext: number;
  progressRatio: number;
}

export interface GoldVaultTrayToken {
  id: string;
  kind: VaultAssetKind;
  label: string;
}

export interface GoldVaultCategoryBadge {
  id: VaultAssetKind;
  kind: VaultAssetKind;
  text: string;
}

export interface GoldVaultSummary {
  totalGrams: number;
  recordCount: number;
  barCount: number;
  barGrams: number;
  beanCount: number;
  beanRecordCount: number;
  beanGrams: number;
  jewelryCount: number;
  jewelryGrams: number;
  accumulationCount: number;
  accumulationGrams: number;
  otherCount: number;
  otherGrams: number;
  isEmpty: boolean;
  totalDisplayPieces: number;
  milestone: GoldMilestoneProgress;
}

const ASSET_KIND_LABELS: Record<VaultAssetKind, string> = {
  bar: "金条",
  bean: "金豆",
  jewelry: "金饰",
  accumulation: "积存金",
  other: "其他",
};

/** 将开放字符串资产类型归类到 5 种攒金盒形态。 */
export function normalizeVaultAssetKind(assetType: string): VaultAssetKind {
  const trimmed = assetType.trim();
  if (trimmed === "金条") return "bar";
  if (trimmed === "金豆") return "bean";
  if (trimmed === "金饰") return "jewelry";
  if (trimmed === "积存金") return "accumulation";
  return "other";
}

/** 格式化攒金盒克重：整数不带冗余 .00，小数最多保留两位并去掉尾零。 */
export function formatVaultGrams(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0";
  if (Math.abs(Math.round(value) - value) < 0.005) {
    return String(Math.round(value));
  }
  return value.toFixed(2).replace(/\.?0+$/, "");
}

/** 计算 6 档里程碑解锁进度。 */
export function evaluateMilestoneProgress(totalGrams: number): GoldMilestoneProgress {
  const safeGrams = Number.isFinite(totalGrams) ? Math.max(0, totalGrams) : 0;
  const unlocked = GOLD_MILESTONES.filter((tier) => safeGrams >= tier.targetGrams);
  const current = unlocked.length > 0 ? unlocked[unlocked.length - 1] : null;
  const next = GOLD_MILESTONES.find((tier) => safeGrams < tier.targetGrams) ?? null;
  const remainingToNext = next ? Math.max(0, next.targetGrams - safeGrams) : 0;
  const progressRatio = next && next.targetGrams > 0 ? Math.min(1, Math.max(0, safeGrams / next.targetGrams)) : 1;

  return {
    totalGrams: safeGrams,
    unlocked: [...unlocked],
    current,
    next,
    remainingToNext,
    progressRatio,
  };
}

/** 判断某档里程碑是否已解锁。 */
export function isMilestoneUnlocked(progress: GoldMilestoneProgress, milestone: GoldMilestone): boolean {
  return progress.totalGrams >= milestone.targetGrams;
}

/** 计算本次入库是否跨越新的里程碑，返回跨越的最高档位。 */
export function newlyUnlockedMilestone(previousGrams: number, currentGrams: number): GoldMilestone | null {
  const prev = Number.isFinite(previousGrams) ? Math.max(0, previousGrams) : 0;
  const curr = Number.isFinite(currentGrams) ? Math.max(0, currentGrams) : 0;
  if (curr <= prev) return null;
  let highest: GoldMilestone | null = null;
  for (const tier of GOLD_MILESTONES) {
    if (prev < tier.targetGrams && curr >= tier.targetGrams) {
      highest = tier;
    }
  }
  return highest;
}

/** 汇总当前账本有效持仓为攒金盒模型。 */
export function summarizeGoldVault(records: readonly HoldingRecord[]): GoldVaultSummary {
  const active = records.filter(
    (record) => record.disposition === "holding" && Number.isFinite(record.grams) && record.grams > 0,
  );

  let totalGrams = 0;
  let barCount = 0;
  let barGrams = 0;
  let beanRecordCount = 0;
  let beanGrams = 0;
  let jewelryCount = 0;
  let jewelryGrams = 0;
  let accumulationCount = 0;
  let accumulationGrams = 0;
  let otherCount = 0;
  let otherGrams = 0;

  for (const record of active) {
    totalGrams += record.grams;
    switch (normalizeVaultAssetKind(record.assetType)) {
      case "bar":
        barCount += 1;
        barGrams += record.grams;
        break;
      case "bean":
        beanRecordCount += 1;
        beanGrams += record.grams;
        break;
      case "jewelry":
        jewelryCount += 1;
        jewelryGrams += record.grams;
        break;
      case "accumulation":
        accumulationCount += 1;
        accumulationGrams += record.grams;
        break;
      default:
        otherCount += 1;
        otherGrams += record.grams;
        break;
    }
  }

  // 金豆常按克攒买（例如一笔 3g 代表 3 颗 1g 金豆），按向下取整与笔数较大值陈列颗数。
  const beanCount = beanRecordCount === 0 ? 0 : Math.max(beanRecordCount, Math.floor(beanGrams));
  const totalDisplayPieces =
    barCount + beanCount + jewelryCount + (accumulationGrams > 0 ? 1 : 0) + otherCount;

  return {
    totalGrams,
    recordCount: active.length,
    barCount,
    barGrams,
    beanCount,
    beanRecordCount,
    beanGrams,
    jewelryCount,
    jewelryGrams,
    accumulationCount,
    accumulationGrams,
    otherCount,
    otherGrams,
    isEmpty: active.length === 0 || totalGrams <= 0,
    totalDisplayPieces,
    milestone: evaluateMilestoneProgress(totalGrams),
  };
}

/** 生成展示盒可见陈列元素；超出上限时先保证每类非空品类至少 1 个，再显示 +N 角标。 */
export function visibleTrayTokens(
  summary: GoldVaultSummary,
  limit = 7,
): { tokens: GoldVaultTrayToken[]; overflowCount: number } {
  const cap = Math.max(1, limit);
  const groups: { kind: VaultAssetKind; count: number }[] = [
    { kind: "bar" as const, count: summary.barCount },
    { kind: "bean" as const, count: summary.beanCount },
    { kind: "jewelry" as const, count: summary.jewelryCount },
    { kind: "accumulation" as const, count: summary.accumulationGrams > 0 ? 1 : 0 },
    { kind: "other" as const, count: summary.otherCount },
  ].filter((item) => item.count > 0);

  const totalPieces = groups.reduce((sum, item) => sum + item.count, 0);
  if (totalPieces === 0) return { tokens: [], overflowCount: 0 };

  if (totalPieces <= cap) {
    const tokens: GoldVaultTrayToken[] = [];
    for (const group of groups) {
      for (let i = 0; i < group.count; i += 1) {
        tokens.push({ id: `${group.kind}-${i}`, kind: group.kind, label: ASSET_KIND_LABELS[group.kind] });
      }
    }
    return { tokens, overflowCount: 0 };
  }

  const allocations = new Map<VaultAssetKind, number>();
  let remaining = cap;
  for (const group of groups) {
    if (remaining <= 0) break;
    allocations.set(group.kind, 1);
    remaining -= 1;
  }
  for (const group of groups) {
    if (remaining <= 0) break;
    const allocated = allocations.get(group.kind) ?? 0;
    const extra = Math.min(group.count - allocated, remaining);
    if (extra > 0) {
      allocations.set(group.kind, allocated + extra);
      remaining -= extra;
    }
  }

  const tokens: GoldVaultTrayToken[] = [];
  for (const group of groups) {
    const count = allocations.get(group.kind) ?? 0;
    for (let i = 0; i < count; i += 1) {
      tokens.push({ id: `${group.kind}-${i}`, kind: group.kind, label: ASSET_KIND_LABELS[group.kind] });
    }
  }
  return { tokens, overflowCount: Math.max(0, totalPieces - tokens.length) };
}

/** 生成攒金盒分类摘要胶囊列表。 */
export function vaultCategoryBadges(summary: GoldVaultSummary, hideAmounts: boolean): GoldVaultCategoryBadge[] {
  const badges: GoldVaultCategoryBadge[] = [];
  if (summary.barCount > 0) {
    badges.push({
      id: "bar",
      kind: "bar",
      text: hideAmounts ? "金条 ••••" : `金条 ${summary.barCount}根 · ${formatVaultGrams(summary.barGrams)}g`,
    });
  }
  if (summary.beanCount > 0) {
    badges.push({
      id: "bean",
      kind: "bean",
      text: hideAmounts ? "金豆 ••••" : `金豆 ${summary.beanCount}颗 · ${formatVaultGrams(summary.beanGrams)}g`,
    });
  }
  if (summary.jewelryCount > 0) {
    badges.push({
      id: "jewelry",
      kind: "jewelry",
      text: hideAmounts ? "金饰 ••••" : `金饰 ${summary.jewelryCount}件 · ${formatVaultGrams(summary.jewelryGrams)}g`,
    });
  }
  if (summary.accumulationGrams > 0) {
    badges.push({
      id: "accumulation",
      kind: "accumulation",
      text: hideAmounts ? "积存金 ••••" : `积存金 ${formatVaultGrams(summary.accumulationGrams)}g`,
    });
  }
  if (summary.otherCount > 0) {
    badges.push({
      id: "other",
      kind: "other",
      text: hideAmounts ? "其他 ••••" : `其他 ${summary.otherCount}笔 · ${formatVaultGrams(summary.otherGrams)}g`,
    });
  }
  return badges;
}

export function vaultTotalGramsText(summary: GoldVaultSummary, hideAmounts: boolean): string {
  if (hideAmounts) return "•••• g";
  return `${formatVaultGrams(summary.totalGrams)} g`;
}

export function vaultMilestoneHeadline(summary: GoldVaultSummary, hideAmounts: boolean): string {
  if (hideAmounts) return "里程碑进度已隐藏";
  if (summary.milestone.next) {
    return `距「${summary.milestone.next.title}」还差 ${formatVaultGrams(summary.milestone.remainingToNext)} g`;
  }
  return "已点亮全部 6 档里程碑";
}

export function vaultProgressPercentText(summary: GoldVaultSummary, hideAmounts: boolean): string {
  if (hideAmounts) return "••%";
  return `${Math.round(summary.milestone.progressRatio * 100)}%`;
}
