import { useMemo, type RefObject } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Database,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";

import type { ManualObservation, ManualSeriesItem } from "@/api/adminMacro";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import type { LoadableState } from "./DataOverviewTab";
import {
  MANUAL_SERIES_TABS,
  formatTons,
  sortObservationsDesc,
  type ManualSeriesTabId,
} from "./macroForm";

export interface ManualSeriesTabProps {
  state: LoadableState<ManualSeriesItem[]>;
  activeSeriesId: ManualSeriesTabId;
  mutationBusy: boolean;
  titleRef: RefObject<HTMLHeadingElement | null>;
  onSelectSeries: (seriesId: ManualSeriesTabId) => void;
  onCreate: () => void;
  onEdit: (observation: ManualObservation) => void;
  onDelete: (observation: ManualObservation) => void;
  onRetry: () => void;
}

export function ManualSeriesTab({
  state,
  activeSeriesId,
  mutationBusy,
  titleRef,
  onSelectSeries,
  onCreate,
  onEdit,
  onDelete,
  onRetry,
}: ManualSeriesTabProps) {
  const activeSeries: ManualSeriesItem | null =
    state.status === "success"
      ? (state.data.find((item) => item.series_id === activeSeriesId) ?? null)
      : null;

  const sortedObservations = useMemo(
    () => (activeSeries ? sortObservationsDesc(activeSeries.observations) : []),
    [activeSeries],
  );

  return (
    <div className="data-tab-panel">
      <Card className="macro-section-card">
        <div className="macro-section-header">
          <div className="macro-section-heading">
            <h2 ref={titleRef} tabIndex={-1}>
              央行净购金手工维护
            </h2>
            <p className="macro-section-subtitle">
              录入或修订世界黄金协会（WGC）央行净购金数据，变更后自动触发黄金温度重算。
            </p>
          </div>
          <Button
            variant="primary"
            disabled={mutationBusy || state.status !== "success"}
            onClick={onCreate}
          >
            <Plus />
            新增记录
          </Button>
        </div>

        <div className="macro-tab-group" role="group" aria-label="选择央行净购金序列">
          {MANUAL_SERIES_TABS.map((tab) => {
            const matched =
              state.status === "success"
                ? state.data.find((item) => item.series_id === tab.seriesId)
                : undefined;
            return (
              <Button
                key={tab.seriesId}
                type="button"
                variant="secondary"
                aria-pressed={activeSeriesId === tab.seriesId}
                disabled={mutationBusy}
                onClick={() => onSelectSeries(tab.seriesId)}
              >
                {tab.label}
                {matched?.stale ? <Badge variant="warning">陈旧</Badge> : null}
              </Button>
            );
          })}
        </div>

        {state.status === "loading" ? (
          <ManualSeriesSkeleton />
        ) : state.status === "error" ? (
          <div className="macro-state-box macro-state-error" role="alert">
            <EmptyState
              icon={
                <span className="macro-state-icon" aria-hidden="true">
                  <AlertCircle />
                </span>
              }
              title="央行净购金序列加载失败"
              description={state.message}
              action={
                <Button variant="secondary" onClick={onRetry}>
                  <RefreshCw />
                  重试
                </Button>
              }
            />
          </div>
        ) : !activeSeries ? (
          <div className="macro-state-box">
            <EmptyState
              icon={
                <span className="macro-state-icon" aria-hidden="true">
                  <Database />
                </span>
              }
              title="未找到对应序列"
              description={`后端未返回 ${activeSeriesId} 的配置记录`}
            />
          </div>
        ) : (
          <>
            <div className="macro-series-meta">
              <div className="macro-series-meta-main">
                <span className="macro-series-name">
                  {activeSeries.name_zh || activeSeries.series_id}
                </span>
                <span className="macro-mono-muted">
                  最新观测日：{activeSeries.latest_obs_date || "暂无"}
                </span>
                <span className="macro-mono-muted">
                  共 {activeSeries.observations.length} 条 · 单位：{activeSeries.unit || "吨"}
                </span>
              </div>
              <div className="macro-series-meta-status">
                {activeSeries.stale ? (
                  <Badge variant="warning">
                    <AlertTriangle aria-hidden="true" />
                    数据陈旧
                  </Badge>
                ) : (
                  <Badge variant="success">数据正常</Badge>
                )}
              </div>
            </div>

            {activeSeries.stale && activeSeries.stale_reason ? (
              <div className="macro-stale-banner" role="status">
                <AlertTriangle className="macro-stale-banner-icon" aria-hidden="true" />
                <p className="macro-stale-banner-text">{activeSeries.stale_reason}</p>
              </div>
            ) : null}

            <Separator />

            {sortedObservations.length === 0 ? (
              <div className="macro-state-box">
                <EmptyState
                  icon={
                    <span className="macro-state-icon" aria-hidden="true">
                      <Database />
                    </span>
                  }
                  title="还没有手工录入记录"
                  description="点击右上角「新增记录」录入第一条央行净购金数据"
                />
              </div>
            ) : (
              <div className="macro-obs-list">
                <div className="macro-obs-header" aria-hidden="true">
                  <span>观测日</span>
                  <span>发布日</span>
                  <span>净购金</span>
                  <span className="macro-obs-header-actions">操作</span>
                </div>
                {sortedObservations.map((observation) => (
                  <div key={observation.obs_date} className="macro-obs-row">
                    <div className="macro-obs-cell-date">
                      <span className="macro-cell-label">观测日</span>
                      <span className="macro-obs-date-primary">{observation.obs_date}</span>
                      {observation.period_end && observation.period_end !== observation.obs_date ? (
                        <span className="macro-mono-muted">周期末 {observation.period_end}</span>
                      ) : null}
                    </div>
                    <div className="macro-obs-cell-release">
                      <span className="macro-cell-label">发布日</span>
                      <span className="macro-mono-text">{observation.release_date || "—"}</span>
                    </div>
                    <div className="macro-obs-cell-value">
                      <span className="macro-cell-label">净购金</span>
                      <span className="macro-obs-tons">{formatTons(observation.value)}</span>
                    </div>
                    <div className="macro-obs-cell-actions">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={mutationBusy}
                        onClick={() => onEdit(observation)}
                      >
                        <Pencil />
                        编辑
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={mutationBusy}
                        onClick={() => onDelete(observation)}
                      >
                        <Trash2 />
                        删除
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  );
}

function ManualSeriesSkeleton() {
  return (
    <div className="macro-skeleton-block" role="status" aria-label="正在加载央行净购金序列">
      <div className="macro-skeleton-meta" aria-hidden="true">
        <Skeleton className="macro-skeleton-line-lg" />
        <Skeleton className="macro-skeleton-badge" />
      </div>
      {[0, 1, 2, 3].map((index) => (
        <div key={index} className="macro-skeleton-row" aria-hidden="true">
          <Skeleton className="macro-skeleton-line-md" />
          <Skeleton className="macro-skeleton-line-sm" />
        </div>
      ))}
    </div>
  );
}
