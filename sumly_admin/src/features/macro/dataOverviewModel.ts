import type {
  MarketFeedItem,
  MarketStatusResponse,
} from "../../api/adminData.ts";
import type {
  MacroSyncSeriesState,
  MacroSyncStatusResponse,
  ManualSeriesItem,
} from "../../api/adminMacro.ts";
import {
  ANNUAL_SERIES_ID,
  QUARTERLY_SERIES_ID,
  manualSeriesQueryAlias,
  type ManualSeriesTabId,
} from "./macroForm.ts";
import {
  formatMacroLagHint,
  normalizeSourceKey,
  resolveMacroEffectiveStatus,
  sourceDisplayLabel,
  sourceOrderIndex,
  type SyncBadgeVariant,
  type SyncStatusMeta,
} from "./syncStatusModel.ts";

export type DataAdminTab = "overview" | "market" | "macro" | "manual";

export type AnomalySeverity = "error" | "stale" | "degraded" | "pending";

export type AnomalyCategory = "market" | "macro" | "manual";

export interface DataAnomalyItem {
  key: string;
  category: AnomalyCategory;
  categoryLabel: string;
  severity: AnomalySeverity;
  severityLabel: string;
  severityVariant: SyncBadgeVariant;
  title: string;
  identifier: string;
  sourceLabel: string;
  reason: string;
  isCoreOrIos: boolean;
  targetTab: DataAdminTab;
  targetSeriesId?: ManualSeriesTabId;
  targetSourceKey?: string;
}

export interface GlobalHealthSummary {
  totalCount: number;
  marketTotal: number;
  macroTotal: number;
  healthyCount: number;
  warningCount: number;
  errorCount: number;
  marketAnomalyCount: number;
  marketErrorCount: number;
  macroAnomalyCount: number;
  macroErrorCount: number;
  manualStaleCount: number;
  totalAnomalyCount: number;
}

export type SourceScopeLabel = "行情" | "宏观" | "手工" | "计算" | "静态";

export interface SourceIntegrationGroup {
  key: string;
  label: string;
  scopes: SourceScopeLabel[];
  totalCount: number;
  healthyCount: number;
  warningCount: number;
  errorCount: number;
  sampleItems: string[];
  targetTab: DataAdminTab;
  filterSourceKey?: string;
}

const VALID_TABS = new Set<DataAdminTab>(["overview", "market", "macro", "manual"]);

const SEVERITY_RANK: Readonly<Record<AnomalySeverity, number>> = {
  error: 0,
  stale: 1,
  degraded: 2,
  pending: 3,
};

const CATEGORY_RANK: Readonly<Record<AnomalyCategory, number>> = {
  market: 0,
  manual: 1,
  macro: 2,
};

const MARKET_VALUE_FORMATTER = new Intl.NumberFormat("zh-CN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function parseDataAdminTab(search: string): DataAdminTab {
  const params = new URLSearchParams(search);
  const rawTab = params.get("tab")?.trim().toLowerCase() ?? "";
  if (VALID_TABS.has(rawTab as DataAdminTab)) {
    return rawTab as DataAdminTab;
  }
  // 兼容旧版 /macro?series=... 链接，未指定 tab 但带 series 参数时直接定位到手工维护
  if (!rawTab && params.has("series")) {
    return "manual";
  }
  return "overview";
}

export function toDataAdminSearchParams(
  tab: DataAdminTab,
  seriesId?: ManualSeriesTabId,
): string {
  if (tab === "overview") {
    return "";
  }
  const params = new URLSearchParams();
  params.set("tab", tab);
  if (tab === "manual") {
    params.set("series", manualSeriesQueryAlias(seriesId ?? QUARTERLY_SERIES_ID));
  }
  return `?${params.toString()}`;
}

export function marketStatusMeta(status: string, statusLabel?: string): SyncStatusMeta {
  const custom = statusLabel?.trim();
  switch (status.trim().toLowerCase()) {
    case "ok":
      return { label: custom || "正常", variant: "success" };
    case "closed":
      return { label: custom || "休市正常", variant: "secondary" };
    case "static":
      return { label: custom || "静态基线", variant: "muted" };
    case "degraded":
      return { label: custom || "备源降级", variant: "warning" };
    case "stale":
      return { label: custom || "滞后", variant: "warning" };
    case "error":
      return { label: custom || "故障", variant: "destructive" };
    default:
      return { label: custom || status || "未知", variant: "secondary" };
  }
}

export function formatMarketValue(value: number | null, unit: string): string {
  if (value === null || !Number.isFinite(value)) {
    return "—";
  }
  const normalized = Object.is(value, -0) ? 0 : value;
  const formatted = MARKET_VALUE_FORMATTER.format(normalized);
  const cleanUnit = unit.trim();
  return cleanUnit ? `${formatted} ${cleanUnit}` : formatted;
}

export function formatLagSeconds(lagSeconds: number | null): string | null {
  if (lagSeconds === null || !Number.isFinite(lagSeconds)) {
    return null;
  }
  const sec = Math.max(0, Math.round(lagSeconds));
  if (sec < 60) {
    return `滞后 ${sec} 秒`;
  }
  if (sec < 3600) {
    return `滞后 ${Math.floor(sec / 60)} 分钟`;
  }
  if (sec < 86400) {
    const hours = Math.round((sec / 3600) * 10) / 10;
    return `滞后 ${hours} 小时`;
  }
  return `滞后 ${Math.floor(sec / 86400)} 天`;
}

function collectMarketFeeds(market: MarketStatusResponse | null): MarketFeedItem[] {
  if (!market) {
    return [];
  }
  const feeds: MarketFeedItem[] = [];
  for (const instrument of market.instruments) {
    feeds.push(...instrument.feeds);
  }
  feeds.push(...market.static_feeds);
  return feeds;
}

function toManualSeriesTabId(seriesId: string): ManualSeriesTabId | undefined {
  if (seriesId === ANNUAL_SERIES_ID) {
    return ANNUAL_SERIES_ID;
  }
  if (seriesId === QUARTERLY_SERIES_ID) {
    return QUARTERLY_SERIES_ID;
  }
  return undefined;
}

function severityMeta(severity: AnomalySeverity): { label: string; variant: SyncBadgeVariant } {
  switch (severity) {
    case "error":
      return { label: "故障", variant: "destructive" };
    case "stale":
      return { label: "滞后", variant: "warning" };
    case "degraded":
      return { label: "备源降级", variant: "warning" };
    case "pending":
      return { label: "待同步", variant: "default" };
  }
}

function formatMarketFeedSource(feed: MarketFeedItem): string {
  const primary = feed.primary_source ? sourceDisplayLabel(feed.primary_source) : "";
  const active = feed.active_source ? sourceDisplayLabel(feed.active_source) : "";
  if (feed.in_fallback && primary && active && primary !== active) {
    return `${primary} → ${active}`;
  }
  return active || primary || "未知来源";
}

function buildMarketAnomalyReason(feed: MarketFeedItem): string {
  const parts: string[] = [];
  if (feed.status_reason.trim()) {
    parts.push(feed.status_reason.trim());
  }
  if (feed.last_error.trim() && !parts.includes(feed.last_error.trim())) {
    parts.push(feed.last_error.trim());
  }
  if (parts.length === 0) {
    const lag = formatLagSeconds(feed.lag_seconds);
    if (lag && feed.stale_threshold_label.trim()) {
      parts.push(`${lag}（阈值 ${feed.stale_threshold_label.trim()}）`);
    } else if (lag) {
      parts.push(lag);
    }
  }
  if (feed.last_anomaly_detail.trim()) {
    parts.push(`异常拦截：${feed.last_anomaly_detail.trim()}`);
  }
  return parts.join(" · ") || "行情链路状态异常，请检查采集源";
}

function buildMacroAnomalyReason(
  item: MacroSyncSeriesState,
  manualOverride?: ManualSeriesItem,
): string {
  if (manualOverride?.stale_reason.trim()) {
    return manualOverride.stale_reason.trim();
  }
  const parts: string[] = [];
  if (item.last_error.trim()) {
    parts.push(item.last_error.trim());
  }
  const lagHint = formatMacroLagHint(item);
  if (lagHint && (resolveMacroEffectiveStatus(item) === "stale" || !parts.length)) {
    parts.push(lagHint);
  }
  if (parts.length === 0) {
    const effective = resolveMacroEffectiveStatus(item);
    if (effective === "pending") {
      return "尚未完成首次同步，可点击右上角「立即同步宏观」";
    }
    return "指标同步状态需关注";
  }
  return parts.join(" · ");
}

export function buildGlobalHealthSummary(
  market: MarketStatusResponse | null,
  macro: MacroSyncStatusResponse | null,
  manualSeries: readonly ManualSeriesItem[] | null,
): GlobalHealthSummary {
  const manualStaleMap = new Map<string, ManualSeriesItem>();
  for (const series of manualSeries ?? []) {
    if (series.stale) {
      manualStaleMap.set(series.series_id, series);
    }
  }

  let marketTotal = 0;
  let marketHealthy = 0;
  let marketWarning = 0;
  let marketError = 0;

  if (market) {
    const allFeeds = collectMarketFeeds(market);
    if (allFeeds.length > 0) {
      marketTotal = allFeeds.length;
      for (const feed of allFeeds) {
        const st = feed.status.trim().toLowerCase();
        if (st === "error") {
          marketError += 1;
        } else if (st === "stale" || st === "degraded") {
          marketWarning += 1;
        } else {
          marketHealthy += 1;
        }
      }
    } else {
      marketTotal = market.total_feeds;
      marketHealthy = market.healthy_count;
      marketWarning = market.stale_count + market.degraded_count;
      marketError = market.error_count;
    }
  }

  let macroTotal = 0;
  let macroHealthy = 0;
  let macroWarning = 0;
  let macroError = 0;
  const accountedManualStale = new Set<string>();

  if (macro) {
    if (macro.states.length > 0) {
      macroTotal = macro.states.length;
      for (const item of macro.states) {
        let effective = resolveMacroEffectiveStatus(item);
        if (manualStaleMap.has(item.series_id)) {
          accountedManualStale.add(item.series_id);
          if (effective !== "error") {
            effective = "stale";
          }
        }
        if (effective === "error") {
          macroError += 1;
        } else if (effective === "stale" || effective === "degraded" || effective === "pending") {
          macroWarning += 1;
        } else {
          macroHealthy += 1;
        }
      }
    } else {
      macroTotal = macro.total_series;
      macroError = macro.error_count;
      macroWarning = macro.stale_count + macro.degraded_count + macro.pending_count;
      macroHealthy = Math.max(0, macroTotal - macroError - macroWarning);
    }
  }

  // 若宏观列表尚未返回某些手工陈旧项（例如宏观接口失败但手工接口成功），单独补计避免漏报
  let extraManualStale = 0;
  for (const seriesId of manualStaleMap.keys()) {
    if (!accountedManualStale.has(seriesId)) {
      extraManualStale += 1;
    }
  }

  const marketAnomalyCount = marketWarning + marketError;
  const macroAnomalyCount = macroWarning + macroError;
  const manualStaleCount = manualStaleMap.size;
  const warningCount = marketWarning + macroWarning + extraManualStale;
  const errorCount = marketError + macroError;

  return {
    totalCount: marketTotal + macroTotal,
    marketTotal,
    macroTotal,
    healthyCount: marketHealthy + macroHealthy,
    warningCount,
    errorCount,
    marketAnomalyCount,
    marketErrorCount: marketError,
    macroAnomalyCount,
    macroErrorCount: macroError,
    manualStaleCount,
    totalAnomalyCount: warningCount + errorCount,
  };
}

export function buildDataAnomalies(
  market: MarketStatusResponse | null,
  macro: MacroSyncStatusResponse | null,
  manualSeries: readonly ManualSeriesItem[] | null,
): DataAnomalyItem[] {
  const anomalies: DataAnomalyItem[] = [];
  const manualStaleMap = new Map<string, ManualSeriesItem>();
  for (const series of manualSeries ?? []) {
    if (series.stale) {
      manualStaleMap.set(series.series_id, series);
    }
  }

  // 1. 行情异常（error / stale / degraded）
  for (const feed of collectMarketFeeds(market)) {
    const status = feed.status.trim().toLowerCase();
    if (status !== "error" && status !== "stale" && status !== "degraded") {
      continue;
    }
    const severity = status as AnomalySeverity;
    const meta = severityMeta(severity);
    const title = [feed.instrument_name || feed.instrument_id, feed.kind_label || feed.kind]
      .filter(Boolean)
      .join(" · ");
    anomalies.push({
      key: `market:${feed.id}`,
      category: "market",
      categoryLabel: "行情数据",
      severity,
      severityLabel: meta.label,
      severityVariant: meta.variant,
      title,
      identifier: feed.id,
      sourceLabel: formatMarketFeedSource(feed),
      reason: buildMarketAnomalyReason(feed),
      isCoreOrIos: feed.used_by_ios,
      targetTab: "market",
    });
  }

  // 2. 宏观 + 手工陈旧异常（去重合并）
  const handledManualSeries = new Set<string>();
  for (const item of macro?.states ?? []) {
    const manualOverride = manualStaleMap.get(item.series_id);
    if (manualOverride) {
      handledManualSeries.add(item.series_id);
    }
    let effective = resolveMacroEffectiveStatus(item);
    if (manualOverride && effective !== "error") {
      effective = "stale";
    }
    if (
      effective !== "error" &&
      effective !== "stale" &&
      effective !== "degraded" &&
      effective !== "pending"
    ) {
      continue;
    }

    const severity: AnomalySeverity = effective;
    const meta = severityMeta(severity);
    const manualTabId = manualOverride ? toManualSeriesTabId(item.series_id) : undefined;
    const isManual = Boolean(manualOverride);

    anomalies.push({
      key: `${isManual ? "manual" : "macro"}:${item.series_id}`,
      category: isManual ? "manual" : "macro",
      categoryLabel: isManual ? "手工维护" : "宏观指标",
      severity,
      severityLabel: meta.label,
      severityVariant: meta.variant,
      title: manualOverride?.name_zh || item.name_zh || item.series_id,
      identifier: item.series_id,
      sourceLabel: isManual ? "手工维护" : sourceDisplayLabel(item.source),
      reason: buildMacroAnomalyReason(item, manualOverride),
      isCoreOrIos: item.is_core || isManual,
      targetTab: isManual ? "manual" : "macro",
      targetSeriesId: manualTabId,
      targetSourceKey: isManual ? undefined : normalizeSourceKey(item.source),
    });
  }

  // 3. 若宏观接口未返回某些陈旧手工序列，仍确保呈现在异常总览中
  for (const series of manualStaleMap.values()) {
    if (handledManualSeries.has(series.series_id)) {
      continue;
    }
    const meta = severityMeta("stale");
    anomalies.push({
      key: `manual:${series.series_id}`,
      category: "manual",
      categoryLabel: "手工维护",
      severity: "stale",
      severityLabel: meta.label,
      severityVariant: meta.variant,
      title: series.name_zh || series.series_id,
      identifier: series.series_id,
      sourceLabel: "手工维护",
      reason: series.stale_reason.trim() || `最新观测日 ${series.latest_obs_date || "暂无"} 已陈旧，请及时补录`,
      isCoreOrIos: true,
      targetTab: "manual",
      targetSeriesId: toManualSeriesTabId(series.series_id),
    });
  }

  return anomalies.sort((left, right) => {
    const severityDiff = SEVERITY_RANK[left.severity] - SEVERITY_RANK[right.severity];
    if (severityDiff !== 0) {
      return severityDiff;
    }
    const categoryDiff = CATEGORY_RANK[left.category] - CATEGORY_RANK[right.category];
    if (categoryDiff !== 0) {
      return categoryDiff;
    }
    if (left.isCoreOrIos !== right.isCoreOrIos) {
      return left.isCoreOrIos ? -1 : 1;
    }
    return left.identifier.localeCompare(right.identifier, "en");
  });
}

interface MutableSourceBucket {
  key: string;
  label: string;
  scopes: Set<SourceScopeLabel>;
  totalCount: number;
  healthyCount: number;
  warningCount: number;
  errorCount: number;
  sampleItems: string[];
  hasMarket: boolean;
  hasMacro: boolean;
  hasManual: boolean;
}

function getOrCreateBucket(
  buckets: Map<string, MutableSourceBucket>,
  rawKey: string,
  fallbackLabel?: string,
): MutableSourceBucket {
  const key = normalizeSourceKey(rawKey);
  const existing = buckets.get(key);
  if (existing) {
    return existing;
  }
  const bucket: MutableSourceBucket = {
    key,
    label: fallbackLabel || sourceDisplayLabel(rawKey),
    scopes: new Set<SourceScopeLabel>(),
    totalCount: 0,
    healthyCount: 0,
    warningCount: 0,
    errorCount: 0,
    sampleItems: [],
    hasMarket: false,
    hasMacro: false,
    hasManual: false,
  };
  buckets.set(key, bucket);
  return bucket;
}

function pushSample(bucket: MutableSourceBucket, label: string) {
  const clean = label.trim();
  if (!clean || bucket.sampleItems.length >= 3 || bucket.sampleItems.includes(clean)) {
    return;
  }
  bucket.sampleItems.push(clean);
}

export function buildSourceIntegrationGroups(
  market: MarketStatusResponse | null,
  macro: MacroSyncStatusResponse | null,
  manualSeries: readonly ManualSeriesItem[] | null,
): SourceIntegrationGroup[] {
  const buckets = new Map<string, MutableSourceBucket>();
  const manualStaleIds = new Set(
    (manualSeries ?? []).filter((series) => series.stale).map((series) => series.series_id),
  );

  // 1. 行情链路与静态基线
  for (const feed of collectMarketFeeds(market)) {
    const isStatic = feed.kind === "static" || feed.status === "static";
    const rawSource = isStatic ? "static" : feed.active_source || feed.primary_source || "unknown";
    const bucket = getOrCreateBucket(buckets, rawSource);
    bucket.scopes.add(isStatic ? "静态" : "行情");
    bucket.hasMarket = true;
    bucket.totalCount += 1;

    const st = feed.status.trim().toLowerCase();
    if (st === "error") {
      bucket.errorCount += 1;
    } else if (st === "stale" || st === "degraded") {
      bucket.warningCount += 1;
    } else {
      bucket.healthyCount += 1;
    }

    const sampleTitle = isStatic
      ? feed.instrument_name || feed.kind_label
      : `${feed.instrument_name || feed.instrument_id}${feed.kind_label ? `·${feed.kind_label}` : ""}`;
    pushSample(bucket, sampleTitle);
  }

  // 2. 宏观指标
  for (const item of macro?.states ?? []) {
    const isManualSeries =
      item.series_id === QUARTERLY_SERIES_ID ||
      item.series_id === ANNUAL_SERIES_ID ||
      normalizeSourceKey(item.source) === "manual";
    const key = isManualSeries ? "manual" : normalizeSourceKey(item.source);
    const bucket = getOrCreateBucket(buckets, key, sourceDisplayLabel(isManualSeries ? "manual" : item.source));

    if (key === "manual") {
      bucket.scopes.add("手工");
      bucket.hasManual = true;
    } else if (key === "derived") {
      bucket.scopes.add("计算");
      bucket.hasMacro = true;
    } else {
      bucket.scopes.add("宏观");
      bucket.hasMacro = true;
    }

    bucket.totalCount += 1;
    let effective = resolveMacroEffectiveStatus(item);
    if (manualStaleIds.has(item.series_id) && effective !== "error") {
      effective = "stale";
    }
    if (effective === "error") {
      bucket.errorCount += 1;
    } else if (effective === "stale" || effective === "degraded" || effective === "pending") {
      bucket.warningCount += 1;
    } else {
      bucket.healthyCount += 1;
    }

    pushSample(bucket, item.name_zh || item.series_id);
  }

  return [...buckets.values()]
    .map((bucket): SourceIntegrationGroup => {
      let targetTab: DataAdminTab = "macro";
      let filterSourceKey: string | undefined;
      if (bucket.key === "manual" || (bucket.hasManual && !bucket.hasMacro && !bucket.hasMarket)) {
        targetTab = "manual";
      } else if (bucket.hasMarket && !bucket.hasMacro) {
        targetTab = "market";
      } else {
        targetTab = "macro";
        filterSourceKey = bucket.key;
      }

      return {
        key: bucket.key,
        label: bucket.label,
        scopes: [...bucket.scopes],
        totalCount: bucket.totalCount,
        healthyCount: bucket.healthyCount,
        warningCount: bucket.warningCount,
        errorCount: bucket.errorCount,
        sampleItems: bucket.sampleItems,
        targetTab,
        filterSourceKey,
      };
    })
    .sort((left, right) => {
      const orderDiff = sourceOrderIndex(left.key) - sourceOrderIndex(right.key);
      if (orderDiff !== 0) {
        return orderDiff;
      }
      return left.label.localeCompare(right.label, "zh-CN");
    });
}
