import { describe, expect, it } from "bun:test";
import {
  buildCalendarMonthGrid,
  buildCalendarPosterData,
  calendarEvents,
  calendarPeriodHeadline,
  calendarSummary,
  computeCompanionStats,
  recordIdFromCalendarEvent,
  selectCalendarEvents,
  shiftCalendarAnchor,
  utcDayKey,
} from "../src/utils/holdings/calendar";
import type { HoldingRecord } from "../src/types/holdings";

const DAY = 86_400_000;

function makeRecord(overrides: Partial<HoldingRecord> = {}): HoldingRecord {
  return {
    id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    grams: 10,
    unitPriceCNY: 550,
    timestamp: Date.UTC(2026, 2, 10, 12, 0, 0),
    note: "",
    createdAt: Date.UTC(2026, 2, 10, 12, 0, 0),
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
    laborFee: 50,
    purchaseTotalOverride: null,
    recoveryDeduction: 0,
    recoveryDiscount: 0,
    recoveryFixedFee: 0,
    alerts: [],
    ...overrides,
  };
}

describe("月历网格与周期导航", () => {
  it("构建周一为首日的月历网格并准确汇总当日购入/卖出/赠送事件", () => {
    const records = [
      makeRecord({ id: "1111", grams: 10, timestamp: Date.UTC(2026, 2, 10, 8, 0, 0) }),
      makeRecord({ id: "2222", grams: 5, timestamp: Date.UTC(2026, 2, 10, 15, 0, 0) }),
      makeRecord({
        id: "3333",
        grams: 3,
        timestamp: Date.UTC(2026, 2, 2, 12, 0, 0),
        disposition: "sold",
        disposedAt: Date.UTC(2026, 2, 10, 18, 0, 0),
        disposalAmount: 2100,
      }),
      makeRecord({
        id: "4444",
        grams: 2,
        timestamp: Date.UTC(2026, 2, 5, 12, 0, 0),
        disposition: "gift",
        disposedAt: Date.UTC(2026, 2, 20, 12, 0, 0),
      }),
    ];
    const events = calendarEvents(records, { keyword: "", kind: "all", book: null });
    const cells = buildCalendarMonthGrid(2026, 3, events, Date.UTC(2026, 2, 10, 12, 0, 0));

    expect(cells.length % 7).toBe(0);
    // 2026-03-01 为周日，因此网格第一格应是 2026-02-23（周一）
    expect(cells[0].key).toBe("2026-02-23");
    expect(cells[0].inCurrentMonth).toBe(false);

    const mar10 = cells.find((c) => c.key === "2026-03-10");
    expect(mar10).toBeDefined();
    expect(mar10?.isToday).toBe(true);
    expect(mar10?.buyCount).toBe(2);
    expect(mar10?.buyGrams).toBeCloseTo(15, 6);
    expect(mar10?.soldCount).toBe(1);
    expect(mar10?.soldGrams).toBeCloseTo(3, 6);
    expect(mar10?.totalEvents).toBe(3);

    const mar20 = cells.find((c) => c.key === "2026-03-20");
    expect(mar20?.giftCount).toBe(1);
    expect(mar20?.giftGrams).toBeCloseTo(2, 6);
  });

  it("跨月切日防止月末溢出（1 月 31 日切下月落 2 月 28 日）", () => {
    const jan31 = Date.UTC(2026, 0, 31, 12, 0, 0);
    const nextMonth = shiftCalendarAnchor(jan31, "month", 1);
    expect(utcDayKey(nextMonth)).toBe("2026-02-28");

    const leapFeb29 = Date.UTC(2028, 1, 29, 12, 0, 0);
    const nextYear = shiftCalendarAnchor(leapFeb29, "year", 1);
    expect(utcDayKey(nextYear)).toBe("2029-02-28");

    expect(calendarPeriodHeadline("day", jan31)).toBe("2026年01月31日");
    expect(calendarPeriodHeadline("month", jan31)).toBe("2026年01月");
    expect(calendarPeriodHeadline("year", jan31)).toBe("2026年");
    expect(calendarPeriodHeadline("all", jan31)).toBe("全部记录");
  });
});

describe("陪伴统计与海报快照", () => {
  it("计算陪伴天数、有效克重与里程碑称号", () => {
    const start = Date.UTC(2026, 0, 1, 12, 0, 0);
    const now = start + 9 * DAY;
    const records = [
      makeRecord({ id: "a", grams: 12, timestamp: start }),
      makeRecord({ id: "b", grams: 8, timestamp: start + 2 * DAY, disposition: "sold", disposedAt: start + 5 * DAY, disposalAmount: 5000 }),
    ];

    const stats = computeCompanionStats(records, now);
    expect(stats.companionDays).toBe(10);
    expect(stats.activeGrams).toBe(12);
    expect(stats.activeRecordCount).toBe(1);
    expect(stats.milestoneTitle).toBe("10g 初成");

    const empty = computeCompanionStats([], now);
    expect(empty.companionDays).toBe(0);
    expect(empty.milestoneTitle).toBe("攒金起步");
  });

  it("生成海报快照并在隐私模式下脱敏克重与称号", () => {
    const anchor = Date.UTC(2026, 2, 10, 12, 0, 0);
    const records = [
      makeRecord({ id: "rec-1", grams: 50, timestamp: anchor }),
    ];
    const events = calendarEvents(records, { keyword: "", kind: "all", book: null });
    expect(recordIdFromCalendarEvent(events[0])).toBe("rec-1");

    const monthEvents = selectCalendarEvents(events, "month", anchor);
    const cells = buildCalendarMonthGrid(2026, 3, events, anchor);
    const companion = computeCompanionStats(records, anchor + 5 * DAY);
    const summary = calendarSummary(monthEvents, companion.activeGrams, 600);

    const normal = buildCalendarPosterData({
      period: "month",
      anchorMs: anchor,
      summary,
      companion,
      monthCells: cells,
      hideAmounts: false,
      nowMs: anchor,
    });
    expect(normal.totalGramsText).toBe("50 g");
    expect(normal.milestoneTitle).toBe("50g 筑底");
    expect(normal.companionBadge).toBe("陪伴第 6 天");
    expect(normal.activeDayIndices).toEqual([10]);
    expect(normal.watermarkDate).toBe("2026.03.10");

    const masked = buildCalendarPosterData({
      period: "month",
      anchorMs: anchor,
      summary,
      companion,
      monthCells: cells,
      hideAmounts: true,
      nowMs: anchor,
    });
    expect(masked.totalGramsText).toBe("•••• g");
    expect(masked.milestoneTitle).toBe("隐私脱敏模式");
    expect(masked.buyGramsText).toBe("••••");
  });
});
