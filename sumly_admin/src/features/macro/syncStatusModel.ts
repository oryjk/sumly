import type {
  MacroSyncSeriesState,
  MacroSyncStatusResponse,
} from "../../api/adminMacro.ts";

export type SyncStatusFilter = "all" | "attention" | "stale" | "error" | "ok";

export type MacroCoreFilter = "all" | "core" | "reference";

export type MacroEffectiveStatus = "error" | "stale" | "degraded" | "pending" | "skipped" | "ok";

export type SyncBadgeVariant =
  | "success"
  | "warning"
  | "destructive"
  | "default"
  | "muted"
  | "secondary";

export interface SyncStatusMeta {
  label: string;
  variant: SyncBadgeVariant;
}

export interface MacroSyncFilterOptions {
  status: SyncStatusFilter;
  source?: string;
  core?: MacroCoreFilter;
  keyword?: string;
}

export interface MacroFilterCounts {
  all: number;
  attention: number;
  stale: number;
  error: number;
  ok: number;
}

export interface MacroSourceOption {
  key: string;
  label: string;
  count: number;
}

const SOURCE_KEY_ALIASES: Readonly<Record<string, string>> = {
  sina: "sina",
  新浪: "sina",
  新浪财经: "sina",
  jijinhao: "jijinhao",
  集金号: "jijinhao",
  sge: "sge",
  上金所: "sge",
  上海黄金交易所: "sge",
  eastmoney: "eastmoney",
  东方财富: "eastmoney",
  treasury: "treasury",
  财政部: "treasury",
  美国财政部: "treasury",
  fred: "fred",
  yahoo: "yahoo",
  yahoo_finance: "yahoo",
  "yahoo finance": "yahoo",
  spdr: "spdr",
  cftc: "cftc",
  imf: "imf",
  bitcoin: "bitcoin",
  btc: "bitcoin",
  manual: "manual",
  seedcsv: "manual",
  手工维护: "manual",
  derived: "derived",
  衍生计算: "derived",
  static: "static",
  baseline: "static",
  historical: "static",
  静态基线: "static",
};

const SOURCE_LABELS: Readonly<Record<string, string>> = {
  sina: "新浪财经",
  jijinhao: "集金号",
  sge: "上金所",
  eastmoney: "东方财富",
  treasury: "财政部",
  fred: "FRED",
  yahoo: "Yahoo",
  spdr: "SPDR",
  cftc: "CFTC",
  imf: "IMF",
  bitcoin: "比特币",
  manual: "手工维护",
  derived: "衍生计算",
  static: "静态基线",
};

export const SOURCE_DISPLAY_ORDER: readonly string[] = [
  "sina",
  "jijinhao",
  "sge",
  "eastmoney",
  "treasury",
  "fred",
  "yahoo",
  "spdr",
  "cftc",
  "imf",
  "bitcoin",
  "manual",
  "derived",
  "static",
];

const FREQUENCY_LABELS: Readonly<Record<string, string>> = {
  daily: "日频",
  weekly: "周频",
  monthly: "月频",
  quarterly: "季频",
  annual: "年频",
  yearly: "年频",
  realtime: "实时",
  intraday: "分时",
  static: "静态",
};

const ATTENTION_EFFECTIVE_STATUSES = new Set<MacroEffectiveStatus>([
  "error",
  "stale",
  "degraded",
  "pending",
]);

const EFFECTIVE_PRIORITY: Readonly<Record<MacroEffectiveStatus, number>> = {
  error: 0,
  stale: 1,
  degraded: 2,
  pending: 3,
  skipped: 4,
  ok: 5,
};

export function normalizeSourceKey(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return "unknown";
  }
  const lowered = trimmed.toLowerCase();
  if (Object.hasOwn(SOURCE_KEY_ALIASES, lowered)) {
    return SOURCE_KEY_ALIASES[lowered];
  }
  if (Object.hasOwn(SOURCE_KEY_ALIASES, trimmed)) {
    return SOURCE_KEY_ALIASES[trimmed];
  }
  return lowered;
}

export function sourceDisplayLabel(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return "未知来源";
  }
  const key = normalizeSourceKey(trimmed);
  if (Object.hasOwn(SOURCE_LABELS, key)) {
    return SOURCE_LABELS[key];
  }
  return trimmed;
}

export function sourceOrderIndex(key: string): number {
  const index = SOURCE_DISPLAY_ORDER.indexOf(key);
  return index === -1 ? SOURCE_DISPLAY_ORDER.length : index;
}

export function frequencyLabel(raw: string): string {
  const lowered = raw.trim().toLowerCase();
  if (!lowered) {
    return "—";
  }
  if (Object.hasOwn(FREQUENCY_LABELS, lowered)) {
    return FREQUENCY_LABELS[lowered];
  }
  return raw;
}

export function resolveMacroEffectiveStatus(
  item: Pick<MacroSyncSeriesState, "status" | "freshness">,
): MacroEffectiveStatus {
  const status = item.status.trim().toLowerCase();
  const freshness = item.freshness.trim().toLowerCase();

  if (status === "error" || freshness === "error") {
    return "error";
  }
  if (freshness === "stale") {
    return "stale";
  }
  if (status === "degraded") {
    return "degraded";
  }
  if (status === "pending" || freshness === "pending") {
    return "pending";
  }
  if (status === "skipped" || freshness === "skipped") {
    return "skipped";
  }
  return "ok";
}

export function syncStatusMeta(status: string): SyncStatusMeta {
  switch (status.trim().toLowerCase()) {
    case "ok":
    case "fresh":
      return { label: "正常", variant: "success" };
    case "stale":
      return { label: "滞后", variant: "warning" };
    case "degraded":
      return { label: "降级", variant: "warning" };
    case "error":
      return { label: "故障", variant: "destructive" };
    case "pending":
      return { label: "待同步", variant: "default" };
    case "skipped":
      return { label: "已跳过", variant: "muted" };
    default:
      return { label: status || "未知", variant: "secondary" };
  }
}

export function attentionCount(data: MacroSyncStatusResponse): number {
  if (data.states.length > 0) {
    return data.states.reduce(
      (count, item) =>
        ATTENTION_EFFECTIVE_STATUSES.has(resolveMacroEffectiveStatus(item)) ? count + 1 : count,
      0,
    );
  }
  return data.error_count + data.stale_count + data.degraded_count + data.pending_count;
}

export function macroFilterCounts(states: readonly MacroSyncSeriesState[]): MacroFilterCounts {
  let attention = 0;
  let stale = 0;
  let error = 0;
  let ok = 0;

  for (const item of states) {
    const effective = resolveMacroEffectiveStatus(item);
    if (ATTENTION_EFFECTIVE_STATUSES.has(effective)) {
      attention += 1;
    }
    if (effective === "stale") {
      stale += 1;
    } else if (effective === "error") {
      error += 1;
    } else if (effective === "ok" || effective === "skipped") {
      ok += 1;
    }
  }

  return {
    all: states.length,
    attention,
    stale,
    error,
    ok,
  };
}

export function extractMacroSourceOptions(
  states: readonly MacroSyncSeriesState[],
): MacroSourceOption[] {
  const counts = new Map<string, { label: string; count: number }>();

  for (const item of states) {
    const key = normalizeSourceKey(item.source);
    const existing = counts.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(key, { label: sourceDisplayLabel(item.source), count: 1 });
    }
  }

  return [...counts.entries()]
    .map(([key, info]) => ({ key, label: info.label, count: info.count }))
    .sort((left, right) => {
      const orderDiff = sourceOrderIndex(left.key) - sourceOrderIndex(right.key);
      if (orderDiff !== 0) {
        return orderDiff;
      }
      return left.label.localeCompare(right.label, "zh-CN");
    });
}

export function formatMacroLagHint(
  item: Pick<MacroSyncSeriesState, "lag_days" | "stale_threshold_days">,
): string | null {
  const hasLag = item.lag_days !== null && Number.isFinite(item.lag_days);
  const hasThreshold = item.stale_threshold_days > 0;

  if (hasLag && hasThreshold) {
    const lag = Math.max(0, Math.round(item.lag_days as number));
    return `滞后 ${lag} 天 / 阈值 ${item.stale_threshold_days} 天`;
  }
  if (hasLag) {
    const lag = Math.max(0, Math.round(item.lag_days as number));
    return `滞后 ${lag} 天`;
  }
  if (hasThreshold) {
    return `阈值 ${item.stale_threshold_days} 天`;
  }
  return null;
}

export function matchesStatusFilter(
  effective: MacroEffectiveStatus,
  filter: SyncStatusFilter,
): boolean {
  switch (filter) {
    case "all":
      return true;
    case "attention":
      return ATTENTION_EFFECTIVE_STATUSES.has(effective);
    case "stale":
      return effective === "stale";
    case "error":
      return effective === "error";
    case "ok":
      return effective === "ok" || effective === "skipped";
  }
}

export function filterAndSortSyncStates(
  states: readonly MacroSyncSeriesState[],
  options: MacroSyncFilterOptions,
): MacroSyncSeriesState[] {
  const sourceFilter = options.source && options.source !== "all" ? normalizeSourceKey(options.source) : "all";
  const coreFilter = options.core ?? "all";
  const needle = (options.keyword ?? "").trim().toLowerCase();

  return states
    .filter((item) => {
      const effective = resolveMacroEffectiveStatus(item);
      if (!matchesStatusFilter(effective, options.status)) {
        return false;
      }
      if (sourceFilter !== "all" && normalizeSourceKey(item.source) !== sourceFilter) {
        return false;
      }
      if (coreFilter === "core" && !item.is_core) {
        return false;
      }
      if (coreFilter === "reference" && item.is_core) {
        return false;
      }
      if (!needle) {
        return true;
      }
      const sourceLabel = sourceDisplayLabel(item.source).toLowerCase();
      return (
        item.series_id.toLowerCase().includes(needle) ||
        item.name_zh.toLowerCase().includes(needle) ||
        item.source.toLowerCase().includes(needle) ||
        sourceLabel.includes(needle) ||
        item.section_name_zh.toLowerCase().includes(needle) ||
        item.usage_tags.some((tag) => tag.toLowerCase().includes(needle))
      );
    })
    .sort((left, right) => {
      const rankDiff =
        EFFECTIVE_PRIORITY[resolveMacroEffectiveStatus(left)] -
        EFFECTIVE_PRIORITY[resolveMacroEffectiveStatus(right)];
      if (rankDiff !== 0) {
        return rankDiff;
      }
      if (left.is_core !== right.is_core) {
        return left.is_core ? -1 : 1;
      }
      return left.series_id.localeCompare(right.series_id, "en");
    });
}
