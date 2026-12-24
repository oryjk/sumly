/**
 * 意见反馈工具模块：分类/状态元数据、表单校验、稳定 device_hash、无隐私排障上下文与附件 URL 解析。
 *
 * 隐私红线：排障上下文严禁包含任何持仓克重、金额、账本内容或用户凭据。
 */
import { storageKeyForBuild } from "@/config/preview";
import { API_BASE_URL } from "@/config/apiBase";
import {
  MINI_PROGRAM_VERSION,
  MINI_PROGRAM_VERSION_CODE,
} from "@/config/generatedMiniProgramVersion";
import type { FeedbackCategory, FeedbackStatus } from "@/types/feedback";
import type { MarketBasis } from "@/types/market";

export const FEEDBACK_MIN_CONTENT_LENGTH = 5;
export const FEEDBACK_MAX_CONTENT_LENGTH = 1000;
export const FEEDBACK_MAX_CONTACT_LENGTH = 120;
export const FEEDBACK_MAX_ATTACHMENTS = 3;
export const FEEDBACK_MAX_ATTACHMENT_BYTES = 3 * 1024 * 1024;
export const FEEDBACK_DEVICE_HASH_KEY = storageKeyForBuild("sumly:feedback:device_hash:v1");

export interface FeedbackCategoryOption {
  value: FeedbackCategory;
  label: string;
  shortTag: string;
  placeholder: string;
}

export const FEEDBACK_CATEGORIES: readonly FeedbackCategoryOption[] = [
  {
    value: "suggestion",
    label: "功能建议",
    shortTag: "建议",
    placeholder: "说说您希望增加的新功能、交互优化或使用场景…",
  },
  {
    value: "bug",
    label: "问题报错",
    shortTag: "报错",
    placeholder: "请描述遇到的问题、出现页面和复现步骤，附截图更有助于排查…",
  },
  {
    value: "data",
    label: "数据核对",
    shortTag: "数据",
    placeholder: "请说明行情报价、涨跌幅或单位换算中的疑问（无需填写您的持仓金额）…",
  },
  {
    value: "other",
    label: "其他",
    shortTag: "其他",
    placeholder: "欢迎留下任何关于记金的想法、使用体验或疑问…",
  },
];

export type FeedbackStatusTone = "pending" | "progress" | "resolved" | "archived";

export interface FeedbackStatusMeta {
  value: FeedbackStatus;
  label: string;
  tone: FeedbackStatusTone;
}

const STATUS_MAP: Record<FeedbackStatus, FeedbackStatusMeta> = {
  new: { value: "new", label: "待处理", tone: "pending" },
  in_progress: { value: "in_progress", label: "处理中", tone: "progress" },
  resolved: { value: "resolved", label: "已解决", tone: "resolved" },
  archived: { value: "archived", label: "已归档", tone: "archived" },
};

export function getFeedbackCategoryOption(category: string): FeedbackCategoryOption {
  return (
    FEEDBACK_CATEGORIES.find((item) => item.value === category) ??
    FEEDBACK_CATEGORIES[FEEDBACK_CATEGORIES.length - 1]
  );
}

export function getFeedbackCategoryLabel(category: string): string {
  return getFeedbackCategoryOption(category).label;
}

export function getFeedbackCategoryPlaceholder(category: FeedbackCategory): string {
  return getFeedbackCategoryOption(category).placeholder;
}

export function getFeedbackStatusMeta(status: string): FeedbackStatusMeta {
  if (status in STATUS_MAP) {
    return STATUS_MAP[status as FeedbackStatus];
  }
  return STATUS_MAP.new;
}

export type FeedbackValidationCode =
  | "valid"
  | "too_short"
  | "too_long"
  | "contact_too_long"
  | "too_many_attachments";

export interface FeedbackValidationResult {
  valid: boolean;
  code: FeedbackValidationCode;
  remaining?: number;
  excess?: number;
  message: string;
}

export function clampFeedbackContent(raw: string): string {
  return raw.length > FEEDBACK_MAX_CONTENT_LENGTH
    ? raw.slice(0, FEEDBACK_MAX_CONTENT_LENGTH)
    : raw;
}

export function clampFeedbackContact(raw: string): string {
  return raw.length > FEEDBACK_MAX_CONTACT_LENGTH
    ? raw.slice(0, FEEDBACK_MAX_CONTACT_LENGTH)
    : raw;
}

export function validateFeedbackForm(input: {
  content: string;
  contact: string;
  attachmentCount: number;
}): FeedbackValidationResult {
  const trimmedContent = input.content.trim();
  if (trimmedContent.length < FEEDBACK_MIN_CONTENT_LENGTH) {
    const remaining = FEEDBACK_MIN_CONTENT_LENGTH - trimmedContent.length;
    return {
      valid: false,
      code: "too_short",
      remaining,
      message:
        trimmedContent.length === 0
          ? `至少输入 ${FEEDBACK_MIN_CONTENT_LENGTH} 个字`
          : `还需输入 ${remaining} 个字`,
    };
  }
  if (trimmedContent.length > FEEDBACK_MAX_CONTENT_LENGTH) {
    const excess = trimmedContent.length - FEEDBACK_MAX_CONTENT_LENGTH;
    return {
      valid: false,
      code: "too_long",
      excess,
      message: `已超出 ${excess} 字，请精简描述`,
    };
  }
  const trimmedContact = input.contact.trim();
  if (trimmedContact.length > FEEDBACK_MAX_CONTACT_LENGTH) {
    const excess = trimmedContact.length - FEEDBACK_MAX_CONTACT_LENGTH;
    return {
      valid: false,
      code: "contact_too_long",
      excess,
      message: `联系方式不能超过 ${FEEDBACK_MAX_CONTACT_LENGTH} 字`,
    };
  }
  if (input.attachmentCount > FEEDBACK_MAX_ATTACHMENTS) {
    return {
      valid: false,
      code: "too_many_attachments",
      message: `最多上传 ${FEEDBACK_MAX_ATTACHMENTS} 张截图`,
    };
  }
  return {
    valid: true,
    code: "valid",
    message: "已满足提交要求",
  };
}

export interface FeedbackStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function createUniFeedbackStorage(): FeedbackStorageLike {
  return {
    getItem(key: string): string | null {
      try {
        const raw = uni.getStorageSync(key);
        return typeof raw === "string" && raw.trim() ? raw.trim() : null;
      } catch {
        return null;
      }
    },
    setItem(key: string, value: string): void {
      try {
        uni.setStorageSync(key, value);
      } catch {
        // 忽略存储写入失败
      }
    },
  };
}

function generateDeviceHashId(): string {
  const bytes = new Uint8Array(16);
  const cryptoObj = typeof globalThis !== "undefined" ? globalThis.crypto : undefined;
  if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
    cryptoObj.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"));
  return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10, 16).join("")}`;
}

/**
 * 返回当前设备稳定的匿名反馈 device_hash（8..128 字符，不随登录/退出重置）。
 */
export function getOrCreateFeedbackDeviceHash(
  storage: FeedbackStorageLike = createUniFeedbackStorage(),
  key: string = FEEDBACK_DEVICE_HASH_KEY,
): string {
  const existing = storage.getItem(key)?.trim() ?? "";
  if (existing.length >= 8 && existing.length <= 128) {
    return existing;
  }
  const generated = generateDeviceHashId();
  storage.setItem(key, generated);
  return generated;
}

export interface FeedbackSystemInfoSnapshot {
  system?: string;
  platform?: string;
  model?: string;
  version?: string;
}

export interface FeedbackDiagnosticContext {
  appVersion: string;
  buildNumber: string;
  runtimeVersion: string;
  deviceModel: string;
  marketMode: MarketBasis;
  cloudSyncEnabled: boolean;
  summaryLine: string;
  marketModeLabel: string;
  accountModeLabel: string;
}

function readSafeSystemInfo(): FeedbackSystemInfoSnapshot {
  try {
    if (typeof uni !== "undefined" && typeof uni.getSystemInfoSync === "function") {
      const info = uni.getSystemInfoSync();
      return {
        system: typeof info?.system === "string" ? info.system : "",
        platform: typeof info?.platform === "string" ? info.platform : "",
        model: typeof info?.model === "string" ? info.model : "",
        version: typeof info?.version === "string" ? info.version : "",
      };
    }
  } catch {
    // 非运行时环境（如单测）安全回退
  }
  return {};
}

function clampMeta(value: string, maxLen = 64): string {
  return value.trim().slice(0, maxLen);
}

/** 构造透明无隐私的排障环境摘要（绝不采集任何持仓、克重、金额或个人身份数据）。 */
export function buildDiagnosticContext(input: {
  marketBasis: MarketBasis;
  cloudSyncEnabled: boolean;
  systemInfo?: FeedbackSystemInfoSnapshot;
  appVersion?: string;
  buildNumber?: string;
}): FeedbackDiagnosticContext {
  const info = input.systemInfo ?? readSafeSystemInfo();
  const appVersion = clampMeta(input.appVersion ?? MINI_PROGRAM_VERSION, 32);
  const buildNumber = clampMeta(input.buildNumber ?? MINI_PROGRAM_VERSION_CODE, 32);

  const systemParts = [info.system?.trim(), info.version ? `WeChat ${info.version.trim()}` : ""]
    .filter((part): part is string => Boolean(part));
  const fallbackRuntime = info.platform?.trim() || "MiniProgram";
  const runtimeVersion = clampMeta(systemParts.join(" · ") || fallbackRuntime);
  const deviceModel = clampMeta(info.model?.trim() || info.platform?.trim() || "Unknown");

  const summaryParts: string[] = [];
  if (appVersion) {
    summaryParts.push(buildNumber ? `v${appVersion} (${buildNumber})` : `v${appVersion}`);
  }
  if (runtimeVersion) {
    summaryParts.push(runtimeVersion);
  }
  if (deviceModel && deviceModel !== runtimeVersion) {
    summaryParts.push(deviceModel);
  }

  return {
    appVersion,
    buildNumber,
    runtimeVersion,
    deviceModel,
    marketMode: input.marketBasis,
    cloudSyncEnabled: Boolean(input.cloudSyncEnabled),
    summaryLine: summaryParts.join(" · "),
    marketModeLabel: input.marketBasis === "domestic" ? "国内金价 (Au99.99)" : "国际金价 (伦敦金)",
    accountModeLabel: input.cloudSyncEnabled ? "已登录云同步" : "游客离线模式",
  };
}

/**
 * 解析反馈附件图片的完整可访问 URL：
 * 兼容后端返回的绝对 URL（http/https）与相对路径（/api/v1/app/feedback/attachments/...）。
 */
export function resolveAttachmentImageUrl(
  rawUrl: string,
  apiBaseUrl: string = API_BASE_URL,
): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  const normalizedBase = apiBaseUrl.trim().replace(/\/+$/, "");
  const siteRoot = normalizedBase.replace(/\/api\/v1(?:\/app)?$/i, "");
  if (trimmed.startsWith("/")) {
    return `${siteRoot}${trimmed}`;
  }
  return `${normalizedBase}/${trimmed}`;
}

/** 格式化反馈时间（当年 MM-dd HH:mm，跨年 yyyy-MM-dd HH:mm）。 */
export function formatFeedbackTime(
  rawIso: string | null | undefined,
  now: Date = new Date(),
): string {
  if (!rawIso || !rawIso.trim()) return "";
  const date = new Date(rawIso);
  if (Number.isNaN(date.getTime())) return "";

  const pad = (value: number) => String(value).padStart(2, "0");
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hour = pad(date.getHours());
  const minute = pad(date.getMinutes());

  if (year === now.getFullYear()) {
    return `${month}-${day} ${hour}:${minute}`;
  }
  return `${year}-${month}-${day} ${hour}:${minute}`;
}
