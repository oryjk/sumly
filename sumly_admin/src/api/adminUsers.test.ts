import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import { AdminApiError } from "../lib/apiClient.ts";
import {
  fetchAdminUser,
  fetchAdminUsers,
  updateUserProfile,
  updateUserStatus,
  type AdminUserListQuery,
  type AdminUserListResponse,
} from "./adminUsers.ts";

// adminRequest 用 window.setTimeout 做超时；Node 里没有 window，指到全局的定时器上。
Object.assign(globalThis, {
  window: { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout },
});

const realFetch = globalThis.fetch;

interface RecordedRequest {
  url: string;
  method: string;
  body: string | null;
}

interface StubbedFetch {
  urls: string[];
  requests: RecordedRequest[];
  respond(data: unknown): void;
  respondRaw(body: string): void;
}

function stubFetch(t: TestContext): StubbedFetch {
  const urls: string[] = [];
  const requests: RecordedRequest[] = [];
  let body = "";
  globalThis.fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    urls.push(url);
    requests.push({
      url,
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? init.body : null,
    });
    return new Response(body, { status: 200, headers: { "content-type": "application/json" } });
  };
  t.after(() => {
    globalThis.fetch = realFetch;
  });
  return {
    urls,
    requests,
    respond(data) {
      body = JSON.stringify({ code: 0, message: "ok", data });
    },
    respondRaw(nextBody) {
      body = nextBody;
    },
  };
}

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
    user_type: "normal",
    user_type_source: "default",
    admin_note: "",
    client_channel: "appstore",
    holdings: {
      record_count: 6,
      revision: 3,
      updated_at: "2026-12-18T10:00:00Z",
    },
    last_active_at: "2026-12-19T02:00:00Z",
    feedback_count: 1,
  };
}

function validListSummary(): Record<string, unknown> {
  return {
    total_users: 132,
    real_users: 120,
    internal_test_users: 12,
    real_with_holdings: 48,
    real_active_7d: 35,
    granted_members: 4,
    granted_timed: 1,
    real_granted_members: 3,
    real_granted_timed: 1,
  };
}

function validList(): Record<string, unknown> {
  return {
    items: [validSummary()],
    total: 1,
    summary: validListSummary(),
    limit: 20,
    offset: 0,
  };
}

const BASE = "/sumly/api/v1";
const TOKEN = "t0ken";

function list(query: AdminUserListQuery = {}): Promise<AdminUserListResponse> {
  return fetchAdminUsers(BASE, TOKEN, query);
}

async function expectFormatError(
  promise: Promise<unknown>,
  expectedMessage: string,
  shown: unknown,
): Promise<void> {
  const error = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  assert.ok(error instanceof AdminApiError, `${JSON.stringify(shown)}: expected AdminApiError`);
  assert.equal(error.message, expectedMessage, JSON.stringify(shown));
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
  assert.deepEqual(stub.urls, [
    `${BASE}/admin/users?member=all&status=all&provider=all&user_type=all&channel=all&holdings=all&sort=created_desc&q=&limit=20&offset=0`,
  ]);
});

test("all list filters, sorting and pagination go into the query", async (t) => {
  const stub = stubFetch(t);
  stub.respond(validList());
  await list({
    member: "none",
    status: "frozen",
    provider: "apple",
    user_type: "real",
    channel: "testflight",
    holdings: "yes",
    sort: "holdings_desc",
    q: "  小明 ",
    limit: 20,
    offset: 40,
  });
  assert.deepEqual(stub.urls, [
    `${BASE}/admin/users?member=none&status=frozen&provider=apple&user_type=real&channel=testflight&holdings=yes&sort=holdings_desc&q=%E5%B0%8F%E6%98%8E&limit=20&offset=40`,
  ]);
});

test("trailing slashes of the api base are not repeated", async (t) => {
  const stub = stubFetch(t);
  stub.respond(validList());
  await fetchAdminUsers("https://admin.example.com/api/v1/", TOKEN, {});
  assert.equal(stub.urls[0]?.startsWith("https://admin.example.com/api/v1/admin/users?"), true);
});

test("a response that is not a list is a format error instead of an empty one", async (t) => {
  const stub = stubFetch(t);
  for (const data of [null, undefined, {}, [], "users", 123]) {
    stub.respond(data);
    await expectFormatError(list(), "用户列表数据格式异常，请稍后重试", data);
  }
  const noNumbers = { items: [], total: 1, summary: {}, limit: 20, offset: 0 };
  stub.respond(noNumbers);
  await expectFormatError(list(), "用户列表数据格式异常，请稍后重试", noNumbers);
});

test("total must be a non-negative integer", async (t) => {
  const stub = stubFetch(t);
  stub.respondRaw(
    `{"code":0,"message":"ok","data":{"items":[],"total":1e999,"summary":${JSON.stringify(validListSummary())},"limit":20,"offset":0}}`,
  );
  await expectFormatError(list(), "用户列表数据格式异常，请稍后重试", "total: 1e999");
});

test("updateUserProfile sends PUT with JSON payload and validates response shape", async (t) => {
  const stub = stubFetch(t);
  const response = {
    user_type: "internal",
    user_type_source: "manual",
    admin_note: "创始人主力机",
    profile_updated_by: "admin",
    profile_updated_at: "2026-12-19T03:00:00Z",
  };
  stub.respond(response);
  const actual = await updateUserProfile(BASE, TOKEN, 42, {
    user_type: "internal",
    admin_note: "创始人主力机",
  });
  assert.deepEqual(actual, response);
  assert.deepEqual(stub.requests[0], {
    url: `${BASE}/admin/users/42/profile`,
    method: "PUT",
    body: JSON.stringify({ user_type: "internal", admin_note: "创始人主力机" }),
  });

  stub.respond({ user_type: "unknown" });
  await expectFormatError(
    updateUserProfile(BASE, TOKEN, 42, { user_type: "normal", admin_note: "" }),
    "运营归属更新响应格式异常，请刷新页面核对",
    "bad profile response",
  );
});

test("updateUserStatus sends PUT with JSON payload and validates response shape", async (t) => {
  const stub = stubFetch(t);
  const response = {
    status: "frozen",
    updated_at: "2026-12-19T03:00:00Z",
  };
  stub.respond(response);
  const actual = await updateUserStatus(BASE, TOKEN, 42, {
    status: "frozen",
    reason: "异常测试账号",
  });
  assert.deepEqual(actual, response);
  assert.deepEqual(stub.requests[0], {
    url: `${BASE}/admin/users/42/status`,
    method: "PUT",
    body: JSON.stringify({ status: "frozen", reason: "异常测试账号" }),
  });

  stub.respond({ status: "deleted", updated_at: "2026-12-19T03:00:00Z" });
  await expectFormatError(
    updateUserStatus(BASE, TOKEN, 42, { status: "active", reason: "恢复" }),
    "账号状态更新响应格式异常，请刷新页面核对",
    "bad status response",
  );
});

test("fetchAdminUsers and fetchAdminUser forward AbortSignal to cancel in-flight requests", async (t) => {
  globalThis.fetch = (_input: string | URL | Request, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      const onAbort = () => reject(new DOMException("Aborted", "AbortError"));
      if (signal?.aborted) {
        onAbort();
        return;
      }
      signal?.addEventListener("abort", onAbort, { once: true });
    });
  t.after(() => {
    globalThis.fetch = realFetch;
  });

  const listController = new AbortController();
  const listPromise = fetchAdminUsers(BASE, TOKEN, {}, { signal: listController.signal });
  listController.abort();
  const listErr = await listPromise.then(
    () => null,
    (reason: unknown) => reason,
  );
  assert.ok(listErr instanceof AdminApiError);
  assert.equal(listErr.isAborted, true);

  const detailController = new AbortController();
  const detailPromise = fetchAdminUser(BASE, TOKEN, 42, { signal: detailController.signal });
  detailController.abort();
  const detailErr = await detailPromise.then(
    () => null,
    (reason: unknown) => reason,
  );
  assert.ok(detailErr instanceof AdminApiError);
  assert.equal(detailErr.isAborted, true);
});
