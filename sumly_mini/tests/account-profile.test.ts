import { describe, expect, it } from "bun:test";
import {
  accountMonogram,
  computeGoldProfileSummary,
  formatAccountMembership,
  formatCompanionDays,
  formatMaskedAccountIdentifier,
  formatMembershipExpiryDate,
  formatMiniAppVersion,
  formatProfileCount,
  formatProfileGrams,
  providerBadgeLabel,
  resolveAccountCloudBadge,
} from "../src/pages/user/helpers";
import type { AuthUser } from "../src/types/auth";

describe("computeGoldProfileSummary 与攒金档案格式化", () => {
  it("空持仓时返回 0 克、0 笔、0 天与待启首克", () => {
    const summary = computeGoldProfileSummary([], Date.UTC(2026, 11, 24));
    expect(summary.activeGrams).toBe(0);
    expect(summary.activeCount).toBe(0);
    expect(summary.companionDays).toBe(0);
    expect(summary.milestoneTitle).toBe("待启首克");
    expect(summary.hasUnlockedMilestone).toBe(false);
  });

  it("仅累计 holding 状态的克重与笔数，陪伴天数计入所有有效历史购入", () => {
    const day0 = new Date(2026, 11, 1, 10, 0, 0).getTime();
    const day10 = new Date(2026, 11, 11, 15, 30, 0).getTime();
    const now = new Date(2026, 11, 24, 9, 0, 0).getTime();

    const summary = computeGoldProfileSummary(
      [
        { grams: 5, timestamp: day0, disposition: "sold" },
        { grams: 12.5, timestamp: day10, disposition: "holding" },
        { grams: 40, timestamp: day10, disposition: "holding" },
        { grams: 0, timestamp: day0, disposition: "holding" },
      ],
      now,
    );

    expect(summary.activeGrams).toBeCloseTo(52.5, 6);
    expect(summary.activeCount).toBe(2);
    expect(summary.companionDays).toBe(24);
    expect(summary.milestoneTitle).toBe("50g 筑底");
    expect(summary.hasUnlockedMilestone).toBe(true);
  });

  it("隐私遮罩隐藏克重与笔数，陪伴天数保持可见", () => {
    expect(formatProfileGrams(12.5, false)).toBe("12.5 g");
    expect(formatProfileGrams(12.5, true)).toBe("•••• g");
    expect(formatProfileCount(3, false)).toBe("3 笔");
    expect(formatProfileCount(3, true)).toBe("••••");
    expect(formatCompanionDays(18)).toBe("18 天");
  });
});

describe("formatAccountMembership 账号权益格式化", () => {
  const nowMs = Date.UTC(2026, 11, 24, 0, 0, 0);

  it("expires_at === null 展示永久有效", () => {
    const result = formatAccountMembership({ expires_at: null }, { isLoggedIn: true, nowMs });
    expect(result.isActive).toBe(true);
    expect(result.isPermanent).toBe(true);
    expect(result.badgeText).toBe("永久有效");
    expect(result.subtitle).toContain("永久有效");
    expect(result.expiryText).toBe("永久有效");
  });

  it("未过期的时间戳展示格式化到期日", () => {
    const expiresAt = Math.floor(new Date(2027, 10, 22, 12, 0, 0).getTime() / 1000);
    expect(formatMembershipExpiryDate(expiresAt)).toBe("2027年11月22日");

    const result = formatAccountMembership({ expires_at: expiresAt }, { isLoggedIn: true, nowMs });
    expect(result.isActive).toBe(true);
    expect(result.isPermanent).toBe(false);
    expect(result.badgeText).toBe("已生效");
    expect(result.subtitle).toBe("账号赠送权益 · 有效期至 2027年11月22日");
    expect(result.expiryText).toBe("2027年11月22日");
  });

  it("已过期或无赠送权益时回退标准版或远程公告文案，不含支付引导", () => {
    const expiredAt = Math.floor(nowMs / 1000) - 60;
    const expired = formatAccountMembership({ expires_at: expiredAt }, { isLoggedIn: true, nowMs });
    expect(expired.isActive).toBe(false);
    expect(expired.badgeText).toBe("标准版");

    const withNotice = formatAccountMembership(null, {
      isLoggedIn: false,
      nowMs,
      paywall: {
        macro_requires_membership: false,
        chanlun_requires_membership: false,
        pro_features_gate_enabled: false,
        onboarding_paywall_enabled: false,
        membership_entry_visible: true,
        free_access_notice: "当前版本全部功能免费开放",
      },
    });
    expect(withNotice.isActive).toBe(false);
    expect(withNotice.badgeText).toBe("限时开放");
    expect(withNotice.subtitle).toBe("当前版本全部功能免费开放");
  });
});

describe("账户徽章与云同步状态映射", () => {
  it("正确映射登录方式徽章、首字头像与脱敏账号标识", () => {
    expect(providerBadgeLabel("wechat")).toBe("微信登录");
    expect(providerBadgeLabel("phone")).toBe("手机登录");
    expect(providerBadgeLabel("email")).toBe("邮箱登录");
    expect(accountMonogram("  alice ")).toBe("A");
    expect(accountMonogram("")).toBe("金");

    const phoneUser: AuthUser = {
      id: 42,
      nickname: "小明",
      avatar_url: null,
      real_name: null,
      phone_number: "13812345678",
      email: null,
      status: "active",
      provider: "phone",
    };
    expect(formatMaskedAccountIdentifier(phoneUser)).toBe("138****5678");

    const emailUser: AuthUser = {
      ...phoneUser,
      phone_number: null,
      email: "goldlover@example.com",
      provider: "email",
    };
    expect(formatMaskedAccountIdentifier(emailUser)).toBe("go***@example.com");

    expect(formatMiniAppVersion("0.1.0", "100", false)).toBe("记金 v0.1.0");
    expect(formatMiniAppVersion("0.1.0", "100", true)).toBe("记金 v0.1.0 (100)");
  });

  it("冲突时给出紧急角标与跳转设置动作，有游客记录时提示导入", () => {
    const conflictBadge = resolveAccountCloudBadge({
      isLoggedIn: true,
      syncStatus: "conflict",
      pendingSync: true,
      conflictCount: 2,
      guestRecordCount: 3,
    });
    expect(conflictBadge.tone).toBe("conflict");
    expect(conflictBadge.conflictBadgeText).toBe("2");
    expect(conflictBadge.iconAction).toBe("openSettings");
    expect(conflictBadge.settingsAttention).toEqual({ text: "2 条冲突", urgent: true });
    expect(conflictBadge.guestImportHint).toBe("可导入 3 条游客记录");

    const syncedBadge = resolveAccountCloudBadge({
      isLoggedIn: true,
      syncStatus: "idle",
      pendingSync: false,
      conflictCount: 0,
      guestRecordCount: 0,
    });
    expect(syncedBadge.tone).toBe("synced");
    expect(syncedBadge.iconAction).toBe("sync");
    expect(syncedBadge.settingsAttention).toBeNull();
  });
});
