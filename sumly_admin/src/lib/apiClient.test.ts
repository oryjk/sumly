import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import { AdminApiError, adminRequest } from "./apiClient.ts";

// adminRequest 用 window.setTimeout 做超时；Node 里没有 window，指到全局的定时器上。
Object.assign(globalThis, {
  window: { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout },
});

const realFetch = globalThis.fetch;

interface StubbedFetch {
  /** 记下的请求地址。 */
  urls: string[];
  /** 最近一次请求带的请求头。 */
  lastHeaders: Headers | null;
  /** 换掉之后的应答：HTTP 状态码与 JSON 信封 { code, message, data }。 */
  respond(status: number, body: unknown): void;
}

// 把 fetch 换成假实现：每个请求都回最近一次 respond 设定的应答。用例结束时还原。
function stubFetch(t: TestContext, status = 200, body: unknown = { code: 0, data: null }): StubbedFetch {
  const stub: StubbedFetch = {
    urls: [],
    lastHeaders: null,
    respond(nextStatus, nextBody) {
      status = nextStatus;
      body = nextBody;
    },
  };
  globalThis.fetch = async (input: string | URL | Request, init?: RequestInit) => {
    stub.urls.push(String(input));
    stub.lastHeaders = new Headers(init?.headers);
    return new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  };
  t.after(() => {
    globalThis.fetch = realFetch;
  });
  return stub;
}

const BASE = "/sumly/api/v1";
const LOGIN = "/admin/auth/login";
const USERS = "/admin/users";

// 断言请求被拒绝的原因是 AdminApiError，并返回它，便于继续检查 status 等字段。
async function expectAdminApiError(promise: Promise<unknown>): Promise<AdminApiError> {
  const error = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  assert.ok(error instanceof AdminApiError, `expected AdminApiError, got ${String(error)}`);
  return error;
}

test("a request without a token is sent without an Authorization header", async (t) => {
  const stub = stubFetch(t, 200, { code: 0, data: { ok: true } });
  const data = await adminRequest<{ ok: boolean }>(BASE, null, LOGIN, { method: "POST" });
  assert.deepEqual(data, { ok: true });
  assert.deepEqual(stub.urls, [`${BASE}${LOGIN}`]);
  assert.equal(stub.lastHeaders?.has("Authorization"), false);
});

test("a request with a token carries it as a Bearer header", async (t) => {
  const stub = stubFetch(t, 200, { code: 0, data: [] });
  await adminRequest<unknown[]>(BASE, " t0ken ", USERS, { method: "GET" });
  assert.equal(stub.lastHeaders?.get("Authorization"), "Bearer t0ken");
});

test("a wrong password always shows the Chinese message, not the server's English one", async (t) => {
  // 登录不带令牌；密码错误时后端回 401 与英文说明。
  const stub = stubFetch(t, 401, { code: 40101, message: "invalid username or password" });
  const error = await expectAdminApiError(adminRequest(BASE, null, LOGIN, { method: "POST" }));
  assert.equal(error.message, "管理员账号或密码错误，请核对后重试");
  assert.equal(error.status, 401);
  assert.equal(error.code, 40101);
  assert.equal(error.isUnauthorized, true);

  // 说明写在 error 字段里也一样。
  stub.respond(401, { code: 40101, error: "invalid username or password" });
  const viaErrorField = await expectAdminApiError(adminRequest(BASE, null, LOGIN, { method: "POST" }));
  assert.equal(viaErrorField.message, "管理员账号或密码错误，请核对后重试");

  // 服务端没给说明时是同一句。
  stub.respond(401, { code: 40101 });
  const bare = await expectAdminApiError(adminRequest(BASE, null, LOGIN, { method: "POST" }));
  assert.equal(bare.message, "管理员账号或密码错误，请核对后重试");
});

test("a 503 while logging in always shows the Chinese message", async (t) => {
  const stub = stubFetch(t, 503, { code: 50300, message: "admin auth is not configured" });
  const error = await expectAdminApiError(adminRequest(BASE, null, LOGIN, { method: "POST" }));
  assert.equal(error.message, "服务端管理员认证暂不可用，请检查服务端配置（503）");
  assert.equal(error.status, 503);

  stub.respond(503, { code: 50300 });
  const bare = await expectAdminApiError(adminRequest(BASE, null, LOGIN, { method: "POST" }));
  assert.equal(bare.message, "服务端管理员认证暂不可用，请检查服务端配置（503）");
});

test("a blank token counts as no token", async (t) => {
  const stub = stubFetch(t, 401, { code: 40101, message: "invalid username or password" });
  const error = await expectAdminApiError(adminRequest(BASE, "   ", LOGIN, { method: "POST" }));
  assert.equal(error.message, "管理员账号或密码错误，请核对后重试");
  assert.equal(stub.lastHeaders?.has("Authorization"), false);
});

test("with a token the server's explanation of a 401 or a 503 still wins", async (t) => {
  const stub = stubFetch(t, 401, { code: 40102, message: "session revoked" });
  const revoked = await expectAdminApiError(adminRequest(BASE, "t0ken", USERS, { method: "GET" }));
  assert.equal(revoked.message, "session revoked");

  stub.respond(401, { code: 40102 });
  const bare = await expectAdminApiError(adminRequest(BASE, "t0ken", USERS, { method: "GET" }));
  assert.equal(bare.message, "登录会话无效或已过期，请重新登录");

  stub.respond(503, { code: 50300, message: "admin auth is not configured" });
  const unavailable = await expectAdminApiError(adminRequest(BASE, "t0ken", USERS, { method: "GET" }));
  assert.equal(unavailable.message, "admin auth is not configured");

  stub.respond(503, { code: 50300 });
  const unavailableBare = await expectAdminApiError(adminRequest(BASE, "t0ken", USERS, { method: "GET" }));
  assert.equal(unavailableBare.message, "服务端管理员认证暂不可用，请检查服务端配置（503）");
});

test("the other failure branches keep their messages", async (t) => {
  const stub = stubFetch(t);

  stub.respond(403, { code: 40301 });
  const mustChange = await expectAdminApiError(adminRequest(BASE, "t0ken", USERS, { method: "GET" }));
  assert.equal(mustChange.message, "请先修改初始密码后再进行管理操作");
  assert.equal(mustChange.isMustChangePassword, true);

  stub.respond(403, { code: 40301, message: "must change password first" });
  const mustChangeWithMessage = await expectAdminApiError(adminRequest(BASE, "t0ken", USERS, { method: "GET" }));
  assert.equal(mustChangeWithMessage.message, "must change password first");

  stub.respond(403, { code: 40300, message: "forbidden" });
  const forbidden = await expectAdminApiError(adminRequest(BASE, "t0ken", USERS, { method: "GET" }));
  assert.equal(forbidden.message, "forbidden");
  assert.equal(forbidden.isMustChangePassword, false);

  stub.respond(422, { code: 42200 });
  const invalid = await expectAdminApiError(adminRequest(BASE, "t0ken", USERS, { method: "GET" }));
  assert.equal(invalid.message, "输入内容不符合校验要求，请检查后重试");
  assert.equal(invalid.isUnprocessableEntity, true);

  stub.respond(500, { code: 50000 });
  const failed = await expectAdminApiError(adminRequest(BASE, "t0ken", USERS, { method: "GET" }));
  assert.equal(failed.message, "请求失败（HTTP 500）");

  stub.respond(404, { code: 40400, message: "not found" });
  const notFound = await expectAdminApiError(adminRequest(BASE, "t0ken", USERS, { method: "GET" }));
  assert.equal(notFound.message, "not found");
  assert.equal(notFound.isNotFound, true);

  stub.respond(409, { code: 40900 });
  const conflict = await expectAdminApiError(adminRequest(BASE, "t0ken", USERS, { method: "GET" }));
  assert.equal(conflict.message, "请求失败（HTTP 409）");
  assert.equal(conflict.isConflict, true);
});

test("a business error inside a 200 response is reported with the server's message", async (t) => {
  stubFetch(t, 200, { code: 40901, message: "grant state changed" });
  const error = await expectAdminApiError(adminRequest(BASE, "t0ken", "/admin/users/1", { method: "GET" }));
  assert.equal(error.message, "grant state changed");
  assert.equal(error.code, 40901);
  assert.equal(error.status, 200);
});

test("a response without the envelope is a format error", async (t) => {
  stubFetch(t, 200, { items: [] });
  const error = await expectAdminApiError(adminRequest(BASE, "t0ken", USERS, { method: "GET" }));
  assert.equal(error.message, "服务端响应格式异常，请确认 API 地址是否正确");
});

// 模拟一个挂起直到 signal 中止的 fetch，用来测外部取消与内部超时。
function stubAbortableFetch(t: TestContext): {
  getSignal: () => AbortSignal | null;
} {
  let receivedSignal: AbortSignal | null = null;
  globalThis.fetch = (_input: string | URL | Request, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal ?? null;
      receivedSignal = signal;
      const rejectWithAbort = () => {
        const reason = signal?.reason;
        reject(reason instanceof Error ? reason : new DOMException("The operation was aborted.", "AbortError"));
      };
      if (signal?.aborted) {
        rejectWithAbort();
        return;
      }
      signal?.addEventListener("abort", rejectWithAbort, { once: true });
    });
  t.after(() => {
    globalThis.fetch = realFetch;
  });
  return { getSignal: () => receivedSignal };
}

test("aborting the caller's AbortController cancels the in-flight request", async (t) => {
  const { getSignal } = stubAbortableFetch(t);
  const caller = new AbortController();

  const pending = adminRequest(BASE, "t0ken", USERS, {
    method: "GET",
    signal: caller.signal,
  });

  assert.ok(getSignal(), "fetch should receive an AbortSignal");
  assert.equal(getSignal()?.aborted, false);

  caller.abort();
  assert.equal(getSignal()?.aborted, true);

  const error = await expectAdminApiError(pending);
  assert.equal(error.status, 0);
  assert.equal(error.isAborted, true);
  assert.equal(error.message, "请求已取消");
});

test("an already-aborted caller signal cancels immediately without waiting for timeout", async (t) => {
  const { getSignal } = stubAbortableFetch(t);
  const caller = new AbortController();
  caller.abort();

  const error = await expectAdminApiError(
    adminRequest(BASE, "t0ken", USERS, {
      method: "GET",
      signal: caller.signal,
    }),
  );
  assert.equal(getSignal()?.aborted, true);
  assert.equal(error.status, 0);
  assert.equal(error.isAborted, true);
  assert.equal(error.message, "请求已取消");
});

test("a completed request removes its abort listener from the caller's signal", async (t) => {
  stubFetch(t, 200, { code: 0, data: { ok: true } });
  const caller = new AbortController();
  const added: EventListenerOrEventListenerObject[] = [];
  const removed: EventListenerOrEventListenerObject[] = [];
  const originalAdd = caller.signal.addEventListener.bind(caller.signal);
  const originalRemove = caller.signal.removeEventListener.bind(caller.signal);
  caller.signal.addEventListener = ((
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ) => {
    if (type === "abort") added.push(listener);
    originalAdd(type, listener, options);
  }) as typeof caller.signal.addEventListener;
  caller.signal.removeEventListener = ((
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | EventListenerOptions,
  ) => {
    if (type === "abort") removed.push(listener);
    originalRemove(type, listener, options);
  }) as typeof caller.signal.removeEventListener;

  const data = await adminRequest<{ ok: boolean }>(BASE, "t0ken", USERS, {
    method: "GET",
    signal: caller.signal,
  });
  assert.deepEqual(data, { ok: true });
  assert.equal(added.length, 1);
  assert.deepEqual(removed, added);
});

test("a request that exceeds the timeout aborts and reports a timeout error", async (t) => {
  const { getSignal } = stubAbortableFetch(t);
  const caller = new AbortController();
  const win = globalThis.window as unknown as {
    setTimeout: typeof globalThis.setTimeout;
    clearTimeout: typeof globalThis.clearTimeout;
  };
  const originalSetTimeout = win.setTimeout;
  const originalClearTimeout = win.clearTimeout;
  let capturedDelay: number | undefined;
  let clearedId: ReturnType<typeof globalThis.setTimeout> | undefined;
  let scheduledCallback: (() => void) | undefined;
  const fakeTimerId = 42 as unknown as ReturnType<typeof globalThis.setTimeout>;

  win.setTimeout = ((callback: () => void, delay?: number) => {
    capturedDelay = delay;
    scheduledCallback = callback;
    return fakeTimerId;
  }) as typeof globalThis.setTimeout;
  win.clearTimeout = ((id?: ReturnType<typeof globalThis.setTimeout>) => {
    clearedId = id;
  }) as typeof globalThis.clearTimeout;
  t.after(() => {
    win.setTimeout = originalSetTimeout;
    win.clearTimeout = originalClearTimeout;
  });

  const pending = adminRequest(BASE, "t0ken", USERS, {
    method: "GET",
    signal: caller.signal,
  });

  assert.equal(capturedDelay, 12_000);
  assert.ok(scheduledCallback, "timeout timer should be scheduled");
  assert.equal(getSignal()?.aborted, false);

  scheduledCallback();
  assert.equal(getSignal()?.aborted, true);

  const error = await expectAdminApiError(pending);
  assert.equal(error.status, 0);
  assert.equal(error.isAborted, false);
  assert.equal(error.message, "请求超时，请检查后端服务是否正常运行");
  assert.equal(clearedId, fakeTimerId);
});
