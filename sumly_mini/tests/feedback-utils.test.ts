import { describe, expect, it } from "bun:test";
import { buildMyFeedbacksUrl } from "../src/api/feedback";
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_MAX_ATTACHMENTS,
  FEEDBACK_MAX_CONTACT_LENGTH,
  FEEDBACK_MAX_CONTENT_LENGTH,
  buildDiagnosticContext,
  clampFeedbackContact,
  clampFeedbackContent,
  formatFeedbackTime,
  getFeedbackCategoryLabel,
  getFeedbackStatusMeta,
  getOrCreateFeedbackDeviceHash,
  resolveAttachmentImageUrl,
  validateFeedbackForm,
  type FeedbackStorageLike,
} from "../src/utils/feedback";

function createMemoryStorage(initial: Record<string, string> = {}): FeedbackStorageLike {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

describe("feedback 表单校验与文案映射", () => {
  it("提供 4 个标准分类并正确映射状态标签", () => {
    expect(FEEDBACK_CATEGORIES.map((item) => item.value)).toEqual([
      "suggestion",
      "bug",
      "data",
      "other",
    ]);
    expect(getFeedbackCategoryLabel("suggestion")).toBe("功能建议");
    expect(getFeedbackCategoryLabel("bug")).toBe("问题报错");
    expect(getFeedbackCategoryLabel("data")).toBe("数据核对");
    expect(getFeedbackCategoryLabel("other")).toBe("其他");
    expect(getFeedbackCategoryLabel("unknown")).toBe("其他");

    expect(getFeedbackStatusMeta("new")).toEqual({
      value: "new",
      label: "待处理",
      tone: "pending",
    });
    expect(getFeedbackStatusMeta("in_progress").label).toBe("处理中");
    expect(getFeedbackStatusMeta("resolved").label).toBe("已解决");
    expect(getFeedbackStatusMeta("archived").label).toBe("已归档");
  });

  it("校验正文最小/最大长度、联系方式长度与附件上限", () => {
    const shortResult = validateFeedbackForm({
      content: "  你好  ",
      contact: "",
      attachmentCount: 0,
    });
    expect(shortResult.valid).toBe(false);
    expect(shortResult.code).toBe("too_short");
    expect(shortResult.remaining).toBe(3);

    const longResult = validateFeedbackForm({
      content: "a".repeat(FEEDBACK_MAX_CONTENT_LENGTH + 2),
      contact: "",
      attachmentCount: 0,
    });
    expect(longResult.valid).toBe(false);
    expect(longResult.code).toBe("too_long");
    expect(longResult.excess).toBe(2);

    const longContact = validateFeedbackForm({
      content: "希望增加克重导出",
      contact: "x".repeat(FEEDBACK_MAX_CONTACT_LENGTH + 1),
      attachmentCount: 0,
    });
    expect(longContact.valid).toBe(false);
    expect(longContact.code).toBe("contact_too_long");

    const tooManyAttachments = validateFeedbackForm({
      content: "希望增加克重导出",
      contact: "wx_123",
      attachmentCount: FEEDBACK_MAX_ATTACHMENTS + 1,
    });
    expect(tooManyAttachments.valid).toBe(false);
    expect(tooManyAttachments.code).toBe("too_many_attachments");

    const ok = validateFeedbackForm({
      content: "行情图很清晰，希望增加周线切换",
      contact: "user@example.com",
      attachmentCount: 3,
    });
    expect(ok.valid).toBe(true);
    expect(ok.code).toBe("valid");

    expect(clampFeedbackContent("a".repeat(FEEDBACK_MAX_CONTENT_LENGTH + 5)).length).toBe(
      FEEDBACK_MAX_CONTENT_LENGTH,
    );
    expect(clampFeedbackContact("b".repeat(FEEDBACK_MAX_CONTACT_LENGTH + 5)).length).toBe(
      FEEDBACK_MAX_CONTACT_LENGTH,
    );
  });
});

describe("feedback device_hash、排障上下文、URL 与时间格式化", () => {
  it("持久化稳定 device_hash（8..128 字符）", () => {
    const storage = createMemoryStorage();
    const first = getOrCreateFeedbackDeviceHash(storage);
    const second = getOrCreateFeedbackDeviceHash(storage);
    expect(first).toBe(second);
    expect(first.length).toBeGreaterThanOrEqual(8);
    expect(first.length).toBeLessThanOrEqual(128);
  });

  it("排障上下文仅含设备/版本/口径/同步状态，不包含任何持仓隐私字段", () => {
    const ctx = buildDiagnosticContext({
      marketBasis: "domestic",
      cloudSyncEnabled: true,
      appVersion: "0.1.0",
      buildNumber: "100",
      systemInfo: {
        system: "iOS 18.2",
        version: "8.0.55",
        model: "iPhone 16 Pro",
      },
    });
    expect(ctx.summaryLine).toBe("v0.1.0 (100) · iOS 18.2 · WeChat 8.0.55 · iPhone 16 Pro");
    expect(ctx.marketMode).toBe("domestic");
    expect(ctx.marketModeLabel).toContain("Au99.99");
    expect(ctx.accountModeLabel).toBe("已登录云同步");
    expect("grams" in ctx).toBe(false);
    expect("records" in ctx).toBe(false);
  });

  it("拼装 /feedback/mine 查询参数并解析相对与绝对附件 URL", () => {
    expect(buildMyFeedbacksUrl("dev-hash-123456", 20)).toBe(
      "/feedback/mine?device_hash=dev-hash-123456&limit=20",
    );
    expect(buildMyFeedbacksUrl("", 999)).toBe("/feedback/mine?limit=50");

    expect(
      resolveAttachmentImageUrl(
        "/api/v1/app/feedback/attachments/20261224/abc.jpg",
        "https://oryjk.cn/sumly/api/v1/app",
      ),
    ).toBe("https://oryjk.cn/sumly/api/v1/app/feedback/attachments/20261224/abc.jpg");
    expect(
      resolveAttachmentImageUrl(
        "https://cdn.example.com/feedback/abc.png",
        "https://oryjk.cn/sumly/api/v1/app",
      ),
    ).toBe("https://cdn.example.com/feedback/abc.png");
  });

  it("当年时间省略年份，跨年时间保留年份", () => {
    const now = new Date(2026, 11, 24, 12, 0, 0);
    const sameYearIso = new Date(2026, 10, 5, 9, 8, 0).toISOString();
    const prevYearIso = new Date(2025, 2, 14, 16, 45, 0).toISOString();

    expect(formatFeedbackTime(sameYearIso, now)).toBe("11-05 09:08");
    expect(formatFeedbackTime(prevYearIso, now)).toBe("2025-03-14 16:45");
    expect(formatFeedbackTime("", now)).toBe("");
    expect(formatFeedbackTime("invalid-date", now)).toBe("");
  });
});
