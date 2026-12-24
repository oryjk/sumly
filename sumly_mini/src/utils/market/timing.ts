/**
 * 实时窗口状态判定与图表时间格式化。
 * 规则与 iOS 端 RealtimeChartTiming.state 一致：
 * 样本容差取 max(20 秒, 采样周期 × 2)；报价超过 180 秒同样视为暂停。
 */
import { QUOTE_STALE_SECONDS, type ChartPoint, type RealtimeState } from "@/types/market";

/** 样本容差下限（秒）。 */
const MIN_SAMPLE_TOLERANCE_SECONDS = 20;

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/**
 * 判定实时窗口状态。
 * @param sampleMs 最后样本时间戳，无样本为 null
 * @param quoteMs 最后报价时间戳，无报价为 null
 * @param intervalSeconds 采样周期（5 或 60）
 * @param nowMs 当前时间戳
 */
export function realtimeState(
  sampleMs: number | null,
  quoteMs: number | null,
  intervalSeconds: number,
  nowMs: number,
): RealtimeState {
  if (sampleMs === null || !Number.isFinite(sampleMs)) {
    return "empty";
  }
  const toleranceMs = Math.max(MIN_SAMPLE_TOLERANCE_SECONDS, intervalSeconds * 2) * 1000;
  if (nowMs - sampleMs > toleranceMs) {
    return "paused";
  }
  if (quoteMs !== null && Number.isFinite(quoteMs) && nowMs - quoteMs > QUOTE_STALE_SECONDS * 1000) {
    return "paused";
  }
  return "live";
}

/** 状态对应的窗口说明文案。 */
export function realtimeCaption(state: RealtimeState): string {
  switch (state) {
    case "live":
      return "实时更新中";
    case "paused":
      return "休市/更新暂停 · 保留最近真实走势";
    default:
      return "暂无实时走势";
  }
}

/** 格式化图表选点时间，避免渲染原始毫秒时间戳。 */
export function formatChartPointTime(point: Pick<ChartPoint, "time" | "granularity">): string {
  if (!Number.isFinite(point.time)) return "";
  const parsed = new Date(point.time);
  if (Number.isNaN(parsed.getTime())) return "";
  if (point.granularity === "annual") {
    return `${parsed.getUTCFullYear()} 年 · 年均价参考`;
  }
  if (point.granularity === "daily") {
    return `${parsed.getUTCFullYear()}-${pad2(parsed.getUTCMonth() + 1)}-${pad2(parsed.getUTCDate())} · 收盘`;
  }
  return `${pad2(parsed.getMonth() + 1)}-${pad2(parsed.getDate())} ${pad2(parsed.getHours())}:${pad2(parsed.getMinutes())}:${pad2(parsed.getSeconds())}`;
}

/** 格式化上游报价时间（分钟精度）。 */
export function formatQuoteSourceTime(value: string | undefined | null): string {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return `${parsed.getFullYear()}.${pad2(parsed.getMonth() + 1)}.${pad2(parsed.getDate())} ${pad2(parsed.getHours())}:${pad2(parsed.getMinutes())}`;
}

/** 格式化 UTC 日期为 YYYY-MM-DD。 */
export function formatUtcDate(timeMs: number): string {
  if (!Number.isFinite(timeMs)) return "";
  const parsed = new Date(timeMs);
  if (Number.isNaN(parsed.getTime())) return "";
  return `${parsed.getUTCFullYear()}-${pad2(parsed.getUTCMonth() + 1)}-${pad2(parsed.getUTCDate())}`;
}

/** 格式化 UTC 日期为 YYYY年MM月DD日。 */
export function formatUtcFullDateZh(timeMs: number): string {
  if (!Number.isFinite(timeMs)) return "";
  const parsed = new Date(timeMs);
  if (Number.isNaN(parsed.getTime())) return "";
  return `${parsed.getUTCFullYear()}年${pad2(parsed.getUTCMonth() + 1)}月${pad2(parsed.getUTCDate())}日`;
}

/** 格式化 UTC 日期为 MM/DD。 */
export function formatUtcShortDate(timeMs: number): string {
  if (!Number.isFinite(timeMs)) return "";
  const parsed = new Date(timeMs);
  if (Number.isNaN(parsed.getTime())) return "";
  return `${pad2(parsed.getUTCMonth() + 1)}/${pad2(parsed.getUTCDate())}`;
}
