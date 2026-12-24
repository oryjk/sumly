import { afterEach, describe, expect, it } from "bun:test";
import { createSessionStore } from "../src/stores/appSession";
import type { AuthCredentials, AuthUser } from "../src/types/auth";
import {
  ApiRequestError,
  NETWORK_TIMEOUT_MESSAGE,
  NETWORK_UNAVAILABLE_MESSAGE,
  extractApiErrorCode,
  extractApiErrorMessage,
  isNetworkUnavailableError,
  isNotFoundError,
  isUnauthorizedError,
  resetNetworkErrorDialogState,
} from "../src/utils/apiError";
import { requestApi, requestRaw, requestRawText } from "../src/utils/request";

const T0 = 1_757_000_000_000;

function user(id: number): AuthUser {
  return {
    id,
    nickname: "用户",
    avatar_url: null,
    real_name: null,
    phone_number: null,
    email: null,
    status: "active",
    provider: "wechat",
  };
}

function credentials(id: number, tokenSuffix = "1"): AuthCredentials {
  return {
    accessToken: `a${id}-${tokenSuffix}`,
    refreshToken: `r${id}-${tokenSuffix}`,
    expiresAt: T0 + 900_000,
    user: user(id),
  };
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const originalUni = (globalThis as Record<string, unknown>).uni;

afterEach(() => {
  resetNetworkErrorDialogState();
  if (originalUni === undefined) {
    delete (globalThis as Record<string, unknown>).uni;
  } else {
    (globalThis as Record<string, unknown>).uni = originalUni;
  }
});

describe("受保护请求的刷新边界", () => {
  it("未登录时刷新直接清空而不发请求", async () => {
    let refreshCalls = 0;
    const session = createSessionStore({
      now: () => T0,
      load: () => null,
      save: () => undefined,
      clear: () => undefined,
      refreshSession: async () => {
        refreshCalls += 1;
        return credentials(1);
      },
      logoutRemote: async () => undefined,
    });

    await session.refreshAccess();
    expect(refreshCalls).toBe(0);
    expect(session.currentUser.value).toBeNull();
  });

  it("临近过期时 needsRefresh 为假", () => {
    const session = createSessionStore({
      now: () => T0,
      load: () => null,
      save: () => undefined,
      clear: () => undefined,
      refreshSession: async () => credentials(1),
      logoutRemote: async () => undefined,
    });
    session.applyCredentials(credentials(1));
    expect(session.needsRefresh()).toBe(false);
  });

  it("已过期时 needsRefresh 为真", () => {
    let clock = T0;
    const session = createSessionStore({
      now: () => clock,
      load: () => null,
      save: () => undefined,
      clear: () => undefined,
      refreshSession: async () => credentials(1),
      logoutRemote: async () => undefined,
    });
    session.applyCredentials(credentials(1));
    clock = T0 + 900_000;
    expect(session.needsRefresh()).toBe(true);
  });

  it("手动退出后不恢复会话", () => {
    const stored = credentials(5);
    const session = createSessionStore({
      now: () => T0,
      load: () => stored,
      save: () => undefined,
      clear: () => undefined,
      refreshSession: async () => credentials(1),
      logoutRemote: async () => undefined,
    });
    session.markManualLogout();
    expect(session.ensureSessionReady()).toBe(false);
    expect(session.currentUser.value).toBeNull();
  });

  it("force 可覆盖手动退出标记", () => {
    const stored = credentials(5);
    const session = createSessionStore({
      now: () => T0,
      load: () => stored,
      save: () => undefined,
      clear: () => undefined,
      refreshSession: async () => credentials(1),
      logoutRemote: async () => undefined,
    });
    session.markManualLogout();
    expect(session.ensureSessionReady(true)).toBe(true);
    expect(session.currentUser.value?.id).toBe(5);
  });
});

describe("会话消费层 performAuthorized（401 刷新一次并重试 + 代际保护）", () => {
  it("401 后刷新一次并用新令牌重试成功", async () => {
    let refreshCalls = 0;
    const seenTokens: string[] = [];
    const session = createSessionStore({
      now: () => T0,
      load: () => null,
      save: () => undefined,
      clear: () => undefined,
      refreshSession: async () => {
        refreshCalls += 1;
        return credentials(1, "2");
      },
      logoutRemote: async () => undefined,
    });
    session.applyCredentials(credentials(1, "1"));

    const result = await session.performAuthorized(async (token) => {
      seenTokens.push(token);
      if (token === "a1-1") {
        throw new ApiRequestError("未授权", 401);
      }
      return "ok";
    });

    expect(result).toBe("ok");
    expect(refreshCalls).toBe(1);
    expect(seenTokens).toEqual(["a1-1", "a1-2"]);
  });

  it("重试仍返回 401 时不再循环刷新", async () => {
    let refreshCalls = 0;
    let actionCalls = 0;
    const session = createSessionStore({
      now: () => T0,
      load: () => null,
      save: () => undefined,
      clear: () => undefined,
      refreshSession: async () => {
        refreshCalls += 1;
        return credentials(1, "2");
      },
      logoutRemote: async () => undefined,
    });
    session.applyCredentials(credentials(1, "1"));

    await expect(
      session.requestAuthorized(async () => {
        actionCalls += 1;
        throw new ApiRequestError("持续未授权", 401);
      }),
    ).rejects.toThrow("持续未授权");

    expect(refreshCalls).toBe(1);
    expect(actionCalls).toBe(2);
  });

  it("并发 401 共享同一次刷新且各自重试一次", async () => {
    let refreshCalls = 0;
    const pendingRefresh = deferred<AuthCredentials>();
    const session = createSessionStore({
      now: () => T0,
      load: () => null,
      save: () => undefined,
      clear: () => undefined,
      refreshSession: async () => {
        refreshCalls += 1;
        return pendingRefresh.promise;
      },
      logoutRemote: async () => undefined,
    });
    session.applyCredentials(credentials(1, "1"));

    const first = session.performAuthorized(async (token) => {
      if (token === "a1-1") throw new ApiRequestError("401", 401);
      return `first:${token}`;
    });
    const second = session.performAuthorized(async (token) => {
      if (token === "a1-1") throw new ApiRequestError("401", 401);
      return `second:${token}`;
    });

    pendingRefresh.resolve(credentials(1, "2"));
    const [r1, r2] = await Promise.all([first, second]);

    expect(refreshCalls).toBe(1);
    expect(r1).toBe("first:a1-2");
    expect(r2).toBe("second:a1-2");
  });

  it("非 401 错误不触发刷新", async () => {
    let refreshCalls = 0;
    const session = createSessionStore({
      now: () => T0,
      load: () => null,
      save: () => undefined,
      clear: () => undefined,
      refreshSession: async () => {
        refreshCalls += 1;
        return credentials(1, "2");
      },
      logoutRemote: async () => undefined,
    });
    session.applyCredentials(credentials(1, "1"));

    await expect(
      session.performAuthorized(async () => {
        throw new ApiRequestError("冲突", 409);
      }),
    ).rejects.toThrow("冲突");
    expect(refreshCalls).toBe(0);
  });

  it("刷新期间退出或换号时不得用新会话凭据重放旧请求", async () => {
    const pendingRefresh = deferred<AuthCredentials>();
    const retriedTokens: string[] = [];
    const session = createSessionStore({
      now: () => T0,
      load: () => null,
      save: () => undefined,
      clear: () => undefined,
      refreshSession: async () => pendingRefresh.promise,
      logoutRemote: async () => undefined,
    });
    session.applyCredentials(credentials(1, "1"));

    const pending = session.performAuthorized(async (token) => {
      retriedTokens.push(token);
      if (retriedTokens.length === 1) {
        throw new ApiRequestError("401", 401);
      }
      return "should-not-happen";
    });

    // 刷新在途期间切换到用户 2
    session.applyCredentials(credentials(2, "1"));
    pendingRefresh.resolve(credentials(1, "2"));

    await expect(pending).rejects.toThrow("401");
    expect(retriedTokens).toEqual(["a1-1"]);
    expect(session.currentUser.value?.id).toBe(2);
  });

  it("刷新失败时清除会话并抛出原 401 错误", async () => {
    let actionCalls = 0;
    const session = createSessionStore({
      now: () => T0,
      load: () => null,
      save: () => undefined,
      clear: () => undefined,
      refreshSession: async () => {
        throw new Error("refresh token expired");
      },
      logoutRemote: async () => undefined,
    });
    session.applyCredentials(credentials(1, "1"));

    await expect(
      session.performAuthorized(async () => {
        actionCalls += 1;
        throw new ApiRequestError("未授权", 401);
      }),
    ).rejects.toThrow("未授权");

    expect(actionCalls).toBe(1);
    expect(session.currentUser.value).toBeNull();
  });
});

describe("请求层契约（request.ts & apiError.ts）", () => {
  it("从 authStorage 读取令牌或使用显式 token / grant，401 直接抛出 ApiRequestError", async () => {
    const capturedHeaders: Record<string, string>[] = [];
    const storage = new Map<string, string>([
      ["sumly:auth:credentials", JSON.stringify(credentials(9, "stored"))],
    ]);

    (globalThis as Record<string, unknown>).uni = {
      getStorageSync: (key: string) => storage.get(key) ?? "",
      request: (opts: {
        header: Record<string, string>;
        dataType?: string;
        success: (res: { statusCode: number; data: unknown }) => void;
      }) => {
        capturedHeaders.push(opts.header);
        if (capturedHeaders.length === 1) {
          opts.success({ statusCode: 200, data: { code: 0, message: "ok", data: { ok: true } } });
          return;
        }
        if (capturedHeaders.length === 2) {
          opts.success({ statusCode: 401, data: { code: 401, message: "token 过期" } });
          return;
        }
        expect(opts.dataType).toBe("text");
        opts.success({ statusCode: 200, data: '{"code":0,"data":{"revision":9223372036854775807}}' });
      },
    };

    const ok = await requestApi<{ ok: boolean }>({ url: "/auth/me", auth: true });
    expect(ok).toEqual({ ok: true });
    expect(capturedHeaders[0].Authorization).toBe("Bearer a9-stored");

    try {
      await requestApi({ url: "/auth/me", auth: true, token: "explicit-token", grant: "grant-1" });
      expect.unreachable("should throw 401");
    } catch (error) {
      expect(isUnauthorizedError(error)).toBe(true);
      expect(isNotFoundError(error)).toBe(false);
      expect(extractApiErrorCode(error)).toBe("401");
      expect(extractApiErrorMessage(error, "fallback")).toBe("token 过期");
    }
    expect(capturedHeaders[1].Authorization).toBe("Bearer explicit-token");
    expect(capturedHeaders[1]["X-Holding-Notification-Grant"]).toBe("grant-1");

    const rawText = await requestRawText({ url: "/holdings", auth: true });
    expect(rawText).toContain("9223372036854775807");
  });

  it("断网/超时并发失败只弹一次单弹窗归一提示，silentNetworkError 不弹窗", async () => {
    let modalCalls = 0;
    const modalCompletes: Array<() => void> = [];

    (globalThis as Record<string, unknown>).uni = {
      showModal: (opts: { complete?: () => void }) => {
        modalCalls += 1;
        if (opts.complete) modalCompletes.push(opts.complete);
      },
      request: (opts: { url: string; fail: (err: { errMsg: string }) => void }) => {
        const errMsg = opts.url.includes("timeout") ? "request:fail timeout" : "request:fail net::ERR_INTERNET_DISCONNECTED";
        opts.fail({ errMsg });
      },
    };

    const p1 = requestRaw({ url: "/market/gold/quote" }).catch((e) => e);
    const p2 = requestRaw({ url: "/market/gold/timeout" }).catch((e) => e);
    const p3 = requestRaw({ url: "/market/gold/quote", silentNetworkError: true }).catch((e) => e);

    const [e1, e2, e3] = await Promise.all([p1, p2, p3]);
    expect(isNetworkUnavailableError(e1)).toBe(true);
    expect(e1.message).toBe(NETWORK_UNAVAILABLE_MESSAGE);
    expect(isNetworkUnavailableError(e2)).toBe(true);
    expect(e2.message).toBe(NETWORK_TIMEOUT_MESSAGE);
    expect(isNetworkUnavailableError(e3)).toBe(true);
    // 并发断网期间仅弹一次
    expect(modalCalls).toBe(1);

    // 关闭弹窗后再次断网才会重新弹
    modalCompletes[0]?.();
    await requestRaw({ url: "/market/gold/quote" }).catch(() => undefined);
    expect(modalCalls).toBe(2);
  });
});
