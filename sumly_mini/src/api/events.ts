/**
 * 匿名产品行为埋点上报（POST /api/v1/app/events）。
 *
 * 约定：
 * - 自动维护持久化 UUID 格式的 install_id（符合后端 ValidateInstallID 校验）；
 * - 上报失败一律静默吞错返回 false，绝不阻塞或打断用户交互；
 * - props 按后端限制清洗（最多 8 个键，键匹配 ^[a-z0-9_]+$，值截断至 64 字符）。
 */
import { storageKeyForBuild } from "@/config/preview";
import { MINI_PROGRAM_VERSION } from "@/config/generatedMiniProgramVersion";
import type { ProductEventPayload } from "@/types/config";
import { requestApi } from "@/utils/request";

export const EVENT_INSTALL_ID_STORAGE_KEY = storageKeyForBuild("sumly:analytics:install_id:v1");

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROP_KEY_PATTERN = /^[a-z0-9_]{1,32}$/;
const MAX_PROPS_ENTRIES = 8;
const MAX_PROP_VALUE_LENGTH = 64;

export interface EventStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type TrackProductEventInput = Omit<
  ProductEventPayload,
  "install_id" | "platform"
> & {
  install_id?: string;
  platform?: string;
};

export interface EventTrackerDeps {
  storage?: EventStorageLike;
  send?: (payload: ProductEventPayload) => Promise<{ accepted?: boolean } | null>;
  defaultPlatform?: string;
  defaultAppVersion?: string;
  defaultLanguage?: string;
}

function createUniEventStorage(): EventStorageLike {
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
        // 存储失败不影响业务
      }
    },
  };
}

/** 生成符合 RFC4122 v4 格式的随机 UUID（兼容小程序与 H5）。 */
export function generateUuidV4(): string {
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

  const hex: string[] = [];
  for (let i = 0; i < bytes.length; i += 1) {
    hex.push(bytes[i].toString(16).padStart(2, "0"));
  }
  return [
    hex.slice(0, 4).join(""),
    hex.slice(4, 6).join(""),
    hex.slice(6, 8).join(""),
    hex.slice(8, 10).join(""),
    hex.slice(10, 16).join(""),
  ].join("-");
}

/** 获取或生成稳定的匿名 install_id（小写 UUID）。 */
export function getOrCreateInstallId(
  storage: EventStorageLike = createUniEventStorage(),
  storageKey: string = EVENT_INSTALL_ID_STORAGE_KEY,
): string {
  const existing = storage.getItem(storageKey)?.trim() ?? "";
  if (UUID_PATTERN.test(existing)) {
    return existing.toLowerCase();
  }
  const generated = generateUuidV4();
  storage.setItem(storageKey, generated);
  return generated;
}

export function detectEventPlatform(): string {
  let platform = "mini";
  // #ifdef H5
  platform = "h5";
  // #endif
  // #ifdef MP-WEIXIN
  platform = "mini";
  // #endif
  return platform;
}

function sanitizeProps(props?: Record<string, string>): Record<string, string> | undefined {
  if (!props) return undefined;
  const cleaned: Record<string, string> = {};
  let count = 0;
  for (const [rawKey, rawValue] of Object.entries(props)) {
    if (count >= MAX_PROPS_ENTRIES) break;
    const key = rawKey.trim();
    if (!PROP_KEY_PATTERN.test(key)) continue;
    const val = String(rawValue ?? "").trim().slice(0, MAX_PROP_VALUE_LENGTH);
    cleaned[key] = val;
    count += 1;
  }
  return count > 0 ? cleaned : undefined;
}

function sendProductEvent(payload: ProductEventPayload): Promise<{ accepted?: boolean } | null> {
  return requestApi<{ accepted?: boolean }>({
    url: "/events",
    method: "POST",
    data: payload as unknown as Record<string, unknown>,
    silentNetworkError: true,
    timeout: 8_000,
  });
}

/** 创建可注入依赖的埋点上报器，便于单元测试。 */
export function createEventTracker(deps: EventTrackerDeps = {}) {
  const storage = deps.storage ?? createUniEventStorage();
  const send = deps.send ?? sendProductEvent;
  const defaultPlatform = deps.defaultPlatform ?? detectEventPlatform();
  const defaultAppVersion = deps.defaultAppVersion ?? MINI_PROGRAM_VERSION;
  const defaultLanguage = deps.defaultLanguage ?? "zh-Hans";

  async function track(input: TrackProductEventInput): Promise<boolean> {
    const eventName = input.event.trim();
    if (!eventName) return false;

    const rawInstallId = input.install_id?.trim() ?? "";
    const installId = UUID_PATTERN.test(rawInstallId)
      ? rawInstallId.toLowerCase()
      : getOrCreateInstallId(storage);

    const payload: ProductEventPayload = {
      install_id: installId,
      event: eventName,
      platform: (input.platform ?? defaultPlatform).trim() || defaultPlatform,
      app_version: (input.app_version ?? defaultAppVersion).trim().slice(0, 32),
      language: (input.language ?? defaultLanguage).trim().slice(0, 16),
      ...(input.props ? { props: sanitizeProps(input.props) } : {}),
    };

    try {
      const response = await send(payload);
      return response?.accepted !== false;
    } catch {
      return false;
    }
  }

  return {
    getInstallId: () => getOrCreateInstallId(storage),
    track,
  };
}

let sharedTracker: ReturnType<typeof createEventTracker> | null = null;

/** 上报匿名产品行为埋点（静默失败，自动携带稳定 install_id）。 */
export function trackProductEvent(payload: TrackProductEventInput): Promise<boolean> {
  if (!sharedTracker) {
    sharedTracker = createEventTracker();
  }
  return sharedTracker.track(payload);
}
