import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  Layers,
  RefreshCw,
} from "lucide-react";

import type { MarketStatusResponse } from "@/api/adminData";
import type { MacroSyncStatusResponse, ManualSeriesItem } from "@/api/adminMacro";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { formatBeijingTime } from "@/lib/format";
import type { ManualSeriesTabId } from "./macroForm";
import type {
  DataAdminTab,
  DataAnomalyItem,
  GlobalHealthSummary,
  SourceIntegrationGroup,
} from "./dataOverviewModel";

export type LoadableState<T> =
  | { status: "loading" }
  | { status: "success"; data: T }
  | { status: "error"; message: string };

export interface DataOverviewTabProps {
  marketState: LoadableState<MarketStatusResponse>;
  syncState: LoadableState<MacroSyncStatusResponse>;
  manualState: LoadableState<ManualSeriesItem[]>;
  summary: GlobalHealthSummary;
  anomalies: readonly DataAnomalyItem[];
  sourceGroups: readonly SourceIntegrationGroup[];
  onRetryMarket: () => void;
  onRetrySync: () => void;
  onRetryManual: () => void;
  onJumpToTab: (
    tab: DataAdminTab,
    options?: { seriesId?: ManualSeriesTabId; macroSourceKey?: string; macroAttentionOnly?: boolean },
  ) => void;
}

export function DataOverviewTab({
  marketState,
  syncState,
  manualState,
  summary,
  anomalies,
  sourceGroups,
  onRetryMarket,
  onRetrySync,
  onRetryManual,
  onJumpToTab,
}: DataOverviewTabProps) {
  const initialLoading =
    marketState.status === "loading" &&
    syncState.status === "loading" &&
    manualState.status === "loading";

  const partialErrors: Array<{ key: string; title: string; message: string; onRetry: () => void }> =
    [];
  if (marketState.status === "error") {
    partialErrors.push({
      key: "market",
      title: "行情状态加载失败",
      message: marketState.message,
      onRetry: onRetryMarket,
    });
  }
  if (syncState.status === "error") {
    partialErrors.push({
      key: "macro",
      title: "宏观同步状态加载失败",
      message: syncState.message,
      onRetry: onRetrySync,
    });
  }
  if (manualState.status === "error") {
    partialErrors.push({
      key: "manual",
      title: "手工维护序列加载失败",
      message: manualState.message,
      onRetry: onRetryManual,
    });
  }

  const allLoadedWithoutError =
    marketState.status === "success" &&
    syncState.status === "success" &&
    manualState.status === "success";

  const latestCheckedAt =
    marketState.status === "success" ? marketState.data.checked_at : null;
  const latestMacroSyncAt =
    syncState.status === "success" ? syncState.data.last_synced_at : null;

  return (
    <div className="data-tab-panel">
      {partialErrors.length > 0 ? (
        <div className="data-partial-errors" role="alert">
          {partialErrors.map((err) => (
            <div key={err.key} className="data-partial-error-item">
              <div className="data-partial-error-copy">
                <AlertCircle className="data-partial-error-icon" aria-hidden="true" />
                <div className="data-partial-error-text">
                  <strong>{err.title}</strong>
                  <span>{err.message}</span>
                </div>
              </div>
              <Button variant="secondary" size="sm" onClick={err.onRetry}>
                <RefreshCw />
                重试
              </Button>
            </div>
          ))}
        </div>
      ) : null}

      {/* 上半区：全站异常项清单 */}
      <Card className="macro-section-card">
        <div className="macro-section-header">
          <div className="macro-section-heading">
            <h2>全站异常与待处理清单</h2>
            <p className="macro-section-subtitle">
              合并行情链路、宏观抓取与手工维护告警，按「故障 &gt; 滞后 &gt; 备源降级 &gt; 待同步」排序。
            </p>
          </div>
          {anomalies.length > 0 ? (
            <Badge variant={summary.errorCount > 0 ? "destructive" : "warning"}>
              <AlertTriangle aria-hidden="true" />
              共 {anomalies.length} 项需关注
            </Badge>
          ) : allLoadedWithoutError ? (
            <Badge variant="success">全部正常</Badge>
          ) : null}
        </div>

        {initialLoading ? (
          <OverviewSkeleton />
        ) : anomalies.length === 0 ? (
          allLoadedWithoutError ? (
            <div className="data-healthy-banner" role="status">
              <span className="data-healthy-icon" aria-hidden="true">
                <CheckCircle2 />
              </span>
              <div className="data-healthy-body">
                <h3 className="data-healthy-title">
                  全站 {summary.totalCount} 项数据源均更新正常
                </h3>
                <p className="data-healthy-meta">
                  行情检查于 {formatBeijingTime(latestCheckedAt)} · 宏观最近同步于{" "}
                  {formatBeijingTime(latestMacroSyncAt)}
                </p>
              </div>
            </div>
          ) : (
            <div className="macro-state-box">
              <EmptyState
                icon={
                  <span className="macro-state-icon" aria-hidden="true">
                    <Database />
                  </span>
                }
                title="暂无已检出的异常项"
                description="部分数据模块正在加载或请求失败，请待全部加载完成后确认全站状态"
              />
            </div>
          )
        ) : (
          <div className="data-anomaly-list">
            {anomalies.map((item) => (
              <div key={item.key} className="data-anomaly-row" data-severity={item.severity}>
                <div className="data-anomaly-main">
                  <div className="data-anomaly-top">
                    <Badge variant={item.severityVariant}>{item.severityLabel}</Badge>
                    <Badge variant="secondary">{item.categoryLabel}</Badge>
                    {item.isCoreOrIos ? (
                      <Badge variant="default">
                        {item.category === "market" ? "iOS 在用" : "核心"}
                      </Badge>
                    ) : null}
                    <span className="data-anomaly-source">{item.sourceLabel}</span>
                  </div>
                  <div className="data-anomaly-title-line">
                    <span className="data-anomaly-title">{item.title}</span>
                    <span className="macro-mono-muted">{item.identifier}</span>
                  </div>
                  <p className="data-anomaly-reason">{item.reason}</p>
                </div>
                <div className="data-anomaly-action">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      onJumpToTab(item.targetTab, {
                        seriesId: item.targetSeriesId,
                        macroAttentionOnly: item.targetTab === "macro",
                      })
                    }
                  >
                    {item.targetTab === "market"
                      ? "查看行情"
                      : item.targetTab === "manual"
                        ? "去维护"
                        : "查看宏观"}
                    <ArrowRight />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* 下半区：系统数据集成总览（按数据源分组） */}
      <Card className="macro-section-card">
        <div className="macro-section-header">
          <div className="macro-section-heading">
            <h2>系统数据集成总览</h2>
            <p className="macro-section-subtitle">
              按上游数据源汇总行情链路、宏观指标、手工维护、衍生计算与静态基线的集成数量及健康分布。
            </p>
          </div>
          {sourceGroups.length > 0 ? (
            <Badge variant="secondary">
              <Layers aria-hidden="true" />
              共 {sourceGroups.length} 类数据源
            </Badge>
          ) : null}
        </div>

        {initialLoading ? (
          <SourceGridSkeleton />
        ) : sourceGroups.length === 0 ? (
          <div className="macro-state-box">
            <EmptyState
              icon={
                <span className="macro-state-icon" aria-hidden="true">
                  <Layers />
                </span>
              }
              title="暂无数据源集成记录"
              description="等待行情与宏观状态返回后自动汇总"
            />
          </div>
        ) : (
          <div className="data-source-grid">
            {sourceGroups.map((group) => {
              const hasError = group.errorCount > 0;
              const hasWarning = group.warningCount > 0;
              const tone = hasError ? "destructive" : hasWarning ? "warning" : "success";

              return (
                <button
                  key={group.key}
                  type="button"
                  className="data-source-card"
                  data-tone={tone}
                  onClick={() =>
                    onJumpToTab(group.targetTab, {
                      macroSourceKey: group.filterSourceKey,
                    })
                  }
                >
                  <div className="data-source-card-top">
                    <div className="data-source-name-wrap">
                      <span className="data-source-name">{group.label}</span>
                      <div className="data-source-scopes">
                        {group.scopes.map((scope) => (
                          <Badge key={scope} variant="muted">
                            {scope}
                          </Badge>
                        ))}
                      </div>
                    </div>
                    <span className="data-source-total">{group.totalCount} 项</span>
                  </div>

                  <div className="data-source-counts">
                    <span className="data-source-count" data-tone="success">
                      正常 {group.healthyCount}
                    </span>
                    {group.warningCount > 0 ? (
                      <span className="data-source-count" data-tone="warning">
                        滞后/降级 {group.warningCount}
                      </span>
                    ) : null}
                    {group.errorCount > 0 ? (
                      <span className="data-source-count" data-tone="destructive">
                        故障 {group.errorCount}
                      </span>
                    ) : null}
                  </div>

                  {group.sampleItems.length > 0 ? (
                    <p className="data-source-samples">
                      {group.sampleItems.join("、")}
                      {group.totalCount > group.sampleItems.length
                        ? ` 等 ${group.totalCount} 项`
                        : ""}
                    </p>
                  ) : null}
                </button>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div className="macro-skeleton-block" role="status" aria-label="正在加载全站异常清单">
      {[0, 1, 2].map((index) => (
        <div key={index} className="macro-skeleton-row" aria-hidden="true">
          <Skeleton className="macro-skeleton-line-lg" />
          <Skeleton className="macro-skeleton-badge" />
        </div>
      ))}
    </div>
  );
}

function SourceGridSkeleton() {
  return (
    <div className="data-source-grid" aria-hidden="true">
      {[0, 1, 2, 3, 4, 5].map((index) => (
        <div key={index} className="data-source-card-skeleton">
          <Skeleton className="macro-skeleton-line-md" />
          <Skeleton className="macro-skeleton-line-sm" />
        </div>
      ))}
    </div>
  );
}
