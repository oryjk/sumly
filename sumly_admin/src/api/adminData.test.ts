import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import { AdminApiError } from "../lib/apiClient.ts";
import {
  fetchMarketStatus,
  isMarketFeedItem,
  isMarketInstrumentStatus,
  isMarketStatusResponse,
} from "./adminData.ts";

Object.assign(globalThis, {
  window: { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout },
});

const realFetch = globalThis.fetch;

interface RecordedRequest {
  url: string;
  method: string;
  headers: Headers;
}

function stubFetch(t: TestContext) {
  const requests: RecordedRequest[] = [];
  let body = "";
  let status = 200;
  globalThis.fetch = async (input: string | URL | Request, init?: RequestInit) => {
    requests.push({
      url: String(input),
      method: init?.method ?? "GET",
      headers: new Headers(init?.headers),
    });
    return new Response(body, { status, headers: { "content-type": "application/json" } });
  };
  t.after(() => {
    globalThis.fetch = realFetch;
  });
  return {
    requests,
    respond(data: unknown, nextStatus = 200) {
      status = nextStatus;
      body = JSON.stringify({ code: 0, message: "ok", data });
    },
    respondRaw(nextBody: string, nextStatus = 200) {
      status = nextStatus;
      body = nextBody;
    },
  };
}

const BASE = "/sumly/api/v1";
const TOKEN = "t0ken";

function sampleFeed(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "au9999_realtime",
    instrument_id: "au9999",
    instrument_name: "国内黄金",
    kind: "realtime",
    kind_label: "实时报价",
    used_by_ios: true,
    primary_source: "sina",
    secondary_source: "jijinhao",
    active_source: "sina",
    in_fallback: false,
    status: "ok",
    status_label: "正常",
    status_reason: "",
    trading: true,
    latest_value: 628.5,
    unit: "元/克",
    latest_data_at: "2026-12-19T02:59:50Z",
    latest_data_date: "2026-12-19",
    last_synced_at: "2026-12-19T03:00:00Z",
    lag_seconds: 10,
    stale_threshold_label: "60 秒",
    row_count: 1,
    consecutive_failures: 0,
    last_error: "",
    last_anomaly_at: null,
    last_anomaly_detail: "",
    ...overrides,
  };
}

function validMarketStatusResponse(): Record<string, unknown> {
  return {
    checked_at: "2026-12-19T03:00:00Z",
    total_feeds: 4,
    healthy_count: 3,
    degraded_count: 1,
    stale_count: 0,
    error_count: 0,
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
          sampleFeed(),
          sampleFeed({
            id: "au9999_intraday",
            kind: "intraday",
            kind_label: "分时走势",
            in_fallback: true,
            active_source: "jijinhao",
            status: "degraded",
            status_label: "备源降级",
            status_reason: "主源超时，已切集金号",
            row_count: 240,
            last_anomaly_at: "2026-12-19T02:30:00Z",
            last_anomaly_detail: "拦截 5% 跳变异常点",
          }),
        ],
      },
      {
        id: "gc",
        name: "COMEX 期货",
        symbol: "GC=F",
        unit: "美元/盎司",
        used_by_ios: false,
        trading: false,
        session_label: "休市中",
        feeds: [
          sampleFeed({
            id: "gc_daily",
            instrument_id: "gc",
            instrument_name: "COMEX 期货",
            kind: "daily",
            kind_label: "历史日线",
            used_by_ios: false,
            primary_source: "yahoo",
            secondary_source: "",
            active_source: "yahoo",
            status: "closed",
            status_label: "休市正常",
            trading: false,
            latest_value: null,
            latest_data_at: null,
            lag_seconds: null,
            row_count: 2500,
          }),
        ],
      },
    ],
    static_feeds: [
      sampleFeed({
        id: "gold_historical_annual",
        instrument_id: "",
        instrument_name: "百年历史年线（1900–2015）",
        kind: "static",
        kind_label: "静态基线",
        primary_source: "static",
        secondary_source: "",
        active_source: "static",
        status: "static",
        status_label: "静态基线",
        trading: false,
        latest_value: 1160.06,
        unit: "美元/盎司",
        latest_data_at: null,
        latest_data_date: "2015-12-31",
        last_synced_at: null,
        lag_seconds: null,
        stale_threshold_label: "静态基线",
        row_count: 116,
      }),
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

test("fetchMarketStatus returns valid market status and calls GET /admin/data/market-status", async (t) => {
  const stub = stubFetch(t);
  const expected = validMarketStatusResponse();
  stub.respond(expected);

  const actual = await fetchMarketStatus(BASE, TOKEN);
  assert.deepEqual(actual, expected);
  assert.equal(stub.requests.length, 1);
  assert.equal(stub.requests[0]?.url, `${BASE}/admin/data/market-status`);
  assert.equal(stub.requests[0]?.method, "GET");
  assert.equal(stub.requests[0]?.headers.get("Authorization"), "Bearer t0ken");
});

test("fetchMarketStatus rejects malformed payloads with 502 format error", async (t) => {
  const stub = stubFetch(t);
  const valid = validMarketStatusResponse();
  const validInstrument = (valid.instruments as Record<string, unknown>[])[0];

  const badPayloads: unknown[] = [
    null,
    {},
    { ...valid, checked_at: "" },
    { ...valid, total_feeds: -1 },
    { ...valid, healthy_count: 1.2 },
    { ...valid, instruments: "bad" },
    { ...valid, static_feeds: null },
    { ...valid, instruments: [{ ...validInstrument, id: "" }] },
    { ...valid, instruments: [{ ...validInstrument, trading: "yes" }] },
    { ...valid, instruments: [{ ...validInstrument, feeds: [sampleFeed({ status: "" })] }] },
    { ...valid, instruments: [{ ...validInstrument, feeds: [sampleFeed({ consecutive_failures: -1 })] }] },
    { ...valid, instruments: [{ ...validInstrument, feeds: [sampleFeed({ latest_value: "628" })] }] },
    { ...valid, instruments: [{ ...validInstrument, feeds: [sampleFeed({ in_fallback: 1 })] }] },
    { ...valid, static_feeds: [sampleFeed({ last_anomaly_at: 123 })] },
  ];

  for (const payload of badPayloads) {
    stub.respond(payload);
    await expectFormatError(
      fetchMarketStatus(BASE, TOKEN),
      "行情数据健康状态格式异常，请稍后重试",
    );
  }

  // Non-finite latest_value
  assert.equal(isMarketFeedItem(sampleFeed({ latest_value: Number.NaN })), false);
  assert.equal(isMarketFeedItem(sampleFeed({ lag_seconds: Number.POSITIVE_INFINITY })), false);
  assert.equal(isMarketInstrumentStatus(validInstrument), true);
  assert.equal(isMarketStatusResponse(valid), true);
});
