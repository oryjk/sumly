import { describe, expect, it } from "bun:test";
import {
  MINI_REVIEW_PROJECT_CODE,
  buildMiniReviewStatusUrl,
} from "../src/api/miniReview";
import {
  MINI_REVIEW_CACHE_MS,
  createMiniReviewStatus,
  type MiniReviewStatusSource,
} from "../src/composables/useMiniReviewStatus";
import {
  API_BACKUP_BASE_URLS,
  API_BASE_URL,
  FALLBACK_APP_API_BASE,
  buildAppApiUrl,
  normalizeAppApiBase,
} from "../src/config/apiBase";
import {
  MINI_PROGRAM_VERSION,
  MINI_PROGRAM_VERSION_CODE,
} from "../src/config/generatedMiniProgramVersion";
import { resetMockSession, tryMockHandler } from "../src/mock/handlers";
import type { MiniReviewStatus } from "../src/types/miniReview";
import { ApiRequestError } from "../src/utils/apiError";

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

function buildStatus(
  isReviewing: boolean,
  statusText = isReviewing ? "正在审核" : "审核通过",
): MiniReviewStatus {
  return {
    project_code: MINI_REVIEW_PROJECT_CODE,
    version: MINI_PROGRAM_VERSION,
    version_code: Number(MINI_PROGRAM_VERSION_CODE),
    is_reviewing: isReviewing,
    status_text: statusText,
  };
}

function createSourceStub() {
  const stub = {
    calls: 0,
    handler: (): Promise<MiniReviewStatus> => Promise.reject(new Error("unexpected call")),
    source: {} as MiniReviewStatusSource,
  };
  stub.source = {
    getMiniReviewStatus: () => {
      stub.calls += 1;
      return stub.handler();
    },
  };
  return stub;
}

describe("apiBase 与版本配置", () => {
  it("导出合法的 API_BASE_URL 与 API_BACKUP_BASE_URLS", () => {
    expect(API_BASE_URL).toBe(normalizeAppApiBase(API_BASE_URL));
    expect(Array.isArray(API_BACKUP_BASE_URLS)).toBe(true);
    expect(buildAppApiUrl(FALLBACK_APP_API_BASE, "/mini-review/review-status")).toBe(
      `${FALLBACK_APP_API_BASE}/mini-review/review-status`,
    );
  });

  it("generatedMiniProgramVersion 对齐 manifest 初始版本", () => {
    expect(MINI_PROGRAM_VERSION).toBe("0.1.0");
    expect(MINI_PROGRAM_VERSION_CODE).toBe("100");
  });
});

describe("buildMiniReviewStatusUrl", () => {
  it("默认拼接 sumly_mini 与生成版本号", () => {
    expect(buildMiniReviewStatusUrl()).toBe(
      `/mini-review/review-status?project_code=sumly_mini&version=${MINI_PROGRAM_VERSION}`,
    );
  });

  it("对参数值执行 URL 编码", () => {
    expect(buildMiniReviewStatusUrl("sumly mini", "0.1.0 beta")).toBe(
      "/mini-review/review-status?project_code=sumly%20mini&version=0.1.0%20beta",
    );
  });
});

describe("useMiniReviewStatus 开发与生产模式", () => {
  it("开发模式保留真实 status 供诊断，但不开启 isReviewing / shouldRestrictFeatures", async () => {
    const stub = createSourceStub();
    stub.handler = () => Promise.resolve(buildStatus(true));
    const review = createMiniReviewStatus(stub.source, { isDevelopment: true });

    expect(review.shouldRestrictFeatures.value).toBe(false);
    await review.ensureMiniReviewReady();

    expect(review.status.value?.is_reviewing).toBe(true);
    expect(review.isReviewing.value).toBe(false);
    expect(review.isUnderReview.value).toBe(false);
    expect(review.shouldRestrictFeatures.value).toBe(false);
  });

  it("生产模式在查询完成前和审核中时收敛受限功能，过审后放开", async () => {
    const stub = createSourceStub();
    stub.handler = () => Promise.resolve(buildStatus(true));
    const review = createMiniReviewStatus(stub.source, { isDevelopment: false });

    expect(review.shouldRestrictFeatures.value).toBe(true);
    await review.ensureMiniReviewReady();
    expect(review.isReviewing.value).toBe(true);
    expect(review.shouldRestrictFeatures.value).toBe(true);

    review.setMiniReviewStatus(buildStatus(false));
    expect(review.isReviewing.value).toBe(false);
    expect(review.shouldRestrictFeatures.value).toBe(false);
  });

  it("forceReviewMode 强制开启审核态", () => {
    const stub = createSourceStub();
    const review = createMiniReviewStatus(stub.source, {
      isDevelopment: true,
      forceReviewMode: true,
    });
    expect(review.isReviewing.value).toBe(true);
    expect(review.shouldRestrictFeatures.value).toBe(true);
  });
});

describe("useMiniReviewStatus 缓存、并发合并与竞态保护", () => {
  it("并发调用合并在途请求，成功值 60 秒内复用、过期后重新拉取", async () => {
    let clock = 1_000_000;
    const stub = createSourceStub();
    const pending = deferred<MiniReviewStatus>();
    stub.handler = () => pending.promise;
    const review = createMiniReviewStatus(stub.source, {
      isDevelopment: false,
      now: () => clock,
    });

    const first = review.ensureMiniReviewReady();
    const second = review.ensureMiniReviewReady();
    pending.resolve(buildStatus(true));

    await expect(first).resolves.toMatchObject({ is_reviewing: true });
    await expect(second).resolves.toMatchObject({ is_reviewing: true });
    expect(stub.calls).toBe(1);
    expect(review.isReviewing.value).toBe(true);

    // 60 秒内命中缓存
    clock += MINI_REVIEW_CACHE_MS - 1_000;
    await review.ensureMiniReviewReady();
    expect(stub.calls).toBe(1);

    // 超过缓存 TTL 后重新拉取
    stub.handler = () => Promise.resolve(buildStatus(false));
    clock += 2_000;
    await review.ensureMiniReviewReady();
    expect(stub.calls).toBe(2);
    expect(review.isReviewing.value).toBe(false);
  });

  it("管理员 setMiniReviewStatus 或账号变化后，晚到的旧 GET 不覆盖最新结果", async () => {
    const stub = createSourceStub();
    const pendingGet = deferred<MiniReviewStatus>();
    stub.handler = () => pendingGet.promise;
    const review = createMiniReviewStatus(stub.source, { isDevelopment: false });

    const ensurePromise = review.ensureMiniReviewReady();
    const putStatus = buildStatus(true, "管理员切换为审核中");
    review.setMiniReviewStatus(putStatus);

    pendingGet.resolve(buildStatus(false, "已过审"));
    await expect(ensurePromise).resolves.toEqual(putStatus);
    expect(review.status.value).toEqual(putStatus);
    expect(review.isReviewing.value).toBe(true);

    // 身份变化后发新请求，旧身份请求晚到失败亦不覆盖
    const oldIdentity = deferred<MiniReviewStatus>();
    stub.handler = () => oldIdentity.promise;
    const first = review.ensureMiniReviewReady({ force: true });
    stub.handler = () => Promise.resolve(buildStatus(false));
    const refreshed = review.refreshForIdentityChange();
    oldIdentity.reject(new ApiRequestError("timeout", 0, true));
    await first;
    await refreshed;
    expect(review.isReviewing.value).toBe(false);
    expect(review.errorMessage.value).toBe("");
  });

  it("查询失败返回 null、isReviewing 为 false，不永久缓存并可重试", async () => {
    const stub = createSourceStub();
    stub.handler = () => Promise.reject(new ApiRequestError("请求失败(500)", 500));
    const review = createMiniReviewStatus(stub.source, { isDevelopment: false });

    await expect(review.ensureMiniReviewReady()).resolves.toBeNull();
    expect(review.ready.value).toBe(true);
    expect(review.available.value).toBe(false);
    expect(review.isReviewing.value).toBe(false);
    expect(review.errorMessage.value).toBe("请求失败(500)");

    stub.handler = () => Promise.resolve(buildStatus(true));
    await expect(review.ensureMiniReviewReady()).resolves.toMatchObject({ is_reviewing: true });
    expect(stub.calls).toBe(2);
    expect(review.available.value).toBe(true);
    expect(review.isReviewing.value).toBe(true);
  });
});

describe("mini-review mock handlers", () => {
  it("覆盖 /mini-review/review-status 与 /mini-review/can-control", () => {
    resetMockSession();

    const status = tryMockHandler(
      "GET",
      "http://127.0.0.1:18090/api/v1/app/mini-review/review-status?project_code=sumly_mini&version=0.1.0",
      undefined,
    ) as { code: number; data: MiniReviewStatus };
    expect(status.code).toBe(0);
    expect(status.data.project_code).toBe("sumly_mini");
    expect(status.data.version).toBe("0.1.0");
    expect(status.data.is_reviewing).toBe(false);

    // 未登录时 can-control 返回 401
    const unauth = tryMockHandler(
      "GET",
      "http://127.0.0.1:18090/api/v1/app/mini-review/can-control",
      undefined,
    ) as { code: number };
    expect(unauth.code).toBe(401);

    // 登录后 can-control 返回 allowed=true，且可 PUT 切换状态
    tryMockHandler("POST", "http://127.0.0.1:18090/api/v1/app/auth/wechat/session", { js_code: "mock-code" });
    const canControl = tryMockHandler(
      "GET",
      "http://127.0.0.1:18090/api/v1/app/mini-review/can-control",
      undefined,
    ) as { code: number; data: { allowed: boolean } };
    expect(canControl.code).toBe(0);
    expect(canControl.data.allowed).toBe(true);

    const updated = tryMockHandler(
      "PUT",
      "http://127.0.0.1:18090/api/v1/app/mini-review/review-status",
      { project_code: "sumly_mini", version: "0.1.0", is_reviewing: true },
    ) as { code: number; data: MiniReviewStatus };
    expect(updated.code).toBe(0);
    expect(updated.data.is_reviewing).toBe(true);

    resetMockSession();
  });
});
