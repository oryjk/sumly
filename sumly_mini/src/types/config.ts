/**
 * 远程应用配置与匿名埋点类型定义（对齐 /api/v1/app/config 与 /api/v1/app/events）。
 */

export interface MembershipPaywallConfig {
  macro_requires_membership: boolean;
  chanlun_requires_membership: boolean;
  pro_features_gate_enabled: boolean;
  onboarding_paywall_enabled: boolean;
  membership_entry_visible: boolean;
  free_access_notice: string;
}

export interface RemoteAppConfig {
  membership_paywall: MembershipPaywallConfig;
  updated_at?: string | null;
}

export interface ProductEventPayload {
  install_id: string;
  event: string;
  platform: string;
  app_version?: string;
  language?: string;
  props?: Record<string, string>;
}
