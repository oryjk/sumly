import assert from "node:assert/strict";
import test from "node:test";

import type { MarketFeedItem, MarketStatusResponse } from "../../api/adminData.ts";
import type {
  MacroSyncSeriesState,
  MacroSyncStatusResponse,
  ManualSeriesItem,
} from "../../api/adminMacro.ts";
import { ANNUAL_SERIES_ID, QUARTERLY_SERIES_ID } from "./macroForm.ts";
import {
  buildDataAnomalies,
  buildGlobalHealthSummary,
  buildSourceIntegrationGroups,
  formatLagSeconds,
  formatMarketValue,
  marketStatusMeta,
  parseDataAdminTab,
  toDataAdminSearchParams,
} from "./dataOverviewModel.ts";

function makeFeed(overrides: Partial<MarketFeedItem> & { id: string }): MarketFeedItem {
  return {
    id: overrides.id,
    instrument_id: overrides.instrument_id ?? "au9999",
    instrument_name: overrides.instrument_name ?? "国内黄金",
    kind: overrides.kind ?? "realtime",
    kind_label: overrides.kind_label ?? "实时报价",
    used_by_ios: overrides.used_by_ios ?? true,
    primary_source: overrides.primary_source ?? "sina",
    secondary_source: overrides.secondary_source ?? "jijinhao",
    active_source: overrides.active_source ?? "sina",
    in_fallback: overrides.in_fallback ?? false,
    status: overrides.status ?? "ok",
    status_label: overrides.status_label ?? "正常",
    status_reason: overrides.status_reason ?? "",
    trading: overrides.trading ?? true,
    latest_value: overrides.latest_value ?? 628.5,
    unit: overrides.unit ?? "元/克",
    latest_data_at: overrides.latest_data_at ?? "2026-12-19T03:00:00Z",
    latest_data_date: overrides.latest_data_date ?? "2026-12-19",
    last_synced_at: overrides.last_synced_at ?? "2026-12-19T03:00:00Z",
    lag_seconds: overrides.lag_seconds ?? 10,
    stale_threshold_label: overrides.stale_threshold_label ?? "60 秒",
    row_count: overrides.row_count ?? 1,
    consecutive_failures: overrides.consecutive_failures ?? 0,
    last_error: overrides.last_error ?? "",
    last_anomaly_at: overrides.last_anomaly_at ?? null,
    last_anomaly_detail: overrides.last_anomaly_detail ?? "",
  };
}

function makeMacroState(
  overrides: Partial<MacroSyncSeriesState> & { series_id: string },
): MacroSyncSeriesState {
  const status = overrides.status ?? "ok";
  return {
    series_id: overrides.series_id,
    name_zh: overrides.name_zh ?? overrides.series_id,
    section: overrides.section ?? "opportunity_cost",
    section_name_zh: overrides.section_name_zh ?? "利率与机会成本",
    frequency: overrides.frequency ?? "daily",
    unit: overrides.unit ?? "percent",
    usage_tags: overrides.usage_tags ?? [],
    is_core: overrides.is_core ?? false,
    source: overrides.source ?? "fred",
    status,
    freshness: overrides.freshness ?? (status === "ok" ? "fresh" : status),
    lag_days: overrides.lag_days ?? 1,
    stale_threshold_days: overrides.stale_threshold_days ?? 5,
    last_synced_at: overrides.last_synced_at ?? "2026-12-19T02:00:00Z",
    last_success_at: overrides.last_success_at ?? "2026-12-19T02:00:00Z",
    last_error: overrides.last_error ?? "",
    row_count: overrides.row_count ?? 100,
    latest_obs_date: overrides.latest_obs_date ?? "2026-12-18",
  };
}

function sampleMarket(): MarketStatusResponse {
  return {
    checked_at: "2026-12-19T03:00:00Z",
    total_feeds: 5,
    healthy_count: 2,
    degraded_count: 1,
    stale_count: 1,
    error_count: 1,
    instruments: [
      {
        id: "au9999",
        name: "国内黄金",
        symbol: "AU9999",
        unit: "元/克",
        used_by_ios: true,
        trading: true,
        session_label: "日盘交易中",
        feeds: [
          makeFeed({ id: "au9999_rt", status: "ok", active_source: "sina" }),
          makeFeed({
            id: "au9999_intraday",
            kind: "intraday",
            kind_label: "分时走势",
            primary_source: "sina",
            secondary_source: "jijinhao",
            active_source: "jijinhao",
            in_fallback: true,
            status: "degraded",
            status_label: "备源降级",
            status_reason: "新浪分时超时，切换集金号",
          }),
        ],
      },
      {
        id: "xauusd",
        name: "伦敦现货",
        symbol: "XAUUSD",
        unit: "美元/盎司",
        used_by_ios: true,
        trading: true,
        session_label: "交易中",
        feeds: [
          makeFeed({
            id: "xauusd_rt",
            instrument_id: "xauusd",
            instrument_name: "伦敦现货",
            primary_source: "sina",
            active_source: "sina",
            status: "stale",
            status_label: "滞后",
            lag_seconds: 120,
            stale_threshold_label: "60 秒",
          }),
          makeFeed({
            id: "xauusd_daily",
            instrument_id: "xauusd",
            instrument_name: "伦敦现货",
            kind: "daily",
            kind_label: "历史日线",
            primary_source: "yahoo",
            active_source: "yahoo",
            status: "error",
            status_label: "故障",
            last_error: "yahoo 503",
          }),
        ],
      },
    ],
    static_feeds: [
      makeFeed({
        id: "gold_hist_annual",
        instrument_id: "",
        instrument_name: "百年历史年线（1900–2015）",
        kind: "static",
        kind_label: "静态基线",
        primary_source: "static",
        active_source: "static",
        status: "static",
        status_label: "静态基线",
        row_count: 116,
      }),
    ],
  };
}

function sampleMacro(): MacroSyncStatusResponse {
  return {
    total_series: 5,
    ok_count: 2,
    degraded_count: 0,
    error_count: 1,
    skipped_count: 1,
    pending_count: 1,
    fresh_count: 1,
    stale_count: 1,
    syncing: false,
    last_synced_at: "2026-12-19T02:00:00Z",
    last_triggered_at: null,
    states: [
      makeMacroState({
        series_id: "DFII10",
        name_zh: "10年期美债实际收益率",
        source: "fred",
        status: "ok",
        freshness: "fresh",
        is_core: true,
      }),
      makeMacroState({
        series_id: "US_DEBT_DAILY",
        name_zh: "美国国债总规模（日频）",
        source: "treasury",
        status: "ok",
        freshness: "stale",
        lag_days: 9,
        stale_threshold_days: 5,
        is_core: true,
      }),
      makeMacroState({
        series_id: "USD_RESERVE_SHARE",
        name_zh: "全球外储美元占比",
        source: "imf",
        status: "error",
        freshness: "error",
        last_error: "IMF timeout",
        is_core: true,
      }),
      makeMacroState({
        series_id: "GOLD_COT",
        name_zh: "COMEX 黄金投机净多头",
        source: "cftc",
        status: "pending",
        freshness: "pending",
        is_core: false,
      }),
      makeMacroState({
        series_id: QUARTERLY_SERIES_ID,
        name_zh: "全球央行净购金（季频）",
        source: "seedcsv",
        status: "skipped",
        freshness: "skipped",
        is_core: true,
      }),
    ],
  };
}

function sampleManualSeries(staleQuarterly = true): ManualSeriesItem[] {
  return [
    {
      series_id: QUARTERLY_SERIES_ID,
      name_zh: "全球央行净购金（季频）",
      unit: "吨",
      frequency: "quarterly",
      latest_obs_date: "2025-12-31",
      stale: staleQuarterly,
      stale_reason: staleQuarterly ? "距最新季度数据已超过 120 天，请补录 WGC 报告" : "",
      observations: [],
    },
  ];
}

test("parseDataAdminTab and toDataAdminSearchParams manage URL query round-trips", () => {
  assert.equal(parseDataAdminTab(""), "overview");
  assert.equal(parseDataAdminTab("?tab=overview"), "overview");
  assert.equal(parseDataAdminTab("?tab=market"), "market");
  assert.equal(parseDataAdminTab("?tab=macro"), "macro");
  assert.equal(parseDataAdminTab("?tab=manual&series=annual"), "manual");
  assert.equal(parseDataAdminTab("?tab=invalid"), "overview");
  // Legacy /macro?series=... link opens manual tab
  assert.equal(parseDataAdminTab("?series=CB_GOLD_NET"), "manual");

  assert.equal(toDataAdminSearchParams("overview"), "");
  assert.equal(toDataAdminSearchParams("market"), "?tab=market");
  assert.equal(toDataAdminSearchParams("macro"), "?tab=macro");
  assert.equal(toDataAdminSearchParams("manual", QUARTERLY_SERIES_ID), "?tab=manual&series=quarterly");
  assert.equal(toDataAdminSearchParams("manual", ANNUAL_SERIES_ID), "?tab=manual&series=annual");
});

test("buildGlobalHealthSummary aggregates market, macro and manual staleness without double counting", () => {
  const summary = buildGlobalHealthSummary(sampleMarket(), sampleMacro(), sampleManualSeries(true));

  assert.equal(summary.marketTotal, 5);
  assert.equal(summary.macroTotal, 5);
  assert.equal(summary.totalCount, 10);
  // Market healthy: au9999_rt + gold_hist_annual (2); Macro healthy: DFII10 (1)
  assert.equal(summary.healthyCount, 3);
  // Market warning: au9999_intraday (degraded) + xauusd_rt (stale) = 2
  // Macro warning: US_DEBT_DAILY (stale) + GOLD_COT (pending) + CB_GOLD_NET_QUARTERLY (manual stale) = 3
  assert.equal(summary.warningCount, 5);
  // Market error: xauusd_daily (1); Macro error: USD_RESERVE_SHARE (1)
  assert.equal(summary.errorCount, 2);
  assert.equal(summary.healthyCount + summary.warningCount + summary.errorCount, summary.totalCount);
  assert.equal(summary.totalAnomalyCount, 7);
  assert.equal(summary.marketAnomalyCount, 3);
  assert.equal(summary.macroAnomalyCount, 4);
  assert.equal(summary.manualStaleCount, 1);
});

test("buildDataAnomalies merges market, macro and manual alerts sorted by error > stale > degraded > pending", () => {
  const anomalies = buildDataAnomalies(sampleMarket(), sampleMacro(), sampleManualSeries(true));

  assert.deepEqual(
    anomalies.map((item) => `${item.severity}:${item.category}:${item.identifier}`),
    [
      "error:market:xauusd_daily",
      "error:macro:USD_RESERVE_SHARE",
      "stale:market:xauusd_rt",
      "stale:manual:CB_GOLD_NET_QUARTERLY",
      "stale:macro:US_DEBT_DAILY",
      "degraded:market:au9999_intraday",
      "pending:macro:GOLD_COT",
    ],
  );

  // Manual stale item routes straight to manual tab with quarterly seriesId
  const manualAlert = anomalies.find((item) => item.identifier === QUARTERLY_SERIES_ID);
  assert.equal(manualAlert?.targetTab, "manual");
  assert.equal(manualAlert?.targetSeriesId, QUARTERLY_SERIES_ID);
  assert.match(manualAlert?.reason ?? "", /WGC/);

  // Fallback market feed shows primary -> active source
  const degradedFeed = anomalies.find((item) => item.identifier === "au9999_intraday");
  assert.equal(degradedFeed?.sourceLabel, "新浪财经 → 集金号");
});

test("buildDataAnomalies returns empty list when all sources are healthy", () => {
  const healthyMarket: MarketStatusResponse = {
    checked_at: "2026-12-19T03:00:00Z",
    total_feeds: 1,
    healthy_count: 1,
    degraded_count: 0,
    stale_count: 0,
    error_count: 0,
    instruments: [
      {
        id: "au9999",
        name: "国内黄金",
        symbol: "AU9999",
        unit: "元/克",
        used_by_ios: true,
        trading: false,
        session_label: "休市中",
        feeds: [makeFeed({ id: "au9999_rt", status: "closed", status_label: "休市正常" })],
      },
    ],
    static_feeds: [],
  };
  const healthyMacro: MacroSyncStatusResponse = {
    total_series: 1,
    ok_count: 1,
    degraded_count: 0,
    error_count: 0,
    skipped_count: 0,
    pending_count: 0,
    fresh_count: 1,
    stale_count: 0,
    syncing: false,
    last_synced_at: "2026-12-19T02:00:00Z",
    last_triggered_at: null,
    states: [makeMacroState({ series_id: "DFII10", status: "ok", freshness: "fresh" })],
  };

  assert.deepEqual(buildDataAnomalies(healthyMarket, healthyMacro, sampleManualSeries(false)), []);
});

test("buildSourceIntegrationGroups summarizes all integrated sources in canonical order", () => {
  const groups = buildSourceIntegrationGroups(sampleMarket(), sampleMacro(), sampleManualSeries(true));

  assert.deepEqual(
    groups.map((g) => `${g.key}:${g.label}:${g.totalCount}:${g.healthyCount}/${g.warningCount}/${g.errorCount}`),
    [
      "sina:新浪财经:2:1/1/0",
      "jijinhao:集金号:1:0/1/0",
      "treasury:财政部:1:0/1/0",
      "fred:FRED:1:1/0/0",
      "yahoo:Yahoo:1:0/0/1",
      "cftc:CFTC:1:0/1/0",
      "imf:IMF:1:0/0/1",
      "manual:手工维护:1:0/1/0",
      "static:静态基线:1:1/0/0",
    ],
  );

  const sina = groups.find((g) => g.key === "sina");
  assert.equal(sina?.targetTab, "market");
  const fred = groups.find((g) => g.key === "fred");
  assert.equal(fred?.targetTab, "macro");
  assert.equal(fred?.filterSourceKey, "fred");
  const manual = groups.find((g) => g.key === "manual");
  assert.equal(manual?.targetTab, "manual");
});

test("market formatting helpers handle values, lag durations and status badges", () => {
  assert.equal(formatMarketValue(628.5, "元/克"), "628.50 元/克");
  assert.equal(formatMarketValue(null, "元/克"), "—");
  assert.equal(formatLagSeconds(15), "滞后 15 秒");
  assert.equal(formatLagSeconds(180), "滞后 3 分钟");
  assert.equal(formatLagSeconds(7200), "滞后 2 小时");
  assert.equal(formatLagSeconds(172800), "滞后 2 天");
  assert.equal(formatLagSeconds(null), null);

  assert.deepEqual(marketStatusMeta("ok"), { label: "正常", variant: "success" });
  assert.deepEqual(marketStatusMeta("closed"), { label: "休市正常", variant: "secondary" });
  assert.deepEqual(marketStatusMeta("degraded"), { label: "备源降级", variant: "warning" });
  assert.deepEqual(marketStatusMeta("stale"), { label: "滞后", variant: "warning" });
  assert.deepEqual(marketStatusMeta("error"), { label: "故障", variant: "destructive" });
  assert.deepEqual(marketStatusMeta("static"), { label: "静态基线", variant: "muted" });
});
