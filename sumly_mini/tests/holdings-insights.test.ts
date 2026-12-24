import { describe, expect, it } from "bun:test";
import { assetFormProfile } from "../src/utils/holdings/assetProfile";
import {
  buildHoldingAllocations,
  formatHoldingsSummaryText,
  summarizeHoldingsInsights,
} from "../src/utils/holdings/insights";
import type { HoldingRecord } from "../src/types/holdings";

const T0 = Date.UTC(2026, 1, 10, 12, 0, 0);

function makeRecord(overrides: Partial<HoldingRecord> = {}): HoldingRecord {
  return {
    id: "11111111-1111-1111-1111-111111111111",
    grams: 10,
    unitPriceCNY: 550,
    timestamp: T0,
    note: "",
    createdAt: T0,
    brand: "周大福",
    bookName: "默认账本",
    disposition: "holding",
    disposedAt: null,
    disposalAmount: 0,
    purchaseID: null,
    extraFee: 0,
    purchaseChannel: "门店",
    counterparty: "",
    assetType: "金条",
    purity: 0.9999,
    laborFee: 100,
    purchaseTotalOverride: null,
    recoveryDeduction: 5,
    recoveryDiscount: 0,
    recoveryFixedFee: 0,
    alerts: [],
    ...overrides,
  };
}

describe("持仓构成聚合", () => {
  it("按品类与品牌正确计算占比并按克重降序排列", () => {
    const records = [
      makeRecord({ id: "1", assetType: "金条", brand: "工行", grams: 30, unitPriceCNY: 500, laborFee: 0 }),
      makeRecord({ id: "2", assetType: "金豆", brand: "水贝", grams: 10, unitPriceCNY: 600, laborFee: 0 }),
      makeRecord({ id: "3", assetType: "金条", brand: "", grams: 10, unitPriceCNY: 520, laborFee: 0 }),
      makeRecord({ id: "4", assetType: "金饰", brand: "周大福", grams: 20, disposition: "sold", disposedAt: T0 }),
    ];

    const byType = buildHoldingAllocations(records, "assetType");
    expect(byType.map((s) => s.label)).toEqual(["金条", "金豆"]);
    expect(byType[0].grams).toBe(40);
    expect(byType[0].gramShare).toBeCloseTo(0.8, 6);
    expect(byType[1].gramShare).toBeCloseTo(0.2, 6);

    const byBrand = buildHoldingAllocations(records, "brand");
    expect(byBrand[0].label).toBe("工行");
    expect(byBrand.some((s) => s.label === "未填品牌")).toBe(true);
  });
});

describe("持仓洞察汇总", () => {
  it("准确计算加权平均成本、组合保本价与盈亏分布", () => {
    const records = [
      makeRecord({ id: "1", grams: 10, unitPriceCNY: 500, laborFee: 0, recoveryDeduction: 5 }),
      makeRecord({ id: "2", grams: 10, unitPriceCNY: 620, laborFee: 100, recoveryDeduction: 10 }),
    ];
    // 总投入 = 5000 + 6300 = 11300，总克重 = 20g，加权平均成本 = 565 元/克
    const summary = summarizeHoldingsInsights(records, 600);
    expect(summary.activeCount).toBe(2);
    expect(summary.totalGrams).toBe(20);
    expect(summary.totalCost).toBeCloseTo(11300, 6);
    expect(summary.weightedAvgCost).toBeCloseTo(565, 6);
    expect(summary.breakEvenPrice).not.toBeNull();
    expect(summary.breakEvenPrice!).toBeGreaterThan(565);
    expect(summary.profitCount).toBe(1);
    expect(summary.lossCount).toBe(1);
    expect(summary.profitGrams).toBe(10);
    expect(summary.lossGrams).toBe(10);
    expect(summary.priceVsBreakEven).toBeCloseTo(600 - summary.breakEvenPrice!, 6);
  });

  it("缺报价时盈亏相关字段为 null，不自行补算", () => {
    const summary = summarizeHoldingsInsights([makeRecord()], null);
    expect(summary.referencePrice).toBeNull();
    expect(summary.totalProfit).toBeNull();
    expect(summary.totalProfitPercent).toBeNull();
    expect(summary.priceVsBreakEven).toBeNull();
    expect(summary.profitCount).toBe(0);
    expect(summary.lossCount).toBe(0);
    expect(summary.weightedAvgCost).not.toBeNull();
    expect(summary.breakEvenPrice).not.toBeNull();
  });
});

describe("持仓摘要复制文本与形态配置", () => {
  it("生成完整摘要且隐私模式下不泄露克重金额", () => {
    const records = [makeRecord({ id: "1", brand: "工商银行", assetType: "金条", grams: 20, unitPriceCNY: 550, laborFee: 0 })];
    const normal = formatHoldingsSummaryText(records, "默认账本", 600, false);
    expect(normal).toContain("【记金 · 持仓摘要】默认账本");
    expect(normal).toContain("20g");
    expect(normal).toContain("工商银行");
    expect(normal).toContain("10g 初成");

    const masked = formatHoldingsSummaryText(records, "", 600, true);
    expect(masked).toContain("全部账本");
    expect(masked).toContain("****");
    expect(masked).not.toContain("工商银行");
  });

  it("资产形态表单配置覆盖 5 类形态并弱化积存金工费", () => {
    expect(assetFormProfile("积存金").softenLabor).toBe(true);
    expect(assetFormProfile("金豆").gramsTip).toContain("颗");
    expect(assetFormProfile("金条").suggestedBrands.length).toBeGreaterThan(0);
    expect(assetFormProfile("金饰").purityPresets).toContain("75");
    expect(assetFormProfile("未知历史类型").assetType).toBe("其他");
  });
});
