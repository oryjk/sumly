/**
 * 远程公开应用配置接口（GET /api/v1/app/config）。
 */
import type { MembershipPaywallConfig, RemoteAppConfig } from "@/types/config";
import { requestApi } from "@/utils/request";

export const DEFAULT_MEMBERSHIP_PAYWALL: MembershipPaywallConfig = {
  macro_requires_membership: true,
  chanlun_requires_membership: false,
  pro_features_gate_enabled: true,
  onboarding_paywall_enabled: true,
  membership_entry_visible: true,
  free_access_notice: "",
};

export const DEFAULT_REMOTE_APP_CONFIG: RemoteAppConfig = {
  membership_paywall: { ...DEFAULT_MEMBERSHIP_PAYWALL },
  updated_at: null,
};

function readBool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function readTrimmedString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** 规范化后端或本地缓存返回的远程配置，缺失字段回退至安全默认值。 */
export function normalizeRemoteAppConfig(
  raw: Partial<RemoteAppConfig> | null | undefined,
): RemoteAppConfig {
  const paywall = raw?.membership_paywall;
  return {
    membership_paywall: {
      macro_requires_membership: readBool(
        paywall?.macro_requires_membership,
        DEFAULT_MEMBERSHIP_PAYWALL.macro_requires_membership,
      ),
      chanlun_requires_membership: readBool(
        paywall?.chanlun_requires_membership,
        DEFAULT_MEMBERSHIP_PAYWALL.chanlun_requires_membership,
      ),
      pro_features_gate_enabled: readBool(
        paywall?.pro_features_gate_enabled,
        DEFAULT_MEMBERSHIP_PAYWALL.pro_features_gate_enabled,
      ),
      onboarding_paywall_enabled: readBool(
        paywall?.onboarding_paywall_enabled,
        DEFAULT_MEMBERSHIP_PAYWALL.onboarding_paywall_enabled,
      ),
      membership_entry_visible: readBool(
        paywall?.membership_entry_visible,
        DEFAULT_MEMBERSHIP_PAYWALL.membership_entry_visible,
      ),
      free_access_notice: readTrimmedString(paywall?.free_access_notice),
    },
    updated_at:
      typeof raw?.updated_at === "string" && raw.updated_at.trim()
        ? raw.updated_at.trim()
        : null,
  };
}

/** 拉取公开远程应用配置（静默网络异常，不打断前台交互）。 */
export async function getAppConfig(): Promise<RemoteAppConfig> {
  const data = await requestApi<RemoteAppConfig>({
    url: "/config",
    method: "GET",
    silentNetworkError: true,
  });
  return normalizeRemoteAppConfig(data);
}
