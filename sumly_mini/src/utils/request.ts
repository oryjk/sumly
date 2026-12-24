/**
 * HTTP 请求封装。
 *
 * 分层边界（对齐 football_insight_mini / registration_system_mini）：
 * - 只有本模块可直接调用 uni.request；
 * - 本模块不依赖 sessionBridge / appSession，不做自动 refresh、不做全局导航、不注册全局 401 回调；
 * - 401 刷新一次并重试 + 会话代际保护由会话消费层 src/stores/appSession.ts 负责；
 * - 凭据优先使用显式传入的 token，其次从 authStorage 读取；
 * - 断网/超时统一抛 ApiRequestError(networkFailed=true) 并合并全局单弹窗提示。
 */
import { API_BASE_URL, buildAppApiUrl } from "@/config/apiBase";
import { isMockEnabled, tryMockRequest } from "@/mock";
import type { BackendApiResponse } from "@/types/backend";
import {
  ApiRequestError,
  isNetworkUnavailableError,
  isUnauthorizedError,
  normalizeNetworkFailureMessage,
  showNetworkUnavailableDialog,
} from "@/utils/apiError";
import { getAccessToken } from "@/utils/authStorage";

export { ApiRequestError, isNetworkUnavailableError, isUnauthorizedError };

type RequestMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
type RequestPayload = string | Record<string, unknown> | ArrayBuffer | undefined;

export interface RequestOptions<TBody extends RequestPayload = RequestPayload> {
  url: string;
  method?: RequestMethod;
  data?: TBody;
  auth?: boolean;
  /** 可选显式登录令牌；提供时优先于 authStorage 中的持久凭据。 */
  token?: string;
  /**
   * 订阅消息授权令牌。走专属 header，不复用登录 token——
   * 它只允许发消息，不授予任何账户访问权。
   */
  grant?: string;
  /** 静默网络错误：后台轮询或非阻断探测可设为 true，避免弹出断网提示框。 */
  silentNetworkError?: boolean;
  timeout?: number;
}

/** 授权 header 名，与后端保持一致。 */
const GRANT_HEADER = "X-Holding-Notification-Grant";
const REQUEST_TIMEOUT_MS = 20_000;

function resolveRequestUrl(url: string): string {
  return /^https?:\/\//i.test(url) ? url : buildAppApiUrl(API_BASE_URL, url);
}

function resolveAuthToken(options: Pick<RequestOptions, "auth" | "token">): string {
  if (!options.auth) return "";
  if (typeof options.token === "string") return options.token;
  return getAccessToken();
}

function normalizeErrorMessage(body: unknown, statusCode: number): string {
  if (typeof body === "string" && body.trim()) {
    return body;
  }
  if (body && typeof body === "object") {
    const record = body as Record<string, unknown>;
    for (const key of ["message", "error", "detail"]) {
      const value = record[key];
      if (typeof value === "string" && value.trim()) {
        return value;
      }
    }
  }
  return `请求失败(${statusCode})`;
}

/** 发送一次原始请求（内部统一出口，收口全部 uni.request 调用）。 */
function send<TResponse, TBody extends RequestPayload>(
  requestUrl: string,
  method: RequestMethod,
  data: TBody | undefined,
  token: string,
  options: Pick<RequestOptions<TBody>, "grant" | "silentNetworkError" | "timeout">,
  rawText = false,
): Promise<TResponse> {
  return new Promise<TResponse>((resolve, reject) => {
    uni.request({
      url: requestUrl,
      // uni.request 默认先解析 JSON，持仓的 int64 revision 会在解码前丢失精度。
      ...(rawText ? { dataType: "text" } : {}),
      method: method as never,
      data: data as string | Record<string, unknown> | ArrayBuffer | undefined,
      timeout: options.timeout ?? REQUEST_TIMEOUT_MS,
      header: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.grant ? { [GRANT_HEADER]: options.grant } : {}),
      },
      success: (response) => {
        const statusCode = response.statusCode ?? 500;
        const body = response.data;
        if (statusCode >= 200 && statusCode < 300) {
          if (rawText) {
            if (typeof body !== "string") {
              reject(new ApiRequestError("未收到原始响应文本", statusCode));
              return;
            }
            resolve(body as TResponse);
            return;
          }
          resolve(body as TResponse);
          return;
        }
        const message = normalizeErrorMessage(body, statusCode);
        reject(new ApiRequestError(message, statusCode, false, body));
      },
      fail: (error) => {
        const message = normalizeNetworkFailureMessage(error?.errMsg || "");
        const networkError = new ApiRequestError(message, 0, true);
        if (!options.silentNetworkError) {
          showNetworkUnavailableDialog(message);
        }
        reject(networkError);
      },
    });
  });
}

export async function requestRaw<TResponse, TBody extends RequestPayload = Record<string, unknown>>(
  options: RequestOptions<TBody>,
): Promise<TResponse> {
  const method = options.method ?? "GET";
  const requestUrl = resolveRequestUrl(options.url);

  // Mock 拦截：开发环境下通过 VITE_USE_MOCK 开启。
  // 开启后必须“全有或全无”：未覆盖的接口直接报错，不允许回落到真实后端，
  // 否则页面会混显 mock 数据和真实数据，误导联调判断。
  if (isMockEnabled()) {
    const mockResult = tryMockRequest(method, requestUrl, options.data);
    if (mockResult === null) {
      return Promise.reject(new ApiRequestError(`mock 模式未覆盖该接口: ${method} ${options.url}`, 0));
    }
    return mockResult as Promise<TResponse>;
  }

  const token = resolveAuthToken(options);
  return send<TResponse, TBody>(requestUrl, method, options.data, token, options, false);
}

/**
 * 读取原始响应文本（不经 JSON.parse），供 int64 revision 等需要保留词法值的接口使用。
 */
export async function requestRawText<TBody extends RequestPayload = string>(
  options: RequestOptions<TBody>,
): Promise<string> {
  const method = options.method ?? "GET";
  const requestUrl = resolveRequestUrl(options.url);

  if (isMockEnabled()) {
    const mockResult = tryMockRequest(method, requestUrl, options.data);
    if (mockResult === null) {
      return Promise.reject(new ApiRequestError(`mock 模式未覆盖该接口: ${method} ${options.url}`, 0));
    }
    const resolved = await mockResult;
    return typeof resolved === "string" ? resolved : JSON.stringify(resolved);
  }

  const token = resolveAuthToken(options);
  return send<string, TBody>(requestUrl, method, options.data, token, options, true);
}

export async function requestApi<TResponse, TBody extends RequestPayload = Record<string, unknown>>(
  options: RequestOptions<TBody>,
): Promise<TResponse> {
  const response = await requestRaw<BackendApiResponse<TResponse>, TBody>(options);
  if (!response || typeof response !== "object") {
    throw new ApiRequestError("响应格式无效", 0, false, response);
  }
  if (response.code !== 0) {
    throw new ApiRequestError(response.message || "请求失败", response.code || 0, false, response);
  }
  return (response.data ?? null) as TResponse;
}

export const request = requestRaw;
