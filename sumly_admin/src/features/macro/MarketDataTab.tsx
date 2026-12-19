import {
  AlertCircle,
  AlertTriangle,
  Archive,
  ArrowRight,
  Database,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";

import type { MarketFeedItem, MarketInstrumentStatus, MarketStatusResponse } from "@/api/adminData";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { formatBeijingTime } from "@/lib/format";
import {
  formatLagSeconds,
  formatMarketValue,
  marketStatusMeta,
} from "./dataOverviewModel";
import type { LoadableState } from "./DataOverviewTab";
import { sourceDisplayLabel } from "./syncStatusModel";

export interface MarketDataTabProps {
  state: LoadableState<MarketStatusResponse>;
  onRetry: () => void;
}

export function MarketDataTab({ state, onRetry }: MarketDataTabProps) {
  if (state.status === "loading") {
    return <MarketDataSkeleton />;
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
            title="行情数据健康状态加载失败"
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

  return (
    <div className="data-tab-panel">
      <div className="data-subbar">
        <span className="macro-mono-muted">
          检查时间：{formatBeijingTime(data.checked_at)} · 共 {data.total_feeds} 条行情链路（正常{" "}
          {data.healthy_count} / 备源降级 {data.degraded_count} / 滞后 {data.stale_count} / 故障{" "}
          {data.error_count}）
        </span>
      </div>

      {data.instruments.length === 0 ? (
        <Card className="macro-section-card">
          <div className="macro-state-box">
            <EmptyState
              icon={
                <span className="macro-state-icon" aria-hidden="true">
                  <Database />
                </span>
              }
              title="暂无行情品种配置"
              description="后端尚未返回行情品种状态数据"
            />
          </div>
        </Card>
      ) : (
        <div className="data-instrument-list">
          {data.instruments.map((instrument) => (
            <InstrumentCard key={instrument.id} instrument={instrument} />
          ))}
        </div>
      )}

      {/* 底部静态基线（百年历史年线 1900–2015 等） */}
      {data.static_feeds.length > 0 ? (
        <Card className="macro-section-card">
          <div className="macro-section-header">
            <div className="macro-section-heading">
              <h2>静态历史基线</h2>
              <p className="macro-section-subtitle">
                内置长周期黄金价格基线（如百年历史年线 1900–2015），供长期估值与历史分位参考。
              </p>
            </div>
            <Badge variant="muted">
              <Archive aria-hidden="true" />
              {data.static_feeds.length} 项静态基线
            </Badge>
          </div>

          <div className="data-feed-list">
            {data.static_feeds.map((feed) => (
              <MarketFeedRow key={feed.id} feed={feed} isStatic />
            ))}
          </div>
        </Card>
      ) : null}
    </div>
  );
}

function InstrumentCard({ instrument }: { instrument: MarketInstrumentStatus }) {
  return (
    <Card className="macro-section-card">
      <div className="data-instrument-header">
        <div className="data-instrument-title-block">
          <div className="data-instrument-name-line">
            <h2>{instrument.name || instrument.id}</h2>
            <span className="data-instrument-symbol">{instrument.symbol}</span>
            {instrument.unit ? (
              <span className="macro-mono-muted">单位：{instrument.unit}</span>
            ) : null}
          </div>
          {instrument.session_label ? (
            <p className="macro-section-subtitle">{instrument.session_label}</p>
          ) : null}
        </div>

        <div className="data-instrument-badges">
          {instrument.used_by_ios ? (
            <Badge variant="default">iOS 在用</Badge>
          ) : (
            <Badge variant="muted">仅后端</Badge>
          )}
          {instrument.trading ? (
            <Badge variant="success">交易中</Badge>
          ) : (
            <Badge variant="secondary">休市中</Badge>
          )}
        </div>
      </div>

      <Separator />

      {instrument.feeds.length === 0 ? (
        <p className="macro-section-subtitle">该品种暂未配置采集链路</p>
      ) : (
        <div className="data-feed-list">
          {instrument.feeds.map((feed) => (
            <MarketFeedRow key={feed.id} feed={feed} />
          ))}
        </div>
      )}
    </Card>
  );
}

function MarketFeedRow({
  feed,
  isStatic = false,
}: {
  feed: MarketFeedItem;
  isStatic?: boolean;
}) {
  const statusMeta = marketStatusMeta(feed.status, feed.status_label);
  const primaryLabel = feed.primary_source ? sourceDisplayLabel(feed.primary_source) : "—";
  const secondaryLabel = feed.secondary_source ? sourceDisplayLabel(feed.secondary_source) : "";
  const activeLabel = feed.active_source ? sourceDisplayLabel(feed.active_source) : primaryLabel;
  const lagText = formatLagSeconds(feed.lag_seconds);

  const latestTimeLabel = feed.latest_data_at
    ? formatBeijingTime(feed.latest_data_at)
    : feed.latest_data_date || "—";

  const showReasonBanner =
    feed.status_reason.trim().length > 0 &&
    (feed.in_fallback ||
      feed.status === "degraded" ||
      feed.status === "stale" ||
      feed.status === "error");

  const showErrorBanner = feed.last_error.trim().length > 0 || feed.consecutive_failures > 0;
  const showAnomalyBanner = feed.last_anomaly_detail.trim().length > 0;

  return (
    <div className="data-feed-row" data-status={feed.status}>
      <div className="data-feed-main">
        {/* 列 1：链路名称与状态 */}
        <div className="data-feed-cell-kind">
          <div className="data-feed-kind-line">
            <span className="data-feed-kind-title">
              {isStatic ? feed.instrument_name || feed.kind_label : feed.kind_label || feed.kind}
            </span>
            <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
            {feed.in_fallback ? (
              <Badge variant="warning">
                <AlertTriangle aria-hidden="true" />
                已切备源
              </Badge>
            ) : null}
          </div>
          <span className="macro-mono-muted">
            {feed.id}
            {feed.row_count > 0 ? ` · ${feed.row_count} 行` : ""}
          </span>
        </div>

        {/* 列 2：主备源与当前服役源 */}
        <div className="data-feed-cell-source">
          <span className="macro-cell-label">主备源 / 服役源</span>
          <div className="data-feed-source-line">
            <span>主：{primaryLabel}</span>
            {secondaryLabel ? <span>备：{secondaryLabel}</span> : null}
          </div>
          <div className="data-feed-active-source" data-fallback={feed.in_fallback || undefined}>
            <span>当前服役：{activeLabel}</span>
            {feed.in_fallback && primaryLabel !== activeLabel ? (
              <span className="data-feed-fallback-path">
                （{primaryLabel} <ArrowRight aria-hidden="true" /> {activeLabel}）
              </span>
            ) : null}
          </div>
        </div>

        {/* 列 3：最新价格与时间 */}
        <div className="data-feed-cell-price">
          <span className="macro-cell-label">最新数据</span>
          <span className="data-feed-price-value">
            {formatMarketValue(feed.latest_value, feed.unit)}
          </span>
          <span className="macro-mono-muted">{latestTimeLabel}</span>
        </div>

        {/* 列 4：滞后与阈值 */}
        <div className="data-feed-cell-lag">
          <span className="macro-cell-label">新鲜度 / 阈值</span>
          <span className="macro-mono-text">
            {lagText || (isStatic ? "内置静态数据" : "—")}
          </span>
          <span className="macro-mono-muted">
            {feed.stale_threshold_label
              ? `阈值：${feed.stale_threshold_label}`
              : feed.last_synced_at
                ? `同步于 ${formatBeijingTime(feed.last_synced_at)}`
                : "—"}
          </span>
        </div>
      </div>

      {showReasonBanner ? (
        <div
          className={
            feed.status === "error" ? "macro-sync-error-box" : "data-feed-warning-box"
          }
        >
          {feed.status === "error" ? (
            <AlertCircle className="macro-sync-error-icon" aria-hidden="true" />
          ) : (
            <AlertTriangle className="data-feed-warning-icon" aria-hidden="true" />
          )}
          <span
            className={
              feed.status === "error" ? "macro-sync-error-text" : "data-feed-warning-text"
            }
          >
            {feed.status_reason}
          </span>
        </div>
      ) : null}

      {showErrorBanner ? (
        <div className="macro-sync-error-box">
          <AlertCircle className="macro-sync-error-icon" aria-hidden="true" />
          <span className="macro-sync-error-text">
            {feed.consecutive_failures > 0
              ? `连续失败 ${feed.consecutive_failures} 次${feed.last_error.trim() ? `：${feed.last_error.trim()}` : ""}`
              : feed.last_error.trim()}
          </span>
        </div>
      ) : null}

      {showAnomalyBanner ? (
        <div className="data-feed-warning-box">
          <ShieldAlert className="data-feed-warning-icon" aria-hidden="true" />
          <span className="data-feed-warning-text">
            异常拦截
            {feed.last_anomaly_at ? `（${formatBeijingTime(feed.last_anomaly_at)}）` : ""}：
            {feed.last_anomaly_detail}
          </span>
        </div>
      ) : null}
    </div>
  );
}

function MarketDataSkeleton() {
  return (
    <div className="data-tab-panel" role="status" aria-label="正在加载行情数据健康状态">
      {[0, 1, 2].map((cardIndex) => (
        <Card key={cardIndex} className="macro-section-card" aria-hidden="true">
          <div className="macro-skeleton-meta">
            <Skeleton className="macro-skeleton-line-md" />
            <Skeleton className="macro-skeleton-badge" />
          </div>
          {[0, 1, 2].map((rowIndex) => (
            <div key={rowIndex} className="macro-skeleton-row">
              <Skeleton className="macro-skeleton-line-lg" />
              <Skeleton className="macro-skeleton-line-sm" />
            </div>
          ))}
        </Card>
      ))}
    </div>
  );
}
