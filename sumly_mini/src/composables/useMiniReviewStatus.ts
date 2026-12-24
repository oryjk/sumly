/**
 * 小程序审核状态共享 composable。
 *
 * 行为规范（对齐 football_insight_mini / registration_system_mini）：
 * - 并发调用合并在途请求；
 * - 成功结果默认缓存 60 秒（支持 force 强制刷新）；
 * - 身份变化（登录/换号/退出）或管理员主动 PUT 后递增 epoch，丢弃晚到的旧响应；
 * - 查询失败返回 null（isReviewing = false，不永久缓存，下次可重试）；
 * - 开发环境（import.meta.env.DEV）保留真实 status 供诊断展示，但 isReviewing / shouldRestrictFeatures 默认为 false
 *   （可通过 VITE_FORCE_MINI_REVIEW_MODE=true 强制模拟审核态，或通过 options 注入确定环境以便测试）。
 */
import { computed, readonly, ref, type ComputedRef, type Ref } from "vue";
import * as miniReviewApi from "@/api/miniReview";
import type { MiniReviewStatus } from "@/types/miniReview";
import { extractApiErrorMessage } from "@/utils/apiError";

export const MINI_REVIEW_CACHE_MS = 60_000;

export interface MiniReviewStatusSource {
  getMiniReviewStatus: typeof miniReviewApi.getMiniReviewStatus;
}

export interface MiniReviewStatusOptions {
  isDevelopment?: boolean;
  forceReviewMode?: boolean;
  bypassReviewMode?: boolean;
  now?: () => number;
  cacheMs?: number;
}

export interface MiniReviewStatusState {
  readonly status: Readonly<Ref<MiniReviewStatus | null>>;
  /** 当前是否处于受限审核态（开发态默认 false，除非显式开启 forceReviewMode）。 */
  readonly isReviewing: ComputedRef<boolean>;
  /** isReviewing 的语义别名，与 football_insight_mini 对齐。 */
  readonly isUnderReview: ComputedRef<boolean>;
  /** 生产构建在查询完成前或审核中时为 true，用于安全收敛受限入口；开发构建默认 false。 */
  readonly shouldRestrictFeatures: ComputedRef<boolean>;
  readonly loading: Readonly<Ref<boolean>>;
  /** ready 区分「已尝试过」；available 区分「本次已成功获取到」。 */
  readonly ready: Readonly<Ref<boolean>>;
  readonly available: Readonly<Ref<boolean>>;
  readonly errorMessage: Readonly<Ref<string>>;
  ensureMiniReviewReady(options?: { force?: boolean }): Promise<MiniReviewStatus | null>;
  refreshForIdentityChange(): Promise<MiniReviewStatus | null>;
  setMiniReviewStatus(value: MiniReviewStatus): void;
}

function readEnvFlag(value: unknown): boolean {
  return String(value ?? "").trim().toLowerCase() === "true";
}

export function createMiniReviewStatus(
  source: MiniReviewStatusSource = miniReviewApi,
  options: MiniReviewStatusOptions = {},
): MiniReviewStatusState {
  const isDevelopment = options.isDevelopment ?? Boolean(import.meta.env?.DEV);
  const forceReviewMode =
    options.forceReviewMode ?? readEnvFlag(import.meta.env?.VITE_FORCE_MINI_REVIEW_MODE);
  const bypassReviewMode =
    options.bypassReviewMode ??
    (!forceReviewMode && readEnvFlag(import.meta.env?.VITE_MINI_REVIEW_BYPASS));
  const now = options.now ?? (() => Date.now());
  const cacheMs = options.cacheMs ?? MINI_REVIEW_CACHE_MS;

  const status = ref<MiniReviewStatus | null>(null);
  const loading = ref(false);
  const ready = ref(false);
  const available = ref(false);
  const errorMessage = ref("");

  const isReviewing = computed(() => {
    if (forceReviewMode) return true;
    if (bypassReviewMode || isDevelopment) return false;
    return Boolean(status.value?.is_reviewing);
  });

  const shouldRestrictFeatures = computed(() => {
    if (forceReviewMode) return true;
    if (bypassReviewMode || isDevelopment) return false;
    return !ready.value || isReviewing.value;
  });

  let lastSuccessAt = 0;
  let requestEpoch = 0;
  let inFlight: Promise<MiniReviewStatus | null> | null = null;

  function publish(value: MiniReviewStatus): void {
    status.value = value;
    available.value = true;
    ready.value = true;
    errorMessage.value = "";
    lastSuccessAt = now();
  }

  function setMiniReviewStatus(value: MiniReviewStatus): void {
    requestEpoch += 1;
    publish(value);
  }

  async function ensureMiniReviewReady(
    ensureOptions?: { force?: boolean },
  ): Promise<MiniReviewStatus | null> {
    const force = ensureOptions?.force === true;

    if (!force && available.value && status.value && now() - lastSuccessAt < cacheMs) {
      return status.value;
    }

    if (inFlight) {
      return inFlight;
    }

    const epoch = requestEpoch;
    loading.value = true;
    let current: Promise<MiniReviewStatus | null> | null = null;
    current = (async (): Promise<MiniReviewStatus | null> => {
      try {
        const result = await source.getMiniReviewStatus();
        if (epoch !== requestEpoch) {
          return status.value;
        }
        publish(result);
        return result;
      } catch (error) {
        if (epoch !== requestEpoch) {
          return status.value;
        }
        lastSuccessAt = 0;
        status.value = null;
        available.value = false;
        ready.value = true;
        errorMessage.value = extractApiErrorMessage(error, "审核状态查询失败");
        return null;
      } finally {
        if (inFlight === current) {
          loading.value = false;
          inFlight = null;
        }
      }
    })();
    inFlight = current;

    return current;
  }

  function refreshForIdentityChange(): Promise<MiniReviewStatus | null> {
    requestEpoch += 1;
    inFlight = null;
    return ensureMiniReviewReady({ force: true });
  }

  return {
    status: readonly(status),
    isReviewing,
    isUnderReview: isReviewing,
    shouldRestrictFeatures,
    loading: readonly(loading),
    ready: readonly(ready),
    available: readonly(available),
    errorMessage: readonly(errorMessage),
    ensureMiniReviewReady,
    refreshForIdentityChange,
    setMiniReviewStatus,
  };
}

let singleton: MiniReviewStatusState | null = null;

export function useMiniReviewStatus(): MiniReviewStatusState {
  if (!singleton) {
    singleton = createMiniReviewStatus();
  }
  return singleton;
}
