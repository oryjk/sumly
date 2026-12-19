import type {
  MacroSyncSeriesState,
  MacroSyncStatusResponse,
} from "../../api/adminMacro.ts";

export type SyncStatusFilter = "all" | "attention" | "ok";

export type SyncBadgeVariant = "success" | "warning" | "destructive" | "default" | "muted" | "secondary";

export interface SyncStatusMeta {
  label: string;
  variant: SyncBadgeVariant;
}

const ATTENTION_STATUSES = new Set(["error", "degraded", "pending"]);

const STATUS_PRIORITY: Readonly<Record<string, number>> = {
  error: 0,
  degraded: 1,
  pending: 2,
  skipped: 3,
  ok: 5,
};

function statusRank(status: string): number {
  return Object.hasOwn(STATUS_PRIORITY, status) ? STATUS_PRIORITY[status] : 4;
}

export function syncStatusMeta(status: string): SyncStatusMeta {
  switch (status) {
    case "ok":
      return { label: "正常", variant: "success" };
    case "degraded":
      return { label: "降级", variant: "warning" };
    case "error":
      return { label: "错误", variant: "destructive" };
    case "pending":
      return { label: "待同步", variant: "default" };
    case "skipped":
      return { label: "已跳过", variant: "muted" };
    default:
      return { label: status || "未知", variant: "secondary" };
  }
}

export function attentionCount(data: MacroSyncStatusResponse): number {
  return data.error_count + data.degraded_count + data.pending_count;
}

export function matchesStatusFilter(status: string, filter: SyncStatusFilter): boolean {
  if (filter === "all") {
    return true;
  }
  if (filter === "attention") {
    return ATTENTION_STATUSES.has(status);
  }
  return status === "ok";
}

export function filterAndSortSyncStates(
  states: readonly MacroSyncSeriesState[],
  filter: SyncStatusFilter,
  keyword: string,
): MacroSyncSeriesState[] {
  const needle = keyword.trim().toLowerCase();

  return states
    .filter((item) => {
      if (!matchesStatusFilter(item.status, filter)) {
        return false;
      }
      if (!needle) {
        return true;
      }
      return (
        item.series_id.toLowerCase().includes(needle) ||
        item.source.toLowerCase().includes(needle)
      );
    })
    .sort((left, right) => {
      const rankDiff = statusRank(left.status) - statusRank(right.status);
      if (rankDiff !== 0) {
        return rankDiff;
      }
      return left.series_id.localeCompare(right.series_id, "en");
    });
}
