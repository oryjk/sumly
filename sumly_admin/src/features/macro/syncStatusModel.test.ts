import assert from "node:assert/strict";
import test from "node:test";

import type { MacroSyncSeriesState } from "../../api/adminMacro.ts";
import {
  attentionCount,
  filterAndSortSyncStates,
  syncStatusMeta,
} from "./syncStatusModel.ts";

function state(series_id: string, source: string, status: string): MacroSyncSeriesState {
  return {
    series_id,
    source,
    status,
    last_synced_at: "2026-12-19T02:00:00Z",
    last_success_at: status === "error" ? null : "2026-12-19T02:00:00Z",
    last_error: status === "error" ? "timeout" : "",
    row_count: status === "error" ? 0 : 100,
    latest_obs_date: status === "error" ? null : "2026-12-18",
  };
}

const SAMPLE_STATES: MacroSyncSeriesState[] = [
  state("FRED_DFII10", "fred", "ok"),
  state("MANUAL_CB_GOLD", "manual", "skipped"),
  state("STOOQ_DXY", "stooq", "degraded"),
  state("IMF_GOLD_RESERVES", "imf", "error"),
  state("CFTC_GOLD_NET", "cftc", "pending"),
  state("FRED_CPI", "fred", "ok"),
  state("ALPHA_ERR", "imf", "error"),
];

test("filterAndSortSyncStates sorts anomalies first and tie-breaks by series_id", () => {
  const result = filterAndSortSyncStates(SAMPLE_STATES, "all", "");
  assert.deepEqual(
    result.map((item) => `${item.series_id}:${item.status}`),
    [
      "ALPHA_ERR:error",
      "IMF_GOLD_RESERVES:error",
      "STOOQ_DXY:degraded",
      "CFTC_GOLD_NET:pending",
      "MANUAL_CB_GOLD:skipped",
      "FRED_CPI:ok",
      "FRED_DFII10:ok",
    ],
  );
});

test("attention filter keeps only error, degraded and pending", () => {
  const result = filterAndSortSyncStates(SAMPLE_STATES, "attention", "");
  assert.deepEqual(
    result.map((item) => item.series_id),
    ["ALPHA_ERR", "IMF_GOLD_RESERVES", "STOOQ_DXY", "CFTC_GOLD_NET"],
  );
});

test("ok filter keeps only ok states", () => {
  const result = filterAndSortSyncStates(SAMPLE_STATES, "ok", "");
  assert.deepEqual(
    result.map((item) => item.series_id),
    ["FRED_CPI", "FRED_DFII10"],
  );
});

test("keyword matches series_id or source case-insensitively with trimming", () => {
  assert.deepEqual(
    filterAndSortSyncStates(SAMPLE_STATES, "all", "  fred ").map((item) => item.series_id),
    ["FRED_CPI", "FRED_DFII10"],
  );
  assert.deepEqual(
    filterAndSortSyncStates(SAMPLE_STATES, "all", "dxy").map((item) => item.series_id),
    ["STOOQ_DXY"],
  );
  assert.deepEqual(
    filterAndSortSyncStates(SAMPLE_STATES, "attention", "imf").map((item) => item.series_id),
    ["ALPHA_ERR", "IMF_GOLD_RESERVES"],
  );
  assert.deepEqual(filterAndSortSyncStates(SAMPLE_STATES, "ok", "imf"), []);
});

test("syncStatusMeta and attentionCount return expected display metadata", () => {
  assert.deepEqual(syncStatusMeta("ok"), { label: "正常", variant: "success" });
  assert.deepEqual(syncStatusMeta("degraded"), { label: "降级", variant: "warning" });
  assert.deepEqual(syncStatusMeta("error"), { label: "错误", variant: "destructive" });
  assert.deepEqual(syncStatusMeta("pending"), { label: "待同步", variant: "default" });
  assert.deepEqual(syncStatusMeta("skipped"), { label: "已跳过", variant: "muted" });
  assert.deepEqual(syncStatusMeta("custom"), { label: "custom", variant: "secondary" });

  assert.equal(
    attentionCount({
      total_series: 7,
      ok_count: 2,
      degraded_count: 1,
      error_count: 2,
      skipped_count: 1,
      pending_count: 1,
      last_synced_at: null,
      states: SAMPLE_STATES,
    }),
    4,
  );
});
