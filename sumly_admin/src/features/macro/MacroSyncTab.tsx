import { useMemo, type ReactNode } from "react";
import {
  AlertCircle,
  Database,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  SearchX,
} from "lucide-react";

import type { MacroSyncStatusResponse } from "@/api/adminMacro";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatBeijingTime } from "@/lib/format";
import type { LoadableState } from "./DataOverviewTab";
import {
  extractMacroSourceOptions,
  filterAndSortSyncStates,
  formatMacroLagHint,
  frequencyLabel,
  macroFilterCounts,
  resolveMacroEffectiveStatus,
  sourceDisplayLabel,
  syncStatusMeta,
  type MacroCoreFilter,
  type SyncStatusFilter,
} from "./syncStatusModel";

export interface MacroSyncTabProps {
  state: LoadableState<MacroSyncStatusResponse>;
  statusFilter: SyncStatusFilter;
  sourceFilter: string;
  coreFilter: MacroCoreFilter;
  keyword: string;
  onStatusFilterChange: (next: SyncStatusFilter) => void;
  onSourceFilterChange: (next: string) => void;
  onCoreFilterChange: (next: MacroCoreFilter) => void;
  onKeywordChange: (next: string) => void;
  onResetFilters: () => void;
  onRetry: () => void;
}

export function MacroSyncTab({
  state,
  statusFilter,
  sourceFilter,
  coreFilter,
  keyword,
  onStatusFilterChange,
  onSourceFilterChange,
  onCoreFilterChange,
  onKeywordChange,
  onResetFilters,
  onRetry,
}: MacroSyncTabProps) {
  const states = state.status === "success" ? state.data.states : [];

  const counts = useMemo(() => macroFilterCounts(states), [states]);
  const sourceOptions = useMemo(() => extractMacroSourceOptions(states), [states]);

  // 确保当前选中的 sourceFilter 在列表里有效，否则回落 "all" 显示
  const activeSourceValue =
    sourceFilter === "all" || sourceOptions.some((opt) => opt.key === sourceFilter)
      ? sourceFilter
      : "all";

  const filteredStates = useMemo(
    () =>
      filterAndSortSyncStates(states, {
        status: statusFilter,
        source: activeSourceValue,
        core: coreFilter,
        keyword,
      }),
    [states, statusFilter, activeSourceValue, coreFilter, keyword],
  );

  const hasActiveFilters =
    statusFilter !== "all" ||
    activeSourceValue !== "all" ||
    coreFilter !== "all" ||
    keyword.trim().length > 0;

  if (state.status === "loading") {
    return (
      <Card className="macro-section-card">
        <MacroSyncSkeleton />
      </Card>
    );
  }

  if (state.status === "error") {
    return (
      <Card className="macro-section-card">
        <div className="macro-state-box macro-state-error" role="alert">
          <EmptyState
            icon={
              <span className="macro-state-icon" aria-hidden="true">
                <AlertCircle />
              </span>
            }
            title="宏观抓取健康状态加载失败"
            description={state.message}
            action={
              <Button variant="secondary" onClick={onRetry}>
                <RefreshCw />
                重试
              </Button>
            }
          />
        </div>
      </Card>
    );
  }

  const { data } = state;

  const statusOptions: ReadonlyArray<{ value: SyncStatusFilter; label: string }> = [
    { value: "all", label: `全部 (${counts.all})` },
    {
      value: "attention",
      label: counts.attention > 0 ? `需关注 (${counts.attention})` : "需关注 (0)",
    },
    { value: "stale", label: `滞后 (${counts.stale})` },
    { value: "error", label: `故障 (${counts.error})` },
    { value: "ok", label: `正常 (${counts.ok})` },
  ];

  const coreOptions: ReadonlyArray<{ value: MacroCoreFilter; label: string }> = [
    { value: "all", label: "全部重要度" },
    { value: "core", label: "核心指标" },
    { value: "reference", label: "看板参考" },
  ];

  let listContent: ReactNode;
  if (data.states.length === 0) {
    listContent = (
      <div className="macro-state-box">
        <EmptyState
          icon={
            <span className="macro-state-icon" aria-hidden="true">
              <Database />
            </span>
          }
          title="暂无同步状态记录"
          description="后端尚未产生宏观序列抓取记录"
        />
      </div>
    );
  } else if (filteredStates.length === 0) {
    listContent = (
      <div className="macro-state-box">
        <EmptyState
          icon={
            <span className="macro-state-icon" aria-hidden="true">
              <SearchX />
            </span>
          }
          title="没有符合条件的宏观指标"
          description="试试调整状态、数据源、重要度筛选或清空搜索关键词"
          action={
            hasActiveFilters ? (
              <Button variant="secondary" size="sm" onClick={onResetFilters}>
                <RotateCcw />
                重置筛选
              </Button>
            ) : undefined
          }
        />
      </div>
    );
  } else {
    listContent = (
      <div className="macro-sync-list">
        <div className="macro-sync-header" aria-hidden="true">
          <span>指标与用途</span>
          <span>来源 / 频率</span>
          <span>最新观测 / 滞后</span>
          <span>状态</span>
        </div>
        {filteredStates.map((item) => {
          const effective = resolveMacroEffectiveStatus(item);
          const meta = syncStatusMeta(effective);
          const lagHint = formatMacroLagHint(item);
          const errorText = item.last_error.trim();
          const isStaleLag = effective === "stale";

          return (
            <div key={item.series_id} className="macro-sync-row" data-effective={effective}>
              <div className="macro-sync-row-main">
                {/* 列 1：中文名 + series_id + 核心徽标 + 用途标签 */}
                <div className="macro-sync-cell-series">
                  <div className="macro-sync-name-line">
                    <span className="macro-sync-name-zh">
                      {item.name_zh || item.series_id}
                    </span>
                    {item.is_core ? <Badge variant="default">核心</Badge> : null}
                  </div>
                  <div className="macro-sync-sub-line">
                    <span className="macro-mono-muted">{item.series_id}</span>
                    {item.section_name_zh ? (
                      <span className="macro-mono-muted">· {item.section_name_zh}</span>
                    ) : null}
                  </div>
                  {item.usage_tags.length > 0 ? (
                    <div className="macro-usage-tags">
                      {item.usage_tags.map((tag) => (
                        <span key={tag} className="macro-usage-tag">
                          {tag}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>

                {/* 列 2：来源与频率 */}
                <div className="macro-sync-cell-source">
                  <span className="macro-cell-label">来源 / 频率</span>
                  <div className="macro-sync-source-badges">
                    <Badge variant="secondary">{sourceDisplayLabel(item.source)}</Badge>
                    <span className="macro-mono-muted">{frequencyLabel(item.frequency)}</span>
                  </div>
                </div>

                {/* 列 3：最新观测日、样本行数与滞后提示 */}
                <div className="macro-sync-cell-date">
                  <span className="macro-cell-label">最新观测 / 滞后</span>
                  <span className="macro-mono-text">
                    {item.latest_obs_date || "—"}
                    <span className="macro-mono-muted"> · {item.row_count} 行</span>
                  </span>
                  {lagHint ? (
                    <span
                      className="macro-lag-hint"
                      data-stale={isStaleLag || undefined}
                    >
                      {lagHint}
                    </span>
                  ) : null}
                  {item.last_synced_at ? (
                    <span className="macro-mono-muted">
                      同步于 {formatBeijingTime(item.last_synced_at)}
                    </span>
                  ) : null}
                </div>

                {/* 列 4：状态徽标 */}
                <div className="macro-sync-cell-status">
                  <Badge variant={meta.variant}>{meta.label}</Badge>
                </div>
              </div>

              {errorText ? (
                <div className="macro-sync-error-box">
                  <AlertCircle className="macro-sync-error-icon" aria-hidden="true" />
                  <span className="macro-sync-error-text">{errorText}</span>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="data-tab-panel">
      <Card className="macro-section-card">
        <div className="macro-section-header">
          <div className="macro-section-heading">
            <h2>宏观指标监控（{data.total_series} 项）</h2>
            <p className="macro-section-subtitle">
              最新鲜 {data.fresh_count} 项 · 滞后 {data.stale_count} 项 · 故障 {data.error_count}{" "}
              项 · 最近同步：{formatBeijingTime(data.last_synced_at)}
              {data.last_triggered_at
                ? ` · 最近手动触发：${formatBeijingTime(data.last_triggered_at)}`
                : ""}
            </p>
          </div>
          {data.syncing ? (
            <Badge variant="default">
              <Loader2 className="icon-spin" aria-hidden="true" />
              后端同步中
            </Badge>
          ) : null}
        </div>

        <div className="macro-filters-stack">
          <div className="macro-filter-group" role="group" aria-label="按宏观指标状态筛选">
            {statusOptions.map((option) => (
              <Button
                key={option.value}
                type="button"
                variant="ghost"
                size="sm"
                aria-pressed={statusFilter === option.value}
                onClick={() => onStatusFilterChange(option.value)}
              >
                {option.label}
              </Button>
            ))}
          </div>

          <div className="macro-sync-toolbar">
            <div className="macro-select-controls">
              <div className="macro-select-wrap">
                <Select value={activeSourceValue} onValueChange={onSourceFilterChange}>
                  <SelectTrigger aria-label="按数据源筛选">
                    <SelectValue placeholder="全部数据源" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部数据源 ({states.length})</SelectItem>
                    {sourceOptions.map((option) => (
                      <SelectItem key={option.key} value={option.key}>
                        {option.label} ({option.count})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="macro-core-group" role="group" aria-label="按重要度筛选">
                {coreOptions.map((option) => (
                  <Button
                    key={option.value}
                    type="button"
                    variant="secondary"
                    size="sm"
                    aria-pressed={coreFilter === option.value}
                    onClick={() => onCoreFilterChange(option.value)}
                  >
                    {option.label}
                  </Button>
                ))}
              </div>
            </div>

            <div className="macro-search-bar">
              <div className="macro-search-wrap">
                <Search className="macro-search-icon" aria-hidden="true" />
                <Input
                  className="macro-search-input"
                  type="text"
                  inputMode="search"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="搜索中文名、series_id、数据源或用途标签"
                  aria-label="搜索中文名、series_id、数据源或用途标签"
                  value={keyword}
                  onChange={(event) => onKeywordChange(event.target.value)}
                />
              </div>
              {hasActiveFilters ? (
                <Button type="button" variant="ghost" size="sm" onClick={onResetFilters}>
                  <RotateCcw />
                  重置
                </Button>
              ) : null}
            </div>
          </div>
        </div>

        {listContent}
      </Card>
    </div>
  );
}

function MacroSyncSkeleton() {
  return (
    <div className="macro-skeleton-block" role="status" aria-label="正在加载宏观抓取健康状态">
      <div className="macro-skeleton-meta" aria-hidden="true">
        <Skeleton className="macro-skeleton-line-lg" />
        <Skeleton className="macro-skeleton-badge" />
      </div>
      {[0, 1, 2, 3, 4].map((index) => (
        <div key={index} className="macro-skeleton-row" aria-hidden="true">
          <Skeleton className="macro-skeleton-line-lg" />
          <Skeleton className="macro-skeleton-badge" />
        </div>
      ))}
    </div>
  );
}
