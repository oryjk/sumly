import { describe, expect, it } from "bun:test";
import type { HoldingRecord } from "../src/types/holdings";
import type { ChartPoint } from "../src/types/market";
import { parseDateKey } from "../src/utils/market/conversion";
import {
  buildMarketHoldingOverlay,
  countOutOfViewportPurchases,
  expandPriceDomainForHoldings,
  extremaArrowLabel,
  formatMarkerSpread,
  hitTestHoldingMarker,
  resolveHoldingMarkers,
} from "../src/utils/market/holdingOverlay";

function makeRecord(overrides: Partial<HoldingRecord> = {}): HoldingRecord {
  return {
    id: "rec-1",
    grams: 10,
    unitPriceCNY: 600,
    timestamp: parseDateKey("2026-03-05") + 3600_000 * 10,
    note: "",
    createdAt: parseDateKey("2026-03-05"),
    brand: "工行积存金",
    bookName: "默认账本",
    disposition: "holding",
    disposedAt: null,
    disposalAmount: 0,
    purchaseID: null,
    extraFee: 0,
    purchaseChannel: "银行",
    counterparty: "",
    assetType: "积存金",
    purity: 1,
    laborFee: 0,
    purchaseTotalOverride: null,
    recoveryDeduction: 0,
    recoveryDiscount: 0,
    recoveryFixedFee: 0,
    alerts: [],
    ...overrides,
  };
}

describe("持仓叠加与买入红点计算", () => {
  it("仅聚合当前账本持有中记录并按自然日合并买入红点", () => {
    const records: HoldingRecord[] = [
      makeRecord({ id: "a", grams: 10, unitPriceCNY: 600, timestamp: parseDateKey("2026-03-05") + 1000 }),
      makeRecord({ id: "b", grams: 10, unitPriceCNY: 620, laborFee: 100, timestamp: parseDateKey("2026-03-05") + 2000 }),
      makeRecord({ id: "sold", grams: 5, unitPriceCNY: 580, disposition: "sold" }),
      makeRecord({ id: "other-book", grams: 8, unitPriceCNY: 590, bookName: "父母账本" }),
    ];

    const overlay = buildMarketHoldingOverlay(records, "默认账本");
    expect(overlay).not.toBeNull();
    expect(overlay!.totalGrams).toBe(20);
    expect(overlay!.markers).toHaveLength(1);
    expect(overlay!.markers[0].count).toBe(2);
    // 总成本 = 6000 + 6200 + 100 = 12300，均价 = 615
    expect(overlay!.markers[0].averageUnitPrice).toBeCloseTo(615, 4);
    expect(overlay!.breakEvenPrice).toBeCloseTo(615, 2);
  });

  it("解析视口内买入红点、周末插值大盘锚点、近 7 日待收盘挂靠及视口外计数", () => {
    const curve: ChartPoint[] = [
      { time: parseDateKey("2026-03-02"), price: 600, granularity: "daily", source: "sge" },
      { time: parseDateKey("2026-03-06"), price: 620, granularity: "daily", source: "sge" }, // 周五
      { time: parseDateKey("2026-03-09"), price: 626, granularity: "daily", source: "sge" }, // 周一
    ];
    const records: HoldingRecord[] = [
      makeRecord({ id: "early", timestamp: parseDateKey("2026-01-10"), unitPriceCNY: 580 }), // 视口外
      makeRecord({ id: "weekend", timestamp: parseDateKey("2026-03-07"), unitPriceCNY: 630 }), // 周六，插值锚点
      makeRecord({ id: "pending", timestamp: parseDateKey("2026-03-11"), unitPriceCNY: 635 }), // 晚于末点 2 天，待收盘挂靠
    ];

    const overlay = buildMarketHoldingOverlay(records, "默认账本")!;
    const xDomain = { start: parseDateKey("2026-03-02"), end: parseDateKey("2026-03-09") };
    const domain = expandPriceDomainForHoldings(curve, overlay.markers, xDomain, "linear");
    const resolved = resolveHoldingMarkers(overlay.markers, curve, "linear", domain, xDomain);

    expect(resolved).toHaveLength(2);
    const weekendMarker = resolved.find((item) => item.marker.dateMs === parseDateKey("2026-03-07"))!;
    expect(weekendMarker.isInterpolatedMarketAnchor).toBe(true);
    expect(weekendMarker.isPendingCloseAnchor).toBe(false);
    expect(weekendMarker.marketAnchorPrice).toBeCloseTo(622, 4);

    const pendingMarker = resolved.find((item) => item.marker.dateMs === parseDateKey("2026-03-11"))!;
    expect(pendingMarker.isPendingCloseAnchor).toBe(true);
    expect(pendingMarker.plotTime).toBe(parseDateKey("2026-03-09"));
    expect(pendingMarker.marketAnchorPrice).toBe(626);

    expect(countOutOfViewportPurchases(overlay.markers, resolved)).toBe(1);
  });

  it("热区点击命中 22px 内最近红点，超出半径不命中", () => {
    const overlay = buildMarketHoldingOverlay(
      [
        makeRecord({ id: "1", timestamp: parseDateKey("2026-03-02"), unitPriceCNY: 600 }),
        makeRecord({ id: "2", timestamp: parseDateKey("2026-03-06"), unitPriceCNY: 610 }),
      ],
      "默认账本",
    )!;
    const curve: ChartPoint[] = [
      { time: parseDateKey("2026-03-02"), price: 600, granularity: "daily", source: "sge" },
      { time: parseDateKey("2026-03-06"), price: 610, granularity: "daily", source: "sge" },
    ];
    const resolved = resolveHoldingMarkers(
      overlay.markers,
      curve,
      "linear",
      { min: 590, max: 620 },
      { start: parseDateKey("2026-03-02"), end: parseDateKey("2026-03-06") },
    );
    const screenPts = [
      { resolved: resolved[0], x: 50, y: 100 },
      { resolved: resolved[1], x: 200, y: 80 },
    ];

    expect(hitTestHoldingMarker(60, 108, screenPts)?.marker.dateMs).toBe(parseDateKey("2026-03-02"));
    expect(hitTestHoldingMarker(130, 100, screenPts)).toBeNull();
  });

  it("差价文案与极值箭头标注方向正确", () => {
    const higher = formatMarkerSpread(620, 600);
    expect(higher?.sentiment).toBe("unfavorable");
    expect(higher?.capsuleText).toContain("多花 ¥20.00/g");

    const lower = formatMarkerSpread(590, 600);
    expect(lower?.sentiment).toBe("favorable");
    expect(lower?.capsuleText).toContain("省 ¥10.00/g");

    expect(extremaArrowLabel("high", 688.5, 40, 300).text).toBe("←高 688.50");
    expect(extremaArrowLabel("low", 650.1, 260, 300).text).toBe("低 650.10→");
  });
});
