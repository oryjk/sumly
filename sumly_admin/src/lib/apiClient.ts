import { normalizeApiBase } from '../lib/authSession';

const REQUEST_TIMEOUT_MS = 12_000;
export const MUST_CHANGE_PASSWORD_ERROR_CODE = 40301;

interface ApiEnvelope<T> {
  code: number;
  data?: T;
  message?: string;
  error?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export class AdminApiError extends Error {
  readonly status: number;
  readonly code?: number;
  readonly isUnauthorized: boolean;
  readonly isForbidden: boolean;
  readonly isNotFound: boolean;
  readonly isConflict: boolean;
  readonly isMustChangePassword: boolean;
  readonly isUnprocessableEntity: boolean;
  readonly isServiceUnavailable: boolean;

  constructor(
    message: string,
    options: {
      status: number;
      code?: number;
    },
  ) {
    super(message);
    this.name = 'AdminApiError';
    this.status = options.status;
    this.code = options.code;
    this.isUnauthorized = options.status === 401;
    this.isForbidden = options.status === 403;
    this.isNotFound = options.status === 404;
    this.isConflict = options.status === 409;
    this.isMustChangePassword =
      options.status === 403 && options.code === MUST_CHANGE_PASSWORD_ERROR_CODE;
    this.isUnprocessableEntity = options.status === 422;
    this.isServiceUnavailable = options.status === 503;
  }
}

export async function adminRequest<T>(
  apiBase: string,
  token: string | null,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const base = normalizeApiBase(apiBase);
  const url = `${base}${path}`;
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  const headers = new Headers(init.headers);
  if (token && token.trim()) {
    headers.set('Authorization', `Bearer ${token.trim()}`);
  }
  headers.set('Accept', 'application/json');
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  try {
    const response = await fetch(url, {
      ...init,
      headers,
      cache: 'no-store',
      signal: controller.signal,
    });

    const contentType = response.headers.get('content-type') ?? '';
    let parsed: unknown = null;

    if (contentType.includes('application/json')) {
      try {
        parsed = await response.json();
      } catch {
        parsed = null;
      }
    } else {
      const text = await response.text().catch(() => '');
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = text;
      }
    }

    const envelope = isRecord(parsed) ? (parsed as unknown as ApiEnvelope<T>) : null;
    const serverCode = typeof envelope?.code === 'number' ? envelope.code : undefined;
    const serverMessage =
      (typeof envelope?.message === 'string' && envelope.message.trim()) ||
      (typeof envelope?.error === 'string' && envelope.error.trim()) ||
      '';

    if (!response.ok) {
      let friendly = serverMessage;
      if (response.status === 401) {
        friendly =
          serverMessage ||
          (token
            ? '登录会话无效或已过期，请重新登录'
            : '管理员账号或密码错误，请核对后重试');
      } else if (response.status === 403 && serverCode === MUST_CHANGE_PASSWORD_ERROR_CODE) {
        friendly = serverMessage || '请先修改初始密码后再进行管理操作';
      } else if (response.status === 422) {
        friendly = serverMessage || '输入内容不符合校验要求，请检查后重试';
      } else if (response.status === 503) {
        friendly = serverMessage || '服务端管理员认证暂不可用，请检查服务端配置（503）';
      } else if (!friendly) {
        friendly = `请求失败（HTTP ${response.status}）`;
      }
      throw new AdminApiError(friendly, {
        status: response.status,
        code: serverCode,
      });
    }

    if (envelope && typeof envelope.code === 'number') {
      if (envelope.code !== 0) {
        throw new AdminApiError(
          serverMessage || `服务返回业务异常（code=${envelope.code}）`,
          {
            status: response.status,
            code: envelope.code,
          },
        );
      }
      return envelope.data as T;
    }

    throw new AdminApiError('服务端响应格式异常，请确认 API 地址是否正确', {
      status: response.status,
    });
  } catch (error) {
    if (error instanceof AdminApiError) {
      throw error;
    }
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new AdminApiError('请求超时，请检查后端服务是否正常运行', { status: 0 });
    }
    throw new AdminApiError('无法连接后端接口，请检查网络、代理或 API 地址', { status: 0 });
  } finally {
    window.clearTimeout(timeoutId);
  }
}
