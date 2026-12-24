/**
 * 请求错误类型与断网单弹窗归一提示。
 *
 * 对齐 football_insight_mini / registration_system_mini 的请求层契约：
 * - statusCode 区分业务/认证错误（401 => isUnauthorizedError）；
 * - networkFailed 区分断网/超时（isNetworkUnavailableError）；
 * - 认证失效后的刷新、清 token 或登录引导由会话消费层决定，请求层不做全局导航。
 */
export const NETWORK_UNAVAILABLE_MESSAGE = "网络连接不可用，请检查网络后重试";
export const NETWORK_TIMEOUT_MESSAGE = "网络连接超时，请检查网络后重试";

export class ApiRequestError extends Error {
  readonly statusCode: number;
  readonly networkFailed: boolean;
  /** 后端原始响应体（信封 JSON 或纯文本），供消费方按需提取细节。 */
  readonly body: unknown;

  constructor(
    message: string,
    statusCode = 0,
    networkFailed = false,
    body: unknown = null,
  ) {
    super(message);
    this.name = "ApiRequestError";
    this.statusCode = statusCode;
    this.networkFailed = networkFailed;
    this.body = body;
  }
}

export function isUnauthorizedError(error: unknown): boolean {
  return error instanceof ApiRequestError && error.statusCode === 401;
}

export function isNotFoundError(error: unknown): boolean {
  return error instanceof ApiRequestError && error.statusCode === 404;
}

export function isNetworkUnavailableError(error: unknown): boolean {
  return error instanceof ApiRequestError && error.networkFailed;
}

export function extractApiErrorCode(error: unknown): string | null {
  if (!error || typeof error !== "object" || !("body" in error)) {
    return null;
  }
  const body = (error as { body?: unknown }).body;
  if (!body || typeof body !== "object" || !("code" in body)) {
    return null;
  }
  const code = (body as { code?: unknown }).code;
  if (typeof code === "string" && code.trim()) {
    return code.trim();
  }
  if (typeof code === "number" && Number.isFinite(code)) {
    return String(code);
  }
  return null;
}

export function extractApiErrorMessage(error: unknown, fallback: string): string {
  if (typeof error === "string" && error.trim()) {
    return error;
  }
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) {
      return message;
    }
  }
  return fallback;
}

/** 断网/超时的 errMsg 形如 "request:fail " / "request:fail timeout"，统一转成用户可读提示。 */
export function normalizeNetworkFailureMessage(errMsg: string): string {
  return errMsg.toLowerCase().includes("timeout")
    ? NETWORK_TIMEOUT_MESSAGE
    : NETWORK_UNAVAILABLE_MESSAGE;
}

/** 断网时并发请求会一起失败，全局只弹一个提示框，关闭后再次失败才重新弹。 */
let networkErrorDialogVisible = false;

export function showNetworkUnavailableDialog(content: string): void {
  if (networkErrorDialogVisible) return;
  if (typeof uni === "undefined" || typeof uni.showModal !== "function") return;
  networkErrorDialogVisible = true;
  uni.showModal({
    title: "网络不可用",
    content,
    showCancel: false,
    confirmText: "知道了",
    complete: () => {
      networkErrorDialogVisible = false;
    },
  });
}

/** 仅用于单测重置全局弹窗占位状态。 */
export function resetNetworkErrorDialogState(): void {
  networkErrorDialogVisible = false;
}
