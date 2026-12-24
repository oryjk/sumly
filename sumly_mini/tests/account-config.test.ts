import { describe, expect, it } from "bun:test";
import { computed, ref } from "vue";
import {
  DEFAULT_MEMBERSHIP_PAYWALL,
  normalizeRemoteAppConfig,
} from "../src/api/config";
import {
  EVENT_INSTALL_ID_STORAGE_KEY,
  createEventTracker,
  generateUuidV4,
  getOrCreateInstallId,
  type EventStorageLike,
} from "../src/api/events";
import {
  APP_CONFIG_CACHE_MS,
  APP_CONFIG_STORAGE_KEY,
  createAppConfigStore,
  evaluateAccountVisibility,
  isMembershipGrantActive,
  type AppConfigStorageLike,
} from "../src/stores/appConfig";
import type { ProductEventPayload, RemoteAppConfig } from "../src/types/config";

function createMemoryStorage(initial: Record<string, string> = {}): AppConfigStorageLike & EventStorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

describe("normalizeRemoteAppConfig", () => {
  it("缺失字段回退至安全默认配置并裁剪公告空白", () => {
    const normalized = normalizeRemoteAppConfig({
      membership_paywall: {
        macro_requires_membership: false,
        chanlun_requires_membership: true,
        pro_features_gate_enabled: false,
        onboarding_paywall_enabled: false,
        membership_entry_visible: false,
        free_access_notice: "  限时全员免费体验  ",
      },
      updated_at: " 2026-12-20T00:00:00Z ",
    });

    expect(normalized.membership_paywall.macro_requires_membership).toBe(false);
    expect(normalized.membership_paywall.chanlun_requires_membership).toBe(true);
    expect(normalized.membership_paywall.free_access_notice).toBe("限时全员免费体验");
    expect(normalized.updated_at).toBe("2026-12-20T00:00:00Z");

    const fallback = normalizeRemoteAppConfig(null);
    expect(fallback.membership_paywall).toEqual(DEFAULT_MEMBERSHIP_PAYWALL);
    expect(fallback.updated_at).toBeNull();
  });
});

describe("isMembershipGrantActive 与 evaluateAccountVisibility（含 mini-review 审核态）", () => {
  const nowMs = Date.UTC(2026, 11, 24, 0, 0, 0);

  it("永久赠送（expires_at === null）与未过期赠送均判为有效，已过期判为无效", () => {
    expect(isMembershipGrantActive(null, nowMs)).toBe(false);
    expect(isMembershipGrantActive(undefined, nowMs)).toBe(false);
    expect(isMembershipGrantActive({ expires_at: null }, nowMs)).toBe(true);
    expect(
      isMembershipGrantActive({ expires_at: Math.floor(nowMs / 1000) + 3600 }, nowMs),
    ).toBe(true);
    expect(
      isMembershipGrantActive({ expires_at: Math.floor(nowMs / 1000) - 10 }, nowMs),
    ).toBe(false);
  });

  it("审核态 shouldRestrictFeatures=true 时一律隐藏权益卡、商业化引导、外链与公告", () => {
    const decision = evaluateAccountVisibility({
      shouldRestrictFeatures: true,
      paywall: {
        ...DEFAULT_MEMBERSHIP_PAYWALL,
        membership_entry_visible: true,
        free_access_notice: "限时开放",
      },
      membership: { expires_at: null },
      nowMs,
    });

    expect(decision.showMembershipSection).toBe(false);
    expect(decision.showCommercialGuidance).toBe(false);
    expect(decision.showExternalLinks).toBe(false);
    expect(decision.showFreeAccessNotice).toBe(false);
    expect(decision.hasActiveMembershipGrant).toBe(true);
  });

  it("过审态下按远程 paywall 开关与账号有效赠送权益展示", () => {
    const hiddenByRemote = evaluateAccountVisibility({
      shouldRestrictFeatures: false,
      paywall: {
        macro_requires_membership: false,
        chanlun_requires_membership: false,
        pro_features_gate_enabled: false,
        onboarding_paywall_enabled: false,
        membership_entry_visible: false,
        free_access_notice: "",
      },
      membership: null,
      nowMs,
    });
    expect(hiddenByRemote.showMembershipSection).toBe(false);
    expect(hiddenByRemote.showCommercialGuidance).toBe(true);
    expect(hiddenByRemote.showExternalLinks).toBe(true);

    // 即使远程关闭入口，已获赠有效权益的用户仍能看到自己的权益卡
    const grantedUser = evaluateAccountVisibility({
      shouldRestrictFeatures: false,
      paywall: {
        macro_requires_membership: false,
        chanlun_requires_membership: false,
        pro_features_gate_enabled: false,
        onboarding_paywall_enabled: false,
        membership_entry_visible: false,
        free_access_notice: "",
      },
      membership: { expires_at: null },
      nowMs,
    });
    expect(grantedUser.showMembershipSection).toBe(true);
    expect(grantedUser.hasActiveMembershipGrant).toBe(true);

    // 后台配置 free_access_notice 时显示公告与权益卡
    const withNotice = evaluateAccountVisibility({
      shouldRestrictFeatures: false,
      paywall: {
        macro_requires_membership: false,
        chanlun_requires_membership: false,
        pro_features_gate_enabled: false,
        onboarding_paywall_enabled: false,
        membership_entry_visible: false,
        free_access_notice: "早鸟期间全部工具免费体验",
      },
      membership: null,
      nowMs,
    });
    expect(withNotice.showMembershipSection).toBe(true);
    expect(withNotice.showFreeAccessNotice).toBe(true);
  });
});

describe("createAppConfigStore 缓存、静默刷新与审核态响应", () => {
  it("从缓存恢复配置，TTL 内复用，刷新失败保留上次有效快照", async () => {
    let clock = 1_000_000;
    const cached: RemoteAppConfig = {
      membership_paywall: {
        ...DEFAULT_MEMBERSHIP_PAYWALL,
        free_access_notice: "缓存公告",
      },
      updated_at: "2026-12-01T00:00:00Z",
    };
    const storage = createMemoryStorage({
      [APP_CONFIG_STORAGE_KEY]: JSON.stringify(cached),
    });

    const restricted = ref(true);
    let fetchCalls = 0;
    let shouldFail = false;

    const store = createAppConfigStore({
      storage,
      now: () => clock,
      miniReview: {
        shouldRestrictFeatures: computed(() => restricted.value),
        isReviewing: computed(() => restricted.value),
      },
      fetchConfig: async () => {
        fetchCalls += 1;
        if (shouldFail) {
          throw new Error("network down");
        }
        return {
          membership_paywall: {
            ...DEFAULT_MEMBERSHIP_PAYWALL,
            membership_entry_visible: true,
            free_access_notice: "远程新公告",
          },
          updated_at: "2026-12-24T00:00:00Z",
        };
      },
    });

    expect(store.freeAccessNotice.value).toBe("缓存公告");
    expect(store.isRestrictedByReview.value).toBe(true);
    expect(store.shouldShowMembershipCard({ expires_at: null })).toBe(false);
    expect(store.shouldShowFreeAccessNotice.value).toBe(false);

    // 首次拉取成功并落盘
    const ok = await store.refresh();
    expect(ok).toBe(true);
    expect(fetchCalls).toBe(1);
    expect(store.freeAccessNotice.value).toBe("远程新公告");

    // 缓存 TTL 内不重复请求
    clock += APP_CONFIG_CACHE_MS - 1_000;
    await store.refresh();
    expect(fetchCalls).toBe(1);

    // 切换为过审态后立即反映到显隐属性
    restricted.value = false;
    expect(store.canShowCommercialGuidance.value).toBe(true);
    expect(store.shouldShowFreeAccessNotice.value).toBe(true);
    expect(store.shouldShowMembershipCard(null)).toBe(true);

    // 过期后刷新失败：静默返回 false 并保留上次有效快照
    clock += 2_000;
    shouldFail = true;
    const failedOk = await store.refresh();
    expect(failedOk).toBe(false);
    expect(fetchCalls).toBe(2);
    expect(store.freeAccessNotice.value).toBe("远程新公告");
  });
});

describe("events 匿名埋点与稳定 install_id", () => {
  it("首次生成合法 UUID v4 并持久化复用，非法旧值自动重置", () => {
    const storage = createMemoryStorage();
    const id1 = getOrCreateInstallId(storage);
    const id2 = getOrCreateInstallId(storage);
    expect(id1).toBe(id2);
    expect(id1).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);

    storage.setItem(EVENT_INSTALL_ID_STORAGE_KEY, "not-a-uuid");
    const regenerated = getOrCreateInstallId(storage);
    expect(regenerated).not.toBe("not-a-uuid");
    expect(regenerated).toMatch(/^[0-9a-f-]{36}$/);
    expect(generateUuidV4()).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("上报自动携带稳定 install_id、清洗 props 并在网络失败时静默返回 false", async () => {
    const storage = createMemoryStorage();
    const sent: ProductEventPayload[] = [];
    let rejectNext = false;

    const tracker = createEventTracker({
      storage,
      defaultPlatform: "mini",
      defaultAppVersion: "0.1.0",
      defaultLanguage: "zh-Hans",
      send: async (payload) => {
        if (rejectNext) {
          throw new Error("timeout");
        }
        sent.push(payload);
        return { accepted: true };
      },
    });

    const ok = await tracker.track({
      event: "app_open",
      props: {
        valid_key: "hello",
        "Bad-Key": "should-be-dropped",
      },
    });
    expect(ok).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0].install_id).toBe(tracker.getInstallId());
    expect(sent[0].platform).toBe("mini");
    expect(sent[0].props).toEqual({ valid_key: "hello" });

    rejectNext = true;
    await expect(tracker.track({ event: "app_open" })).resolves.toBe(false);
  });
});
