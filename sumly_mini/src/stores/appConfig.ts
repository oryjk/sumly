/**
 * 远程应用配置 store：缓存 RemoteAppConfig 并结合审核态（useMiniReviewStatus）提供页面显隐决策。
 *
 * 合规底线：
 * - 当 miniReview.shouldRestrictFeatures === true（审核中或生产环境尚未完成状态探测）时，
 *   自动隐藏商业化/会员权益引导文案与外部导流文案；
 * - 过审后按后端 membership_paywall 配置与当前账号 AuthUser.membership 决定展示；
 * - 微信小程序端严禁渲染任何 Apple IAP 或微信虚拟支付购买按钮。
 */
import { storageKeyForBuild } from "@/config/preview";
import { computed, readonly, ref, type ComputedRef, type Ref } from "vue";
import {
  DEFAULT_REMOTE_APP_CONFIG,
  getAppConfig,
  normalizeRemoteAppConfig,
} from "@/api/config";
import {
  useMiniReviewStatus,
  type MiniReviewStatusState,
} from "@/composables/useMiniReviewStatus";
import type { UserMembershipGrant } from "@/types/auth";
import type { MembershipPaywallConfig, RemoteAppConfig } from "@/types/config";

export const APP_CONFIG_STORAGE_KEY = storageKeyForBuild("sumly:remote_app_config:v1");
export const APP_CONFIG_CACHE_MS = 5 * 60_000;

export interface AppConfigStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface AppConfigStoreDeps {
  fetchConfig?: () => Promise<RemoteAppConfig>;
  storage?: AppConfigStorageLike;
  miniReview?: Pick<MiniReviewStatusState, "shouldRestrictFeatures" | "isReviewing">;
  now?: () => number;
  cacheMs?: number;
}

/** 判断后端下发的账号赠送权益当前是否有效（expires_at === null 视为永久有效）。 */
export function isMembershipGrantActive(
  grant: UserMembershipGrant | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!grant) return false;
  if (grant.expires_at === null) return true;
  if (typeof grant.expires_at !== "number" || !Number.isFinite(grant.expires_at)) {
    return false;
  }
  return grant.expires_at * 1000 > nowMs;
}

export interface AccountVisibilityInput {
  shouldRestrictFeatures: boolean;
  paywall: MembershipPaywallConfig;
  membership?: UserMembershipGrant | null;
  nowMs?: number;
}

export interface AccountVisibilityDecision {
  /** 是否展示账号权益/会员信息区块（审核态下强制隐藏）。 */
  showMembershipSection: boolean;
  /** 是否允许展示商业化/会员引导文案（审核态下强制隐藏）。 */
  showCommercialGuidance: boolean;
  /** 是否允许展示外部导流/外链提示文案（审核态下强制隐藏）。 */
  showExternalLinks: boolean;
  /** 是否展示后台下发的限免公告文案。 */
  showFreeAccessNotice: boolean;
  /** 当前账号是否存在有效赠送权益。 */
  hasActiveMembershipGrant: boolean;
}

/** 纯函数：基于审核态、远程付费墙配置与账号权益计算页面显隐决策。 */
export function evaluateAccountVisibility(
  input: AccountVisibilityInput,
): AccountVisibilityDecision {
  const hasActiveGrant = isMembershipGrantActive(input.membership, input.nowMs);
  if (input.shouldRestrictFeatures) {
    return {
      showMembershipSection: false,
      showCommercialGuidance: false,
      showExternalLinks: false,
      showFreeAccessNotice: false,
      hasActiveMembershipGrant: hasActiveGrant,
    };
  }

  const notice = input.paywall.free_access_notice.trim();
  const hasConfiguredEntry =
    input.paywall.membership_entry_visible ||
    input.paywall.macro_requires_membership ||
    input.paywall.pro_features_gate_enabled ||
    notice.length > 0;

  return {
    showMembershipSection: hasActiveGrant || hasConfiguredEntry,
    showCommercialGuidance: true,
    showExternalLinks: true,
    showFreeAccessNotice: notice.length > 0,
    hasActiveMembershipGrant: hasActiveGrant,
  };
}

function createUniConfigStorage(): AppConfigStorageLike {
  return {
    getItem(key: string): string | null {
      try {
        const raw = uni.getStorageSync(key);
        return typeof raw === "string" && raw ? raw : null;
      } catch {
        return null;
      }
    },
    setItem(key: string, value: string): void {
      try {
        uni.setStorageSync(key, value);
      } catch {
        // 缓存落盘失败不影响运行态
      }
    },
  };
}

function loadCachedConfig(storage: AppConfigStorageLike): RemoteAppConfig {
  const raw = storage.getItem(APP_CONFIG_STORAGE_KEY);
  if (!raw) return normalizeRemoteAppConfig(DEFAULT_REMOTE_APP_CONFIG);
  try {
    const parsed = JSON.parse(raw) as Partial<RemoteAppConfig>;
    return normalizeRemoteAppConfig(parsed);
  } catch {
    return normalizeRemoteAppConfig(DEFAULT_REMOTE_APP_CONFIG);
  }
}

function saveCachedConfig(storage: AppConfigStorageLike, value: RemoteAppConfig): void {
  try {
    storage.setItem(APP_CONFIG_STORAGE_KEY, JSON.stringify(value));
  } catch {
    // 忽略序列化或存储异常
  }
}

export interface AppConfigStore {
  readonly config: Readonly<Ref<RemoteAppConfig>>;
  readonly loading: Readonly<Ref<boolean>>;
  readonly loadedFromRemote: Readonly<Ref<boolean>>;
  readonly lastSyncedAt: Readonly<Ref<number | null>>;
  readonly membershipPaywall: ComputedRef<MembershipPaywallConfig>;
  readonly macroRequiresMembership: ComputedRef<boolean>;
  readonly chanlunRequiresMembership: ComputedRef<boolean>;
  readonly proFeaturesGateEnabled: ComputedRef<boolean>;
  readonly onboardingPaywallEnabled: ComputedRef<boolean>;
  readonly membershipEntryVisible: ComputedRef<boolean>;
  readonly freeAccessNotice: ComputedRef<string>;
  /** 当前是否被小程序审核态收敛受限功能。 */
  readonly isRestrictedByReview: ComputedRef<boolean>;
  /** 审核态下为 false，过审后为 true：控制商业化/权益引导与外部导流文案显隐。 */
  readonly canShowCommercialGuidance: ComputedRef<boolean>;
  readonly shouldShowExternalLinks: ComputedRef<boolean>;
  readonly shouldShowFreeAccessNotice: ComputedRef<boolean>;
  /** 结合当前审核态、远程配置与用户赠送权益计算账户页权益区块可见性。 */
  resolveVisibility(membership?: UserMembershipGrant | null): AccountVisibilityDecision;
  shouldShowMembershipCard(membership?: UserMembershipGrant | null): boolean;
  refresh(options?: { force?: boolean }): Promise<boolean>;
  setConfig(next: Partial<RemoteAppConfig>): void;
}

export function createAppConfigStore(deps: AppConfigStoreDeps = {}): AppConfigStore {
  const storage = deps.storage ?? createUniConfigStorage();
  const fetchConfig = deps.fetchConfig ?? getAppConfig;
  const miniReview = deps.miniReview ?? useMiniReviewStatus();
  const now = deps.now ?? (() => Date.now());
  const cacheMs = deps.cacheMs ?? APP_CONFIG_CACHE_MS;

  const config = ref<RemoteAppConfig>(loadCachedConfig(storage));
  const loading = ref(false);
  const loadedFromRemote = ref(false);
  const lastSyncedAt = ref<number | null>(null);
  let inFlight: Promise<boolean> | null = null;

  const membershipPaywall = computed(() => config.value.membership_paywall);
  const macroRequiresMembership = computed(() => membershipPaywall.value.macro_requires_membership);
  const chanlunRequiresMembership = computed(() => membershipPaywall.value.chanlun_requires_membership);
  const proFeaturesGateEnabled = computed(() => membershipPaywall.value.pro_features_gate_enabled);
  const onboardingPaywallEnabled = computed(() => membershipPaywall.value.onboarding_paywall_enabled);
  const membershipEntryVisible = computed(() => membershipPaywall.value.membership_entry_visible);
  const freeAccessNotice = computed(() => membershipPaywall.value.free_access_notice);

  const isRestrictedByReview = computed(() => Boolean(miniReview.shouldRestrictFeatures.value));
  const canShowCommercialGuidance = computed(() => !isRestrictedByReview.value);
  const shouldShowExternalLinks = computed(() => !isRestrictedByReview.value);
  const shouldShowFreeAccessNotice = computed(
    () => !isRestrictedByReview.value && freeAccessNotice.value.length > 0,
  );

  function resolveVisibility(membership?: UserMembershipGrant | null): AccountVisibilityDecision {
    return evaluateAccountVisibility({
      shouldRestrictFeatures: isRestrictedByReview.value,
      paywall: membershipPaywall.value,
      membership,
      nowMs: now(),
    });
  }

  function shouldShowMembershipCard(membership?: UserMembershipGrant | null): boolean {
    return resolveVisibility(membership).showMembershipSection;
  }

  function setConfig(next: Partial<RemoteAppConfig>): void {
    const normalized = normalizeRemoteAppConfig(next);
    config.value = normalized;
    saveCachedConfig(storage, normalized);
  }

  async function refresh(options?: { force?: boolean }): Promise<boolean> {
    const force = options?.force === true;
    if (
      !force &&
      loadedFromRemote.value &&
      lastSyncedAt.value !== null &&
      now() - lastSyncedAt.value < cacheMs
    ) {
      return true;
    }

    if (inFlight) {
      return inFlight;
    }

    loading.value = true;
    let task: Promise<boolean> | null = null;
    task = (async (): Promise<boolean> => {
      try {
        const latest = normalizeRemoteAppConfig(await fetchConfig());
        config.value = latest;
        loadedFromRemote.value = true;
        lastSyncedAt.value = now();
        saveCachedConfig(storage, latest);
        return true;
      } catch {
        // 静默保留上次有效快照，不覆盖为不安全状态
        return false;
      } finally {
        loading.value = false;
        if (inFlight === task) {
          inFlight = null;
        }
      }
    })();

    inFlight = task;
    return task;
  }

  return {
    config: readonly(config),
    loading: readonly(loading),
    loadedFromRemote: readonly(loadedFromRemote),
    lastSyncedAt: readonly(lastSyncedAt),
    membershipPaywall,
    macroRequiresMembership,
    chanlunRequiresMembership,
    proFeaturesGateEnabled,
    onboardingPaywallEnabled,
    membershipEntryVisible,
    freeAccessNotice,
    isRestrictedByReview,
    canShowCommercialGuidance,
    shouldShowExternalLinks,
    shouldShowFreeAccessNotice,
    resolveVisibility,
    shouldShowMembershipCard,
    refresh,
    setConfig,
  };
}

let sharedStore: AppConfigStore | null = null;

export function useAppConfigStore(): AppConfigStore {
  if (!sharedStore) {
    sharedStore = createAppConfigStore();
  }
  return sharedStore;
}
