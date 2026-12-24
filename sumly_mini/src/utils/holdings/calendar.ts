/**
 * 记金日历的事件与周期筛选。
 *
 * 移植自 iOS 端 HoldingCalendarLogic：
 * - 拆分持仓共享 purchaseID，**购入件数不会因赠卖而增加**；
 * - 卖出/赠送事件按各自的处置日期归属，不落在购入日；
 * - 赠送给按成本记录，实收为 0。
 */
import { totalPurchaseCost } from "./disposal";
import { evaluateMilestoneProgress, formatVaultGrams } from "./vault";
import type { HoldingRecord } from "@/types/holdings";

/** 日历周期。 */
export type CalendarPeriod = "day" | "month" | "year" | "all";

/** 事件筛选条件。 */
export interface CalendarFilter {
  keyword: string;
  /** all | holding | sold | gift */
  kind: string;
  /** null 表示全部账本。 */
  book: string | null;
}

/** 一个日历事件。 */
export interface CalendarEvent {
  id: string;
  /** 购入编号；拆分后共享，用于件数去重。 */
  purchaseID: string;
  date: number;
  /** buy | sold | gift */
  kind: string;
  grams: number;
  cost: number;
  fees: number;
  proceeds: number;
  title: string;
}

/** 按事件日期倒序生成日历事件。 */
export function calendarEvents(
  records: readonly HoldingRecord[],
  filter: CalendarFilter,
): CalendarEvent[] {
  const keyword = filter.keyword.trim().toLowerCase();
  const result: CalendarEvent[] = [];

  for (const record of records) {
    if (filter.book !== null && record.bookName !== filter.book) continue;
    if (keyword) {
      const fields = [record.brand, record.note, record.purchaseChannel, record.counterparty];
      const hit = fields.some((field) => field.toLowerCase().includes(keyword));
      if (!hit) continue;
    }

    // 部分处置的记录指向同一购入族；没有则用自身 id
    const purchaseID = (record.purchaseID ?? record.id).toLowerCase();
    const title = record.brand.trim() ? record.brand : "未知";
    const cost = totalPurchaseCost(record);
    const fees = record.extraFee + record.laborFee;

    if (filter.kind === "all" || (filter.kind === "holding" && record.disposition === "holding")) {
      result.push({
        id: `buy-${record.id}`,
        purchaseID,
        date: record.timestamp,
        kind: "buy",
        grams: record.grams,
        cost,
        fees,
        proceeds: 0,
        title,
      });
    }

    const disposedAt = record.disposedAt;
    if (record.disposition !== "holding" && disposedAt !== null) {
      if (filter.kind === "all" || filter.kind === record.disposition) {
        result.push({
          id: `dispose-${record.id}`,
          purchaseID,
          date: disposedAt,
          kind: record.disposition,
          grams: record.grams,
          cost,
          fees,
          // 赠送不计实收
          proceeds: record.disposalAmount,
          title,
        });
      }
    }
  }

  // 购入事件按购入编号去重：拆分持仓不应让件数虚增
  const seenPurchases = new Set<string>();
  const deduped = result.filter((event) => {
    if (event.kind !== "buy") return true;
    if (seenPurchases.has(event.purchaseID)) return false;
    seenPurchases.add(event.purchaseID);
    return true;
  });

  return deduped.sort((a, b) => b.date - a.date);
}

/** 按周期筛选事件。 */
export function selectCalendarEvents(
  events: readonly CalendarEvent[],
  period: CalendarPeriod,
  dateMs: number,
): CalendarEvent[] {
  if (period === "all") {
    return [...events];
  }
  const anchor = new Date(dateMs);
  const year = anchor.getUTCFullYear();
  const month = anchor.getUTCMonth();

  let start: number;
  let end: number;
  if (period === "day") {
    start = Date.UTC(year, month, anchor.getUTCDate());
    end = Date.UTC(year, month, anchor.getUTCDate() + 1);
  } else if (period === "month") {
    start = Date.UTC(year, month, 1);
    end = Date.UTC(year, month + 1, 1);
  } else {
    start = Date.UTC(year, 0, 1);
    end = Date.UTC(year + 1, 0, 1);
  }

  return events.filter((event) => event.date >= start && event.date < end);
}

/** 某类事件的汇总。 */
export interface CalendarCategorySummary {
  count: number;
  grams: number;
  fees: number;
  cost: number;
  average: number;
  proceeds: number;
  saleAverage: number;
  /** 历史估值口径下的价值；无报价时为 null。 */
  value: number | null;
  profit: number | null;
  profitPercent: number | null;
}

export interface CalendarSummary {
  purchases: CalendarCategorySummary;
  sales: CalendarCategorySummary;
  gifts: CalendarCategorySummary;
}

function summarize(events: readonly CalendarEvent[], kind: string, grams: number, price: number | null): CalendarCategorySummary {
  const matched = events.filter((event) => event.kind === kind);
  const count = matched.length;
  const totalGrams = matched.reduce((sum, event) => sum + event.grams, 0);
  const fees = matched.reduce((sum, event) => sum + event.fees, 0);
  const cost = matched.reduce((sum, event) => sum + event.cost, 0);
  const proceeds = matched.reduce((sum, event) => sum + event.proceeds, 0);
  const validPrice = price !== null && Number.isFinite(price) && price > 0 ? price : null;
  const value = validPrice === null ? null : validPrice * grams;
  const profit = value === null ? null : proceeds - cost;
  return {
    count,
    grams: totalGrams,
    fees,
    cost,
    average: count === 0 ? 0 : cost / count,
    proceeds,
    saleAverage: proceeds === 0 ? 0 : proceeds / count,
    value,
    profit,
    profitPercent: profit === null || cost === 0 ? null : (profit / cost) * 100,
  };
}

/** 汇总统计。price 为空时历史估值相关字段为 null，不伪造。 */
export function calendarSummary(
  events: readonly CalendarEvent[],
  grams: number,
  price: number | null,
): CalendarSummary {
  return {
    purchases: summarize(events, "buy", grams, price),
    sales: summarize(events, "sold", grams, price),
    gifts: summarize(events, "gift", grams, price),
  };
}

/** 月历单元格：标记当日购入/卖出/赠送事件与克重。 */
export interface CalendarDayCell {
  key: string;
  year: number;
  month: number;
  day: number;
  /** 当天 UTC 正午时间戳，避免跨时区边界串日。 */
  dateMs: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  buyGrams: number;
  soldGrams: number;
  giftGrams: number;
  buyCount: number;
  soldCount: number;
  giftCount: number;
  totalEvents: number;
}

/** 陪伴统计：首笔记录至今陪伴天数、累计有效持仓与里程碑称号。 */
export interface CalendarCompanionStats {
  firstRecordMs: number | null;
  companionDays: number;
  activeGrams: number;
  activeRecordCount: number;
  totalRecordCount: number;
  milestoneTitle: string;
  milestoneProgressRatio: number;
  nextMilestoneTitle: string | null;
}

/** 海报渲染快照（供 Canvas 海报弹窗消费，与 UI 解耦）。 */
export interface CalendarPosterData {
  periodHeadline: string;
  companionBadge: string;
  totalGramsText: string;
  milestoneTitle: string;
  milestoneProgressRatio: number;
  buyCount: number;
  buyGramsText: string;
  soldCount: number;
  soldGramsText: string;
  giftCount: number;
  giftGramsText: string;
  activeDayIndices: number[];
  daysInMonth: number;
  hideAmounts: boolean;
  watermarkDate: string;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** 按 UTC 日历口径生成 YYYY-MM-DD 键，与 selectCalendarEvents 保持一致。 */
export function utcDayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/** 从日历事件 ID 中提取底层持仓记录 ID，便于跳转持仓详情。 */
export function recordIdFromCalendarEvent(event: CalendarEvent): string {
  if (event.id.startsWith("buy-")) return event.id.slice(4);
  if (event.id.startsWith("dispose-")) return event.id.slice(8);
  return event.id;
}

/**
 * 构建周一为首日的月历网格（固定 35 或 42 格）。
 * @param year 公历年份（如 2026）
 * @param month 公历月份（1..12）
 */
export function buildCalendarMonthGrid(
  year: number,
  month: number,
  events: readonly CalendarEvent[],
  todayMs: number = Date.now(),
): CalendarDayCell[] {
  const byDay = new Map<
    string,
    { buyGrams: number; soldGrams: number; giftGrams: number; buyCount: number; soldCount: number; giftCount: number }
  >();

  for (const event of events) {
    const key = utcDayKey(event.date);
    const bucket = byDay.get(key) ?? {
      buyGrams: 0,
      soldGrams: 0,
      giftGrams: 0,
      buyCount: 0,
      soldCount: 0,
      giftCount: 0,
    };
    if (event.kind === "buy") {
      bucket.buyGrams += event.grams;
      bucket.buyCount += 1;
    } else if (event.kind === "sold") {
      bucket.soldGrams += event.grams;
      bucket.soldCount += 1;
    } else if (event.kind === "gift") {
      bucket.giftGrams += event.grams;
      bucket.giftCount += 1;
    }
    byDay.set(key, bucket);
  }

  const todayKey = utcDayKey(todayMs);
  const firstOfMonth = new Date(Date.UTC(year, month - 1, 1));
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  // 周一=0 .. 周日=6
  const leadingOffset = (firstOfMonth.getUTCDay() + 6) % 7;
  const totalCells = leadingOffset + daysInMonth <= 35 ? 35 : 42;

  const cells: CalendarDayCell[] = [];
  for (let index = 0; index < totalCells; index += 1) {
    const dayOffset = index - leadingOffset;
    const cellDate = new Date(Date.UTC(year, month - 1, 1 + dayOffset, 12, 0, 0));
    const cellYear = cellDate.getUTCFullYear();
    const cellMonth = cellDate.getUTCMonth() + 1;
    const cellDay = cellDate.getUTCDate();
    const key = `${cellYear}-${pad2(cellMonth)}-${pad2(cellDay)}`;
    const bucket = byDay.get(key);
    const buyCount = bucket?.buyCount ?? 0;
    const soldCount = bucket?.soldCount ?? 0;
    const giftCount = bucket?.giftCount ?? 0;

    cells.push({
      key,
      year: cellYear,
      month: cellMonth,
      day: cellDay,
      dateMs: cellDate.getTime(),
      inCurrentMonth: cellYear === year && cellMonth === month,
      isToday: key === todayKey,
      buyGrams: bucket?.buyGrams ?? 0,
      soldGrams: bucket?.soldGrams ?? 0,
      giftGrams: bucket?.giftGrams ?? 0,
      buyCount,
      soldCount,
      giftCount,
      totalEvents: buyCount + soldCount + giftCount,
    });
  }

  return cells;
}

/** 计算记金陪伴统计。 */
export function computeCompanionStats(
  records: readonly HoldingRecord[],
  nowMs: number = Date.now(),
): CalendarCompanionStats {
  const active = records.filter(
    (record) => record.disposition === "holding" && Number.isFinite(record.grams) && record.grams > 0,
  );
  const activeGrams = active.reduce((sum, record) => sum + record.grams, 0);
  const milestone = evaluateMilestoneProgress(activeGrams);

  let firstRecordMs: number | null = null;
  for (const record of records) {
    const candidate = Number.isFinite(record.timestamp) ? record.timestamp : record.createdAt;
    if (!Number.isFinite(candidate)) continue;
    if (firstRecordMs === null || candidate < firstRecordMs) {
      firstRecordMs = candidate;
    }
  }

  const DAY_MS = 86_400_000;
  const companionDays =
    firstRecordMs === null ? 0 : Math.max(1, Math.floor(Math.max(0, nowMs - firstRecordMs) / DAY_MS) + 1);

  return {
    firstRecordMs,
    companionDays,
    activeGrams,
    activeRecordCount: active.length,
    totalRecordCount: records.length,
    milestoneTitle: milestone.current ? milestone.current.title : "攒金起步",
    milestoneProgressRatio: milestone.progressRatio,
    nextMilestoneTitle: milestone.next ? milestone.next.title : null,
  };
}

/** 格式化日历周期标题。 */
export function calendarPeriodHeadline(period: CalendarPeriod, anchorMs: number): string {
  if (period === "all") return "全部记录";
  const d = new Date(anchorMs);
  const y = d.getUTCFullYear();
  const m = pad2(d.getUTCMonth() + 1);
  const day = pad2(d.getUTCDate());
  if (period === "day") return `${y}年${m}月${day}日`;
  if (period === "month") return `${y}年${m}月`;
  return `${y}年`;
}

/** 前后切换日历周期锚点（防止月末日期切月溢出）。 */
export function shiftCalendarAnchor(anchorMs: number, period: CalendarPeriod, delta: number): number {
  if (period === "all" || delta === 0) return anchorMs;
  const d = new Date(anchorMs);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth();
  const day = d.getUTCDate();

  if (period === "day") {
    return Date.UTC(year, month, day + delta, 12, 0, 0);
  }
  if (period === "month") {
    const targetLastDay = new Date(Date.UTC(year, month + delta + 1, 0)).getUTCDate();
    return Date.UTC(year, month + delta, Math.min(day, targetLastDay), 12, 0, 0);
  }
  const targetLastDay = new Date(Date.UTC(year + delta, month + 1, 0)).getUTCDate();
  return Date.UTC(year + delta, month, Math.min(day, targetLastDay), 12, 0, 0);
}

/** 构造陪伴日历分享海报数据快照。 */
export function buildCalendarPosterData(params: {
  period: CalendarPeriod;
  anchorMs: number;
  summary: CalendarSummary;
  companion: CalendarCompanionStats;
  monthCells: readonly CalendarDayCell[];
  hideAmounts: boolean;
  nowMs?: number;
}): CalendarPosterData {
  const { period, anchorMs, summary, companion, monthCells, hideAmounts } = params;
  const now = new Date(params.nowMs ?? Date.now());
  const watermarkDate = `${now.getUTCFullYear()}.${pad2(now.getUTCMonth() + 1)}.${pad2(now.getUTCDate())}`;

  const inMonth = monthCells.filter((cell) => cell.inCurrentMonth);
  const activeDayIndices = inMonth.filter((cell) => cell.totalEvents > 0).map((cell) => cell.day);

  const companionBadge =
    companion.companionDays > 0 ? `陪伴第 ${companion.companionDays} 天` : "开启攒金之旅";

  return {
    periodHeadline: calendarPeriodHeadline(period, anchorMs),
    companionBadge,
    totalGramsText: hideAmounts ? "•••• g" : `${formatVaultGrams(companion.activeGrams)} g`,
    milestoneTitle: hideAmounts ? "隐私脱敏模式" : companion.milestoneTitle,
    milestoneProgressRatio: hideAmounts ? 0 : companion.milestoneProgressRatio,
    buyCount: summary.purchases.count,
    buyGramsText: hideAmounts ? "••••" : `${formatVaultGrams(summary.purchases.grams)}g`,
    soldCount: summary.sales.count,
    soldGramsText: hideAmounts ? "••••" : `${formatVaultGrams(summary.sales.grams)}g`,
    giftCount: summary.gifts.count,
    giftGramsText: hideAmounts ? "••••" : `${formatVaultGrams(summary.gifts.grams)}g`,
    activeDayIndices,
    daysInMonth: inMonth.length || 30,
    hideAmounts,
    watermarkDate,
  };
}
