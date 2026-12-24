import { totalPurchaseCost } from "./disposal";
import type { HoldingRecord } from "@/types/holdings";
import { utcDayKey } from "./calendar";

export interface CalendarQuote {
  close: number;
  profit: number | null;
}

/** 按账本估算月内日盈亏。只消费已折算的交易日收盘价，无行情的日期留空。 */
export function calendarQuotes(
  records: readonly HoldingRecord[],
  bars: readonly { date: string; close: number }[],
  month: string,
  today: string,
): Record<string, CalendarQuote> {
  const scoped = records.map((record) => ({
    record,
    bought: utcDayKey(record.timestamp),
    disposed: record.disposition !== "holding" && record.disposedAt !== null ? utcDayKey(record.disposedAt) : null,
  }));
  const days: Record<string, CalendarQuote> = {};
  let previous: number | null = null;
  // 日线按交易日升序。历史月份首日仍使用上一个交易日的收盘价。
  for (const { date, close } of bars) {
    if (date > today) break;
    if (!Number.isFinite(close) || close <= 0) {
      previous = null;
      continue;
    }
    if (date.startsWith(month + "-")) {
      let profit: number | null = null;
      let missing = false;
      for (const { record, bought, disposed } of scoped) {
        if (bought > date || (disposed && disposed < date)) continue;
        const grams = record.grams * record.purity;
        if (disposed === date && record.disposition === "gift") {
          profit ??= 0;
          continue;
        }
        const sameDay = bought === date;
        const buyPrice =
          record.unitPriceCNY > 0 ? record.unitPriceCNY : totalPurchaseCost(record) / record.grams;
        const base = sameDay ? buyPrice : previous;
        if (base === null || !Number.isFinite(base) || base <= 0) {
          missing = true;
          break;
        }
        // 已拆分的每段各算一次。同日买卖按实际克数抵扣本金，赠送不作亏损。
        const delta =
          disposed === date
            ? record.disposalAmount - (sameDay ? record.grams : grams) * base
            : grams * (close - base);
        profit = (profit ?? 0) + delta;
      }
      days[date] = {
        close,
        profit:
          missing || profit === null || !Number.isFinite(profit) ? null : Math.abs(profit) < 1e-9 ? 0 : profit,
      };
    }
    previous = close;
  }
  return days;
}
