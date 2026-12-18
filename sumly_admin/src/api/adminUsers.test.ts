import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import { AdminApiError } from "../lib/apiClient.ts";
import { fetchAdminUsers, type AdminUserListQuery, type AdminUserListResponse } from "./adminUsers.ts";

// adminRequest 用 window.setTimeout 做超时；Node 里没有 window，指到全局的定时器上。
Object.assign(globalThis, {
  window: { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout },
});

const realFetch = globalThis.fetch;

interface StubbedFetch {
  /** 记下的请求地址。 */
  urls: string[];
  /** 让之后的请求回这份数据：包成 HTTP 200 的信封 { code, message, data }。 */
  respond(data: unknown): void;
  /** 直接给出整个应答体，用来构造 JSON.parse 才会产生的异常数字。 */
  respondRaw(body: string): void;
}

// 把 fetch 换成假实现：每个请求都回最近一次设定的应答。用例结束时还原。
function stubFetch(t: TestContext): StubbedFetch {
  const urls: string[] = [];
  let body = "";
  globalThis.fetch = async (input: string | URL | Request) => {
    urls.push(String(input));
    return new Response(body, { status: 200, headers: { "content-type": "application/json" } });
  };
  t.after(() => {
    globalThis.fetch = realFetch;
  });
  return {
    urls,
    respond(data) {
      body = JSON.stringify({ code: 0, message: "ok", data });
    },
    respondRaw(nextBody) {
      body = nextBody;
    },
  };
}

// 与 docs/openapi.yaml 里 AdminUserListResponse 的示例同形：服务端正常时的最小完整样本。
function validSummary(): Record<string, unknown> {
  return {
    id: 123,
    nickname: "小明",
    avatar_url: null,
    status: "active",
    created_at: "2026-11-02T08:12:33Z",
    providers: ["apple", "phone"],
    contact_masked: "138****5678",
    membership: null,
  };
}

function validList(): Record<string, unknown> {
  return {
    items: [validSummary()],
    total: 1,
    summary: { total_users: 132, granted_members: 4, granted_timed: 1 },
    limit: 20,
    offset: 0,
  };
}

const BASE = "/sumly/api/v1";
const TOKEN = "t0ken";

function list(query: AdminUserListQuery = {}): Promise<AdminUserListResponse> {
  return fetchAdminUsers(BASE, TOKEN, query);
}

// 断言请求被拒绝，原因是「数据格式异常」的 AdminApiError：状态码 502，页面据此按可重试的加载失败处理，
// 不会当成 401、40301、404 或 409。
async function expectFormatError(promise: Promise<unknown>, shown: unknown): Promise<void> {
  const error = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  assert.ok(error instanceof AdminApiError, `${JSON.stringify(shown)}: expected AdminApiError`);
  assert.equal(error.message, "用户列表数据格式异常，请稍后重试", JSON.stringify(shown));
  assert.equal(error.status, 502, JSON.stringify(shown));
  assert.equal(error.isUnauthorized, false);
  assert.equal(error.isMustChangePassword, false);
  assert.equal(error.isNotFound, false);
  assert.equal(error.isConflict, false);
}

test("a well-formed list is returned as it is", async (t) => {
  const stub = stubFetch(t);
  const data = validList();
  stub.respond(data);
  assert.deepEqual(await list(), data);
  // 不传筛选条件时带上默认值。
  assert.deepEqual(stub.urls, [`${BASE}/admin/users?member=all&status=all&provider=all&q=&limit=20&offset=0`]);
});

test("the filters and the page go into the query", async (t) => {
  const stub = stubFetch(t);
  stub.respond(validList());
  await list({ member: "none", status: "frozen", provider: "apple", q: "  小明 ", limit: 20, offset: 40 });
  assert.deepEqual(stub.urls, [
    `${BASE}/admin/users?member=none&status=frozen&provider=apple&q=%E5%B0%8F%E6%98%8E&limit=20&offset=40`,
  ]);
});

test("trailing slashes of the api base are not repeated", async (t) => {
  const stub = stubFetch(t);
  stub.respond(validList());
  await fetchAdminUsers("https://admin.example.com/api/v1/", TOKEN, {});
  assert.equal(stub.urls[0]?.startsWith("https://admin.example.com/api/v1/admin/users?"), true);
});

test("a response that is not a list is a format error instead of an empty one", async (t) => {
  // 以前这些都会显示成「0 个用户」与空列表。
  const stub = stubFetch(t);
  for (const data of [null, undefined, {}, [], "users", 123]) {
    stub.respond(data);
    await expectFormatError(list(), data);
  }
  const noNumbers = { items: [], total: 1, summary: {}, limit: 20, offset: 0 };
  stub.respond(noNumbers);
  await expectFormatError(list(), noNumbers);
});

test("items must be an array of well-formed users", async (t) => {
  const stub = stubFetch(t);
  const good = validSummary();
  const badItems: unknown[] = [
    undefined,
    null,
    {},
    "user",
    // 长得像数组（有 length 与下标），但不是数组。
    { length: 0 },
    [null],
    [{}],
    [{ ...good, id: 0 }],
    [{ ...good, nickname: 42 }],
    [{ ...good, avatar_url: undefined }],
    [{ ...good, status: "disabled" }],
    [{ ...good, created_at: null }],
    [{ ...good, providers: "apple" }],
    [{ ...good, providers: ["apple", "github"] }],
    [{ ...good, contact_masked: undefined }],
    [{ ...good, membership: "permanent" }],
    // 坏项排在正常项后面：每一项都要检查，不能只看第一项。
    [good, { ...good, nickname: null }],
  ];
  for (const items of badItems) {
    const data = { ...validList(), items };
    stub.respond(data);
    await expectFormatError(list(), items);
  }

  // 空列表是正常结果。
  stub.respond({ ...validList(), items: [], total: 0 });
  assert.deepEqual((await list()).items, []);

  // 带了有效赠送的行也认。
  const granted = {
    ...good,
    membership: {
      source: "grant",
      state: "timed",
      granted_at: "2026-12-01T03:00:00Z",
      expires_at: "2027-01-31T15:59:59Z",
      revoked_at: null,
      reason: "活动赠送",
    },
  };
  stub.respond({ ...validList(), items: [granted] });
  assert.equal((await list()).items[0]?.membership?.state, "timed");
});

test("total must be a non-negative integer", async (t) => {
  const stub = stubFetch(t);
  for (const total of [undefined, null, "1", -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    const data = { ...validList(), total };
    stub.respond(data);
    await expectFormatError(list(), data);
  }
  // JSON 里的 1e999 解析出来是 Infinity：不是有限数字。
  stub.respondRaw(
    '{"code":0,"message":"ok","data":{"items":[],"total":1e999,"summary":{"total_users":0,"granted_members":0,"granted_timed":0},"limit":20,"offset":0}}',
  );
  await expectFormatError(list(), "total: 1e999");
});

test("summary must carry three non-negative integers", async (t) => {
  const stub = stubFetch(t);
  const bad: unknown[] = [
    undefined,
    null,
    {},
    { total_users: 132, granted_members: 4 },
    { total_users: 132, granted_members: 4, granted_timed: "1" },
    { total_users: 132, granted_members: -1, granted_timed: 1 },
    { total_users: 1.5, granted_members: 4, granted_timed: 1 },
  ];
  for (const summary of bad) {
    const data = { ...validList(), summary };
    stub.respond(data);
    await expectFormatError(list(), summary);
  }
});

test("limit and offset are echoed back as integers within their ranges", async (t) => {
  const stub = stubFetch(t);
  const bad: Record<string, unknown>[] = [
    { limit: undefined, offset: 0 },
    { limit: 20, offset: undefined },
    { limit: 0, offset: 0 },
    { limit: "20", offset: 0 },
    { limit: 20, offset: -1 },
    { limit: 20, offset: 1.5 },
  ];
  for (const paging of bad) {
    const data = { ...validList(), ...paging };
    stub.respond(data);
    await expectFormatError(list(), paging);
  }
});
