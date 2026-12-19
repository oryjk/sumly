import { normalizeApiBase } from '../lib/authSession.ts';

const REQUEST_TIMEOUT_MS = 12_000;
// 「需先改密」：HTTP 403 且信封 code 为这个值。页面通过 AdminApiError.isMustChangePassword 判断。
const MUST_CHANGE_PASSWORD_ERROR_CODE = 40301;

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
  readonly isNotFound: boolean;
  readonly isConflict: boolean;
  readonly isMustChangePassword: boolean;
  readonly isUnprocessableEntity: boolean;
  readonly isAborted: boolean;

  constructor(
    message: string,
    options: {
      status: number;
      code?: number;
      aborted?: boolean;
    },
  ) {
    super(message);
    this.name = 'AdminApiError';
    this.status = options.status;
    this.code = options.code;
    this.isUnauthorized = options.status === 401;
    this.isNotFound = options.status === 404;
    this.isConflict = options.status === 409;
    this.isMustChangePassword =
      options.status === 403 && options.code === MUST_CHANGE_PASSWORD_ERROR_CODE;
    this.isUnprocessableEntity = options.status === 422;
    this.isAborted = Boolean(options.aborted);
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
  const externalSignal = init.signal ?? undefined;
  let timedOut = false;

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timeoutId = controller.signal.aborted
    ? undefined
    : window.setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, REQUEST_TIMEOUT_MS);

  // 令牌去掉首尾空白后还有内容才算「带了令牌」；下面 401 与 503 的文案也按它区分。
  const bearer = token?.trim() ?? '';
  const headers = new Headers(init.headers);
  if (bearer) {
    headers.set('Authorization', `Bearer ${bearer}`);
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
        // 不带令牌的请求只会出现在登录时，而密码错误也回 401：服务端给的是英文说明，
        // 不能让它盖过界面上固定的中文文案。带了令牌则沿用服务端的说明。
        friendly = bearer
          ? serverMessage || '登录会话无效或已过期，请重新登录'
          : '管理员账号或密码错误，请核对后重试';
      } else if (response.status === 403 && serverCode === MUST_CHANGE_PASSWORD_ERROR_CODE) {
        friendly = serverMessage || '请先修改初始密码后再进行管理操作';
      } else if (response.status === 422) {
        friendly = serverMessage || '输入内容不符合校验要求，请检查后重试';
      } else if (response.status === 503) {
        // 同理：登录时遇到 503 固定用中文说明。
        friendly = bearer && serverMessage ? serverMessage : '服务端管理员认证暂不可用，请检查服务端配置（503）';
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
    if (timedOut) {
      throw new AdminApiError('请求超时，请检查后端服务是否正常运行', { status: 0 });
    }
    if (externalSignal?.aborted) {
      throw new AdminApiError('请求已取消', { status: 0, aborted: true });
    }
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new AdminApiError('请求超时，请检查后端服务是否正常运行', { status: 0 });
    }
    throw new AdminApiError('无法连接后端接口，请检查网络、代理或 API 地址', { status: 0 });
  } finally {
    if (timeoutId !== undefined) {
      window.clearTimeout(timeoutId);
    }
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}
