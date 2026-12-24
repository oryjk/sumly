import { describe, expect, it } from "bun:test";
import {
  GOLD_MILESTONES,
  evaluateMilestoneProgress,
  formatVaultGrams,
  newlyUnlockedMilestone,
  normalizeVaultAssetKind,
  summarizeGoldVault,
  vaultCategoryBadges,
  vaultMilestoneHeadline,
  vaultProgressPercentText,
  visibleTrayTokens,
} from "../src/utils/holdings/vault";
import type { HoldingRecord } from "../src/types/holdings";

const T0 = Date.UTC(2026, 2, 1, 12, 0, 0);

function makeRecord(overrides: Partial<HoldingRecord> = {}): HoldingRecord {
  return {
    id: "11111111-1111-1111-1111-111111111111",
    grams: 10,
    unitPriceCNY: 600,
    timestamp: T0,
    note: "",
    createdAt: T0,
    brand: "工行",
    bookName: "默认账本",
    disposition: "holding",
    disposedAt: null,
    disposalAmount: 0,
    purchaseID: null,
    extraFee: 0,
    purchaseChannel: "",
    counterparty: "",
    assetType: "金条",
    purity: 0.9999,
    laborFee: 0,
    purchaseTotalOverride: null,
    recoveryDeduction: 0,
    recoveryDiscount: 0,
    recoveryFixedFee: 0,
    alerts: [],
    ...overrides,
  };
}

describe("6 档攒金里程碑", () => {
  it("里程碑阶梯与 iOS 1.0.11 完全一致", () => {
    expect(GOLD_MILESTONES.map((m) => [m.id, m.targetGrams, m.title])).toEqual([
      ["1g", 1, "首克 1g"],
      ["10g", 10, "10g 初成"],
      ["50g", 50, "50g 筑底"],
      ["100g", 100, "100g 小金砖"],
      ["500g", 500, "500g 金库"],
      ["1kg", 1000, "1kg 典藏"],
    ]);
  });

  it("0g 与不足 1g 时尚未解锁首克", () => {
    const empty = evaluateMilestoneProgress(0);
    expect(empty.current).toBeNull();
    expect(empty.next?.id).toBe("1g");
    expect(empty.remainingToNext).toBe(1);
    expect(empty.progressRatio).toBe(0);

    const half = evaluateMilestoneProgress(0.5);
    expect(half.current).toBeNull();
    expect(half.next?.id).toBe("1g");
    expect(half.remainingToNext).toBeCloseTo(0.5, 6);
    expect(half.progressRatio).toBeCloseTo(0.5, 6);
  });

  it("10g..999g 正确定位当前档位与下一档位", () => {
    const progress = evaluateMilestoneProgress(120);
    expect(progress.unlocked.map((m) => m.id)).toEqual(["1g", "10g", "50g", "100g"]);
    expect(progress.current?.id).toBe("100g");
    expect(progress.next?.id).toBe("500g");
    expect(progress.remainingToNext).toBeCloseTo(380, 6);
    expect(progress.progressRatio).toBeCloseTo(120 / 500, 6);
  });

  it("达到 1000g 解锁全部 6 档且进度为 1", () => {
    const maxed = evaluateMilestoneProgress(1200);
    expect(maxed.unlocked).toHaveLength(6);
    expect(maxed.current?.id).toBe("1kg");
    expect(maxed.next).toBeNull();
    expect(maxed.remainingToNext).toBe(0);
    expect(maxed.progressRatio).toBe(1);
  });

  it("newlyUnlockedMilestone 返回跨越的最高档位", () => {
    expect(newlyUnlockedMilestone(0.5, 55)?.id).toBe("50g");
    expect(newlyUnlockedMilestone(10, 10)).toBeNull();
    expect(newlyUnlockedMilestone(20, 15)).toBeNull();
  });
});

describe("攒金盒聚合与陈列", () => {
  it("只统计有效在持记录，忽略已卖出与赠送记录", () => {
    const summary = summarizeGoldVault([
      makeRecord({ id: "1", assetType: "金条", grams: 20 }),
      makeRecord({ id: "2", assetType: "金豆", grams: 3 }),
      makeRecord({ id: "3", assetType: "金饰", grams: 5.5 }),
      makeRecord({ id: "4", assetType: "积存金", grams: 12 }),
      makeRecord({ id: "5", assetType: "纪念币", grams: 2 }),
      makeRecord({ id: "6", assetType: "金条", grams: 50, disposition: "sold", disposedAt: T0 }),
      makeRecord({ id: "7", assetType: "金饰", grams: 10, disposition: "gift", disposedAt: T0 }),
    ]);

    expect(summary.isEmpty).toBe(false);
    expect(summary.recordCount).toBe(5);
    expect(summary.totalGrams).toBeCloseTo(42.5, 6);
    expect(summary.barCount).toBe(1);
    expect(summary.beanCount).toBe(3); // 3g 金豆折算为 3 颗
    expect(summary.jewelryCount).toBe(1);
    expect(summary.accumulationCount).toBe(1);
    expect(summary.otherCount).toBe(1);
    expect(summary.totalDisplayPieces).toBe(7);
    expect(summary.milestone.current?.id).toBe("10g");
    expect(summary.milestone.next?.id).toBe("50g");
  });

  it("超出陈列上限时优先保留各品类代表并计算溢出角标", () => {
    const summary = summarizeGoldVault([
      makeRecord({ id: "1", assetType: "金条", grams: 10 }),
      makeRecord({ id: "2", assetType: "金条", grams: 10 }),
      makeRecord({ id: "3", assetType: "金条", grams: 10 }),
      makeRecord({ id: "4", assetType: "金豆", grams: 5 }),
      makeRecord({ id: "5", assetType: "金饰", grams: 8 }),
      makeRecord({ id: "6", assetType: "积存金", grams: 4 }),
      makeRecord({ id: "7", assetType: "其他", grams: 2 }),
    ]);
    // 总件数 = 3 + 5 + 1 + 1 + 1 = 11，限制 7 个展位
    const { tokens, overflowCount } = visibleTrayTokens(summary, 7);
    expect(tokens).toHaveLength(7);
    expect(overflowCount).toBe(4);
    const kinds = new Set(tokens.map((t) => t.kind));
    expect(kinds).toEqual(new Set(["bar", "bean", "jewelry", "accumulation", "other"]));
  });

  it("分类胶囊与里程碑文案响应隐私遮罩", () => {
    const summary = summarizeGoldVault([
      makeRecord({ id: "1", assetType: "金条", grams: 10 }),
      makeRecord({ id: "2", assetType: "金豆", grams: 2 }),
    ]);
    expect(vaultCategoryBadges(summary, false).map((b) => b.text)).toEqual([
      "金条 1根 · 10g",
      "金豆 2颗 · 2g",
    ]);
    expect(vaultCategoryBadges(summary, true).map((b) => b.text)).toEqual([
      "金条 ••••",
      "金豆 ••••",
    ]);
    expect(vaultMilestoneHeadline(summary, false)).toContain("50g 筑底");
    expect(vaultMilestoneHeadline(summary, true)).toBe("里程碑进度已隐藏");
    expect(vaultProgressPercentText(summary, true)).toBe("••%");
    expect(formatVaultGrams(10.0)).toBe("10");
    expect(formatVaultGrams(10.25)).toBe("10.25");
    expect(normalizeVaultAssetKind("未知形态")).toBe("other");
  });
});
