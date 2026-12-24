/**
 * 用户意见反馈接口封装（对齐 sumly_go /api/v1/app/feedback/*）。
 */
import { API_BASE_URL, buildAppApiUrl } from "@/config/apiBase";
import type { BackendApiResponse } from "@/types/backend";
import type {
  FeedbackItem,
  FeedbackListResponse,
  FeedbackSubmitPayload,
  FeedbackUploadedAttachment,
} from "@/types/feedback";
import { ApiRequestError } from "@/utils/apiError";
import { getAccessToken } from "@/utils/authStorage";
import { requestApi } from "@/utils/request";

const DEFAULT_MINE_LIMIT = 20;
const MAX_MINE_LIMIT = 50;

/** 拼装 /feedback/mine 查询路径（不依赖浏览器 URLSearchParams，兼容小程序）。 */
export function buildMyFeedbacksUrl(deviceHash: string, limit = DEFAULT_MINE_LIMIT): string {
  const safeLimit = Math.min(MAX_MINE_LIMIT, Math.max(1, Math.floor(limit || DEFAULT_MINE_LIMIT)));
  const parts = [`limit=${safeLimit}`];
  const trimmedHash = deviceHash.trim();
  if (trimmedHash) {
    parts.unshift(`device_hash=${encodeURIComponent(trimmedHash)}`);
  }
  return `/feedback/mine?${parts.join("&")}`;
}

/**
 * 查询当前用户或设备的历史反馈列表。
 * 登录态自动携带 Bearer token，游客态凭持久化 device_hash 查询。
 */
export async function listMyFeedbacks(
  deviceHash: string,
  limit = DEFAULT_MINE_LIMIT,
  token?: string,
): Promise<FeedbackItem[]> {
  const data = await requestApi<FeedbackListResponse | FeedbackItem[]>({
    url: buildMyFeedbacksUrl(deviceHash, limit),
    method: "GET",
    auth: true,
    token,
  });
  if (Array.isArray(data)) {
    return data;
  }
  return Array.isArray(data?.items) ? data.items : [];
}

/** 提交用户意见反馈。 */
export async function submitFeedback(
  payload: FeedbackSubmitPayload,
  token?: string,
): Promise<FeedbackItem> {
  const data = await requestApi<FeedbackItem>({
    url: "/feedback",
    method: "POST",
    data: payload as unknown as Record<string, unknown>,
    auth: true,
    token,
  });
  if (!data) {
    throw new ApiRequestError("反馈提交响应缺少数据", 0);
  }
  return data;
}

export interface UploadFeedbackAttachmentOptions {
  token?: string;
  deviceHash?: string;
  apiBaseUrl?: string;
}

/**
 * 通过 uni.uploadFile 上传单张反馈截图附件（POST /feedback/attachments，字段名 file）。
 */
export function uploadFeedbackAttachment(
  filePath: string,
  options: UploadFeedbackAttachmentOptions = {},
): Promise<FeedbackUploadedAttachment> {
  // 附件绕过 request，模拟环境只保留本地预览地址。
  if (import.meta.env.VITE_USE_MOCK === "true") {
    return Promise.resolve({ object_key: "mock/" + Date.now(), url: filePath });
  }
  const uploadUrl = buildAppApiUrl(options.apiBaseUrl ?? API_BASE_URL, "/feedback/attachments");
  const authToken = typeof options.token === "string" ? options.token : getAccessToken();
  const deviceHash = options.deviceHash?.trim() ?? "";

  const header: Record<string, string> = {};
  if (authToken) {
    header.Authorization = `Bearer ${authToken}`;
  }
  if (deviceHash) {
    header["X-Device-ID"] = deviceHash;
  }

  return new Promise<FeedbackUploadedAttachment>((resolve, reject) => {
    uni.uploadFile({
      url: uploadUrl,
      filePath,
      name: "file",
      header,
      success: (res) => {
        const statusCode = res.statusCode ?? 500;
        let parsed: BackendApiResponse<FeedbackUploadedAttachment> | null = null;
        try {
          parsed = typeof res.data === "string" ? JSON.parse(res.data) : (res.data as never);
        } catch {
          parsed = null;
        }
        if (statusCode < 200 || statusCode >= 300) {
          const message =
            parsed && typeof parsed.message === "string" && parsed.message.trim()
              ? parsed.message.trim()
              : `截图上传失败(${statusCode})`;
          reject(new ApiRequestError(message, statusCode, false, parsed));
          return;
        }
        if (!parsed || typeof parsed !== "object") {
          reject(new ApiRequestError("截图上传响应格式无效", statusCode));
          return;
        }
        if (parsed.code !== 0 || !parsed.data?.object_key || !parsed.data?.url) {
          reject(
            new ApiRequestError(
              parsed.message || "截图上传失败，请重试",
              parsed.code || statusCode,
              false,
              parsed,
            ),
          );
          return;
        }
        resolve(parsed.data);
      },
      fail: (error) => {
        reject(new ApiRequestError(error?.errMsg || "截图上传网络失败，请重试", 0, true));
      },
    });
  });
}
