/**
 * 账户页与设置页纯展示逻辑：攒金档案汇总、里程碑档位、云同步徽章、账号权益格式化与版本号展示。
 *
 * 与 sumly_ios AccountProfilePresentation.swift 及 MembershipModels.swift 对齐，
 * 无副作用且独立可测。
 */
import type { SyncStatus } from "@/stores/holdingsSync";
import type { AuthProvider, AuthUser, UserMembershipGrant } from "@/types/auth";
import type { MembershipPaywallConfig } from "@/types/config";
import type { HoldingRecord } from "@/types/holdings";

export interface GoldMilestone {
  id: string;
  targetGrams: number;
  title: string;
}

export const GOLD_MILESTONE_LADDER: readonly GoldMilestone[] = [
  { id: "1g", targetGrams: 1, title: "首克 1g" },
  { id: "10g", targetGrams: 10, title: "10g 初成" },
  { id: "50g", targetGrams: 50, title: "50g 筑底" },
  { id: "100g", targetGrams: 100, title: "100g 小金砖" },
  { id: "500g", targetGrams: 500, title: "500g 金库" },
  { id: "1kg", targetGrams: 1000, title: "1kg 典藏" },
];

export interface GoldProfileSummary {
  activeGrams: number;
  activeCount: number;
  companionDays: number;
  milestoneTitle: string;
  hasUnlockedMilestone: boolean;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function localStartOfDayMs(timestampMs: number): number {
  const date = new Date(timestampMs);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** 汇总当前工作区的个人攒金档案（有效克重、持仓笔数、陪伴天数、里程碑称号）。 */
export function computeGoldProfileSummary(
  records: readonly Pick<HoldingRecord, "grams" | "timestamp" | "disposition">[],
  nowMs: number = Date.now(),
): GoldProfileSummary {
  const validRecords = records.filter(
    (record) => Number.isFinite(record.grams) && record.grams > 0,
  );
  const activeRecords = validRecords.filter((record) => record.disposition === "holding");

  const activeGrams = activeRecords.reduce((sum, record) => sum + record.grams, 0);
  const activeCount = activeRecords.length;

  const todayStart = localStartOfDayMs(nowMs);
  let earliestDay: number | null = null;
  for (const record of validRecords) {
    if (!Number.isFinite(record.timestamp)) continue;
    const recordDay = localStartOfDayMs(record.timestamp);
    if (recordDay > todayStart) continue;
    if (earliestDay === null || recordDay < earliestDay) {
      earliestDay = recordDay;
    }
  }

  const companionDays =
    earliestDay === null
      ? 0
      : Math.max(1, Math.round((todayStart - earliestDay) / MS_PER_DAY) + 1);

  let unlockedMilestone: GoldMilestone | null = null;
  for (const step of GOLD_MILESTONE_LADDER) {
    if (activeGrams >= step.targetGrams) {
      unlockedMilestone = step;
    }
  }

  const milestoneTitle = unlockedMilestone
    ? unlockedMilestone.title
    : activeGrams > 0
      ? "蓄力首克"
      : "待启首克";

  return {
    activeGrams,
    activeCount,
    companionDays,
    milestoneTitle,
    hasUnlockedMilestone: unlockedMilestone !== null,
  };
}

/** 格式化克重展示（保留两位小数，隐私遮罩时返回占位符）。 */
export function formatProfileGrams(grams: number, hideAmounts: boolean): string {
  if (hideAmounts) return "•••• g";
  const safe = Number.isFinite(grams) && grams > 0 ? grams : 0;
  const fixed = safe.toFixed(2).replace(/\.?0+$/, "");
  return `${fixed || "0"} g`;
}

export function formatProfileCount(count: number, hideAmounts: boolean): string {
  if (hideAmounts) return "••••";
  return `${Math.max(0, Math.floor(count))} 笔`;
}

export function formatCompanionDays(days: number): string {
  return `${Math.max(0, Math.floor(days))} 天`;
}

/** 提取昵称首字作为暗金头像徽章字符。 */
export function accountMonogram(nickname: string | null | undefined): string {
  const trimmed = (nickname ?? "").trim();
  if (!trimmed) return "金";
  return Array.from(trimmed)[0].toUpperCase();
}

export function providerBadgeLabel(provider: AuthProvider | string | undefined): string {
  switch (provider) {
    case "wechat":
      return "微信登录";
    case "phone":
      return "手机登录";
    case "email":
      return "邮箱登录";
    default:
      return "已登录";
  }
}

export function formatMaskedAccountIdentifier(user: AuthUser): string {
  if (user.phone_number && user.phone_number.trim()) {
    const raw = user.phone_number.trim();
    if (raw.length >= 7) {
      return `${raw.slice(0, 3)}****${raw.slice(-4)}`;
    }
    return raw;
  }
  if (user.email && user.email.trim()) {
    const raw = user.email.trim();
    const at = raw.indexOf("@");
    if (at > 2) {
      return `${raw.slice(0, 2)}***${raw.slice(at)}`;
    }
    if (at > 0) {
      return `${raw[0]}***${raw.slice(at)}`;
    }
    return raw;
  }
  return `ID ${user.id}`;
}

export type CloudBadgeTone = "guest" | "synced" | "syncing" | "pending" | "failed" | "conflict";

export interface AccountCloudBadge {
  tone: CloudBadgeTone;
  title: string;
  detail: string;
  guestImportHint: string | null;
  conflictBadgeText: string | null;
  settingsAttention: { text: string; urgent: boolean } | null;
  iconAction: "none" | "sync" | "openSettings";
}

export function resolveAccountCloudBadge(input: {
  isLoggedIn: boolean;
  syncStatus: SyncStatus;
  pendingSync: boolean;
  conflictCount: number;
  guestRecordCount: number;
  lastError?: string | null;
}): AccountCloudBadge {
  const safeGuestCount = Math.max(0, Math.floor(input.guestRecordCount));
  if (!input.isLoggedIn) {
    return {
      tone: "guest",
      title: "本机游客模式",
      detail: "游客记录仅保存在当前设备，登录后可随时导入账户。",
      guestImportHint: null,
      conflictBadgeText: null,
      settingsAttention: null,
      iconAction: "none",
    };
  }

  const safeConflicts = Math.max(0, Math.floor(input.conflictCount));
  const guestImportHint = safeGuestCount > 0 ? `可导入 ${safeGuestCount} 条游客记录` : null;
  const settingsAttention =
    safeConflicts > 0
      ? { text: `${safeConflicts} 条冲突`, urgent: true }
      : safeGuestCount > 0
        ? { text: `可导入 ${safeGuestCount} 条`, urgent: false }
        : null;

  if (input.syncStatus === "syncing") {
    return {
      tone: "syncing",
      title: "同步中…",
      detail: "正在同步云端持仓与账本…",
      guestImportHint,
      conflictBadgeText: null,
      settingsAttention,
      iconAction: "none",
    };
  }

  if (input.syncStatus === "conflict" || safeConflicts > 0) {
    return {
      tone: "conflict",
      title: `有 ${safeConflicts || 1} 条冲突`,
      detail: "多设备修改冲突，请前往设置选择保留版本。",
      guestImportHint,
      conflictBadgeText: safeConflicts > 9 ? "9+" : String(safeConflicts || 1),
      settingsAttention: settingsAttention ?? { text: "待处理冲突", urgent: true },
      iconAction: "openSettings",
    };
  }

  if (input.syncStatus === "error") {
    return {
      tone: "failed",
      title: "同步待重试",
      detail: input.lastError?.trim() || "上次云同步未完成，点击重试。",
      guestImportHint,
      conflictBadgeText: null,
      settingsAttention,
      iconAction: "sync",
    };
  }

  if (input.pendingSync) {
    return {
      tone: "pending",
      title: "待同步更改",
      detail: "本地有未推送改动，轻点同步到云端。",
      guestImportHint,
      conflictBadgeText: null,
      settingsAttention,
      iconAction: "sync",
    };
  }

  return {
    tone: "synced",
    title: "云端已同步",
    detail: "已开启云同步，离线记录随时自动保存。",
    guestImportHint,
    conflictBadgeText: null,
    settingsAttention,
    iconAction: "sync",
  };
}

export interface MembershipEntitlementPresentation {
  isActive: boolean;
  isPermanent: boolean;
  title: string;
  badgeText: string;
  subtitle: string;
  expiryText: string | null;
  noticeText: string | null;
}

/** 格式化到期 Unix 秒为中文日期（如 2027年11月22日）。 */
export function formatMembershipExpiryDate(expiresAtSeconds: number): string {
  const date = new Date(expiresAtSeconds * 1000);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}

/**
 * 格式化账号赠送权益（AuthUser.membership）展示模型。
 *
 * 合规约束：不展示 Apple IAP / 微信虚拟支付入口，仅如实呈现账号赠送权益与远程公开说明。
 */
export function formatAccountMembership(
  membership: UserMembershipGrant | null | undefined,
  options: {
    paywall?: MembershipPaywallConfig;
    isLoggedIn?: boolean;
    nowMs?: number;
  } = {},
): MembershipEntitlementPresentation {
  const nowMs = options.nowMs ?? Date.now();
  const notice = options.paywall?.free_access_notice?.trim() || null;

  if (membership) {
    if (membership.expires_at === null) {
      return {
        isActive: true,
        isPermanent: true,
        title: "记金权益",
        badgeText: "永久有效",
        subtitle: "账号赠送权益 · 永久有效",
        expiryText: "永久有效",
        noticeText: notice,
      };
    }
    if (
      typeof membership.expires_at === "number" &&
      Number.isFinite(membership.expires_at) &&
      membership.expires_at * 1000 > nowMs
    ) {
      const dateText = formatMembershipExpiryDate(membership.expires_at);
      return {
        isActive: true,
        isPermanent: false,
        title: "记金权益",
        badgeText: "已生效",
        subtitle: dateText ? `账号赠送权益 · 有效期至 ${dateText}` : "账号赠送权益已生效",
        expiryText: dateText || null,
        noticeText: notice,
      };
    }
  }

  return {
    isActive: false,
    isPermanent: false,
    title: "账号权益",
    badgeText: notice ? "限时开放" : "标准版",
    subtitle:
      notice ??
      (options.isLoggedIn
        ? "当前为标准账号，已支持跨设备持仓同步与行情工具"
        : "登录账号即可同步云端持仓与已有赠送权益"),
    expiryText: null,
    noticeText: notice,
  };
}

export function formatMiniAppVersion(
  version: string,
  buildCode?: string,
  includeBuild = false,
): string {
  const cleanVersion = version.trim();
  const cleanBuild = buildCode?.trim() ?? "";
  if (!cleanVersion) {
    return includeBuild && cleanBuild ? `记金 (${cleanBuild})` : "记金";
  }
  if (includeBuild && cleanBuild) {
    return `记金 v${cleanVersion} (${cleanBuild})`;
  }
  return `记金 v${cleanVersion}`;
}
