import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import { AdminApiError } from "../lib/apiClient.ts";
import {
  deleteManualObservation,
  fetchMacroSyncStatus,
  fetchManualSeries,
  upsertManualObservation,
} from "./adminMacro.ts";

Object.assign(globalThis, {
  window: { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout },
});

const realFetch = globalThis.fetch;

interface RecordedRequest {
  url: string;
  method: string;
  headers: Headers;
  body: string | null;
}

interface StubbedFetch {
  requests: RecordedRequest[];
  respond(data: unknown): void;
  respondRaw(body: string): void;
}

function stubFetch(t: TestContext): StubbedFetch {
  const requests: RecordedRequest[] = [];
  let body = "";
  globalThis.fetch = async (input: string | URL | Request, init?: RequestInit) => {
    requests.push({
      url: String(input),
      method: init?.method ?? "GET",
      headers: new Headers(init?.headers),
      body: typeof init?.body === "string" ? init.body : null,
    });
    return new Response(body, { status: 200, headers: { "content-type": "application/json" } });
  };
  t.after(() => {
    globalThis.fetch = realFetch;
  });
  return {
    requests,
    respond(data) {
      body = JSON.stringify({ code: 0, message: "ok", data });
    },
    respondRaw(nextBody) {
      body = nextBody;
    },
  };
}

const BASE = "/sumly/api/v1";
const TOKEN = "t0ken";

function validManualSeriesResponse(): Record<string, unknown> {
  return {
    series: [
      {
        series_id: "CB_GOLD_NET_QUARTERLY",
        name_zh: "全球央行净购金（季频）",
        unit: "吨",
        frequency: "quarterly",
        latest_obs_date: "2026-03-31",
        stale: false,
        stale_reason: "",
        observations: [
          {
            obs_date: "2026-03-31",
            period_end: "2026-03-31",
            release_date: "2026-04-30",
            value: 245.5,
          },
        ],
      },
    ],
  };
}

function validSyncStatusResponse(): Record<string, unknown> {
  return {
    total_series: 4,
    ok_count: 2,
    degraded_count: 1,
    error_count: 1,
    skipped_count: 0,
    pending_count: 0,
    last_synced_at: "2026-12-19T02:00:00Z",
    states: [
      {
        series_id: "FRED_DFII10",
        source: "fred",
        status: "ok",
        last_synced_at: "2026-12-19T02:00:00Z",
        last_success_at: "2026-12-19T02:00:00Z",
        last_error: "",
        row_count: 320,
        latest_obs_date: "2026-12-18",
      },
      {
        series_id: "IMF_GOLD_RESERVES",
        source: "imf",
        status: "error",
        last_synced_at: "2026-12-19T02:00:00Z",
        last_success_at: null,
        last_error: "upstream 503",
        row_count: 0,
        latest_obs_date: null,
      },
    ],
  };
}

async function expectFormatError(promise: Promise<unknown>, expectedMessage: string): Promise<void> {
  const error = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  assert.ok(error instanceof AdminApiError, `expected AdminApiError, got ${String(error)}`);
  assert.equal(error.status, 502);
  assert.equal(error.message, expectedMessage);
}

test("fetchManualSeries returns valid data and calls the expected endpoint", async (t) => {
  const stub = stubFetch(t);
  const expected = validManualSeriesResponse();
  stub.respond(expected);

  const actual = await fetchManualSeries(BASE, TOKEN);
  assert.deepEqual(actual, expected);
  assert.equal(stub.requests.length, 1);
  assert.equal(stub.requests[0]?.url, `${BASE}/admin/macro/manual-series`);
  assert.equal(stub.requests[0]?.method, "GET");
  assert.equal(stub.requests[0]?.headers.get("Authorization"), "Bearer t0ken");
});

test("fetchManualSeries rejects malformed payloads with a 502 format error", async (t) => {
  const stub = stubFetch(t);
  const baseSeries = (validManualSeriesResponse().series as Record<string, unknown>[])[0];
  const badPayloads: unknown[] = [
    null,
    {},
    { series: "not-array" },
    { series: [{ ...baseSeries, series_id: "" }] },
    { series: [{ ...baseSeries, stale: "yes" }] },
    { series: [{ ...baseSeries, observations: null }] },
    { series: [{ ...baseSeries, observations: [{ obs_date: "2026-03-31", period_end: "2026-03-31", release_date: "", value: "245" }] }] },
  ];

  for (const payload of badPayloads) {
    stub.respond(payload);
    await expectFormatError(fetchManualSeries(BASE, TOKEN), "手工宏观序列数据格式异常，请稍后重试");
  }

  stub.respondRaw(
    '{"code":0,"message":"ok","data":{"series":[{"series_id":"CB_GOLD_NET","name_zh":"年频","unit":"吨","frequency":"annual","latest_obs_date":"","stale":false,"stale_reason":"","observations":[{"obs_date":"2025-12-31","period_end":"2025-12-31","release_date":"","value":1e999}]}]}}',
  );
  await expectFormatError(fetchManualSeries(BASE, TOKEN), "手工宏观序列数据格式异常，请稍后重试");
});

test("upsertManualObservation sends PUT with JSON body and validates response", async (t) => {
  const stub = stubFetch(t);
  const response = {
    series_id: "CB_GOLD_NET_QUARTERLY",
    obs_date: "2026-03-31",
    period_end: "2026-03-31",
    release_date: "2026-04-30",
    value: 256.8,
    recomputed: true,
  };
  stub.respond(response);

  const actual = await upsertManualObservation(BASE, TOKEN, "CB_GOLD_NET_QUARTERLY", {
    obs_date: "2026-03-31",
    release_date: "2026-04-30",
    value: 256.8,
    note: "WGC 2026 Q1 报告",
  });
  assert.deepEqual(actual, response);
  assert.equal(
    stub.requests[0]?.url,
    `${BASE}/admin/macro/manual-series/CB_GOLD_NET_QUARTERLY/observations`,
  );
  assert.equal(stub.requests[0]?.method, "PUT");
  assert.equal(stub.requests[0]?.headers.get("Content-Type"), "application/json");
  assert.deepEqual(JSON.parse(stub.requests[0]?.body ?? "{}"), {
    obs_date: "2026-03-31",
    release_date: "2026-04-30",
    value: 256.8,
    note: "WGC 2026 Q1 报告",
  });

  // Omit release_date when undefined
  stub.respond({ ...response, release_date: "" });
  await upsertManualObservation(BASE, TOKEN, "CB_GOLD_NET", {
    obs_date: "2025-12-31",
    value: 1037,
    note: "年度汇总",
  });
  assert.deepEqual(JSON.parse(stub.requests[1]?.body ?? "{}"), {
    obs_date: "2025-12-31",
    value: 1037,
    note: "年度汇总",
  });

  // Malformed response
  stub.respond({ ...response, recomputed: "yes" });
  await expectFormatError(
    upsertManualObservation(BASE, TOKEN, "CB_GOLD_NET_QUARTERLY", {
      obs_date: "2026-03-31",
      value: 256.8,
      note: "测试",
    }),
    "保存结果数据格式异常，请稍后重试",
  );
});

test("deleteManualObservation sends DELETE with note body and validates response", async (t) => {
  const stub = stubFetch(t);
  const response = {
    series_id: "CB_GOLD_NET_QUARTERLY",
    obs_date: "2026-03-31",
    deleted: true,
    recomputed: true,
  };
  stub.respond(response);

  const actual = await deleteManualObservation(BASE, TOKEN, "CB_GOLD_NET_QUARTERLY", "2026-03-31", {
    note: "误录入删除",
  });
  assert.deepEqual(actual, response);
  assert.equal(
    stub.requests[0]?.url,
    `${BASE}/admin/macro/manual-series/CB_GOLD_NET_QUARTERLY/observations/2026-03-31`,
  );
  assert.equal(stub.requests[0]?.method, "DELETE");
  assert.equal(stub.requests[0]?.headers.get("Content-Type"), "application/json");
  assert.deepEqual(JSON.parse(stub.requests[0]?.body ?? "{}"), { note: "误录入删除" });

  stub.respond({ ...response, deleted: 1 });
  await expectFormatError(
    deleteManualObservation(BASE, TOKEN, "CB_GOLD_NET_QUARTERLY", "2026-03-31", { note: "删除" }),
    "删除结果数据格式异常，请稍后重试",
  );
});

test("fetchMacroSyncStatus returns valid data and rejects malformed payloads", async (t) => {
  const stub = stubFetch(t);
  const expected = validSyncStatusResponse();
  stub.respond(expected);

  const actual = await fetchMacroSyncStatus(BASE, TOKEN);
  assert.deepEqual(actual, expected);
  assert.equal(stub.requests[0]?.url, `${BASE}/admin/macro/sync-status`);
  assert.equal(stub.requests[0]?.method, "GET");

  const validState = (expected.states as Record<string, unknown>[])[0];
  const badPayloads: unknown[] = [
    null,
    {},
    { ...expected, total_series: -1 },
    { ...expected, ok_count: 1.5 },
    { ...expected, last_synced_at: 123 },
    { ...expected, states: null },
    { ...expected, states: [{ ...validState, row_count: -2 }] },
    { ...expected, states: [{ ...validState, status: "" }] },
    { ...expected, states: [{ ...validState, latest_obs_date: 2026 }] },
  ];

  for (const payload of badPayloads) {
    stub.respond(payload);
    await expectFormatError(fetchMacroSyncStatus(BASE, TOKEN), "宏观抓取状态数据格式异常，请稍后重试");
  }
});
