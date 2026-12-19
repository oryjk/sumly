import assert from "node:assert/strict";
import test from "node:test";

import type { MacroSyncSeriesState } from "../../api/adminMacro.ts";
import {
  attentionCount,
  extractMacroSourceOptions,
  filterAndSortSyncStates,
  formatMacroLagHint,
  frequencyLabel,
  macroFilterCounts,
  normalizeSourceKey,
  resolveMacroEffectiveStatus,
  sourceDisplayLabel,
  syncStatusMeta,
} from "./syncStatusModel.ts";

function makeState(overrides: Partial<MacroSyncSeriesState> & { series_id: string }): MacroSyncSeriesState {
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
    lag_days: overrides.lag_days ?? (status === "error" ? null : 1),
    stale_threshold_days: overrides.stale_threshold_days ?? 5,
    last_synced_at: overrides.last_synced_at ?? "2026-12-19T02:00:00Z",
    last_success_at: overrides.last_success_at ?? (status === "error" ? null : "2026-12-19T02:00:00Z"),
    last_error: overrides.last_error ?? (status === "error" ? "timeout" : ""),
    row_count: overrides.row_count ?? (status === "error" ? 0 : 100),
    latest_obs_date: overrides.latest_obs_date ?? (status === "error" ? null : "2026-12-18"),
  };
}

const SAMPLE_STATES: MacroSyncSeriesState[] = [
  makeState({
    series_id: "DFII10",
    name_zh: "10年期美债实际收益率",
    source: "fred",
    status: "ok",
    freshness: "fresh",
    is_core: true,
    usage_tags: ["短期温度", "长期五支柱"],
    lag_days: 1,
    stale_threshold_days: 5,
  }),
  makeState({
    series_id: "US_DEBT_DAILY",
    name_zh: "美国国债总规模（日频）",
    source: "treasury",
    status: "ok",
    freshness: "stale",
    is_core: true,
    usage_tags: ["首页美债卡"],
    lag_days: 9,
    stale_threshold_days: 5,
  }),
  makeState({
    series_id: "CB_GOLD_NET",
    name_zh: "全球央行净购金（年频）",
    source: "seedcsv",
    status: "skipped",
    freshness: "skipped",
    is_core: true,
    usage_tags: ["长期五支柱"],
    lag_days: 30,
    stale_threshold_days: 400,
  }),
  makeState({
    series_id: "DTWEXBGS",
    name_zh: "广义美元指数",
    source: "fred",
    status: "degraded",
    freshness: "fresh",
    is_core: false,
    usage_tags: ["看板参考"],
  }),
  makeState({
    series_id: "USD_RESERVE_SHARE",
    name_zh: "全球外储美元占比",
    source: "imf",
    status: "error",
    freshness: "error",
    is_core: true,
    usage_tags: ["长期五支柱"],
  }),
  makeState({
    series_id: "GOLD_COT",
    name_zh: "COMEX 黄金投机净多头",
    source: "cftc",
    status: "pending",
    freshness: "pending",
    is_core: false,
    usage_tags: ["短期温度"],
  }),
  makeState({
    series_id: "ALPHA_ERR",
    name_zh: "备用误差项",
    source: "yahoo",
    status: "error",
    freshness: "error",
    is_core: false,
  }),
];

test("filterAndSortSyncStates orders error > stale > degraded > pending > skipped > ok and core first", () => {
  const result = filterAndSortSyncStates(SAMPLE_STATES, { status: "all" });
  assert.deepEqual(
    result.map((item) => `${item.series_id}:${resolveMacroEffectiveStatus(item)}`),
    [
      "USD_RESERVE_SHARE:error",
      "ALPHA_ERR:error",
      "US_DEBT_DAILY:stale",
      "DTWEXBGS:degraded",
      "GOLD_COT:pending",
      "CB_GOLD_NET:skipped",
      "DFII10:ok",
    ],
  );
});

test("status filters isolate attention, stale, error and ok buckets accurately", () => {
  assert.deepEqual(
    filterAndSortSyncStates(SAMPLE_STATES, { status: "attention" }).map((i) => i.series_id),
    ["USD_RESERVE_SHARE", "ALPHA_ERR", "US_DEBT_DAILY", "DTWEXBGS", "GOLD_COT"],
  );
  assert.deepEqual(
    filterAndSortSyncStates(SAMPLE_STATES, { status: "stale" }).map((i) => i.series_id),
    ["US_DEBT_DAILY"],
  );
  assert.deepEqual(
    filterAndSortSyncStates(SAMPLE_STATES, { status: "error" }).map((i) => i.series_id),
    ["USD_RESERVE_SHARE", "ALPHA_ERR"],
  );
  assert.deepEqual(
    filterAndSortSyncStates(SAMPLE_STATES, { status: "ok" }).map((i) => i.series_id),
    ["CB_GOLD_NET", "DFII10"],
  );
});

test("source, core and keyword filters support Chinese names, usage tags and normalized sources", () => {
  assert.deepEqual(
    filterAndSortSyncStates(SAMPLE_STATES, { status: "all", source: "fred" }).map((i) => i.series_id),
    ["DTWEXBGS", "DFII10"],
  );
  assert.deepEqual(
    filterAndSortSyncStates(SAMPLE_STATES, { status: "all", source: "manual" }).map((i) => i.series_id),
    ["CB_GOLD_NET"],
  );
  assert.deepEqual(
    filterAndSortSyncStates(SAMPLE_STATES, { status: "all", core: "core" }).map((i) => i.series_id),
    ["USD_RESERVE_SHARE", "US_DEBT_DAILY", "CB_GOLD_NET", "DFII10"],
  );
  assert.deepEqual(
    filterAndSortSyncStates(SAMPLE_STATES, { status: "all", core: "reference" }).map((i) => i.series_id),
    ["ALPHA_ERR", "DTWEXBGS", "GOLD_COT"],
  );

  // Match by Chinese name
  assert.deepEqual(
    filterAndSortSyncStates(SAMPLE_STATES, { status: "all", keyword: "美债实际" }).map((i) => i.series_id),
    ["DFII10"],
  );
  // Match by usage tag
  assert.deepEqual(
    filterAndSortSyncStates(SAMPLE_STATES, { status: "all", keyword: "首页美债卡" }).map((i) => i.series_id),
    ["US_DEBT_DAILY"],
  );
  // Match by Chinese source display name
  assert.deepEqual(
    filterAndSortSyncStates(SAMPLE_STATES, { status: "all", keyword: "财政部" }).map((i) => i.series_id),
    ["US_DEBT_DAILY"],
  );
  // Match by series_id case-insensitively
  assert.deepEqual(
    filterAndSortSyncStates(SAMPLE_STATES, { status: "all", keyword: "  cot " }).map((i) => i.series_id),
    ["GOLD_COT"],
  );
});

test("macroFilterCounts, extractMacroSourceOptions, lag hint and metadata helpers work as expected", () => {
  assert.deepEqual(macroFilterCounts(SAMPLE_STATES), {
    all: 7,
    attention: 5,
    stale: 1,
    error: 2,
    ok: 2,
  });

  const sources = extractMacroSourceOptions(SAMPLE_STATES);
  assert.deepEqual(
    sources.map((s) => `${s.key}:${s.label}:${s.count}`),
    [
      "treasury:财政部:1",
      "fred:FRED:2",
      "yahoo:Yahoo:1",
      "cftc:CFTC:1",
      "imf:IMF:1",
      "manual:手工维护:1",
    ],
  );

  assert.equal(formatMacroLagHint({ lag_days: 2, stale_threshold_days: 5 }), "滞后 2 天 / 阈值 5 天");
  assert.equal(formatMacroLagHint({ lag_days: 3, stale_threshold_days: 0 }), "滞后 3 天");
  assert.equal(formatMacroLagHint({ lag_days: null, stale_threshold_days: 7 }), "阈值 7 天");
  assert.equal(formatMacroLagHint({ lag_days: null, stale_threshold_days: 0 }), null);

  assert.equal(normalizeSourceKey("seedcsv"), "manual");
  assert.equal(sourceDisplayLabel("treasury"), "财政部");
  assert.equal(frequencyLabel("quarterly"), "季频");

  assert.deepEqual(syncStatusMeta("fresh"), { label: "正常", variant: "success" });
  assert.deepEqual(syncStatusMeta("stale"), { label: "滞后", variant: "warning" });
  assert.deepEqual(syncStatusMeta("error"), { label: "故障", variant: "destructive" });

  assert.equal(
    attentionCount({
      total_series: 7,
      ok_count: 2,
      degraded_count: 1,
      error_count: 2,
      skipped_count: 1,
      pending_count: 1,
      fresh_count: 1,
      stale_count: 1,
      syncing: false,
      last_synced_at: null,
      last_triggered_at: null,
      states: SAMPLE_STATES,
    }),
    5,
  );
});
