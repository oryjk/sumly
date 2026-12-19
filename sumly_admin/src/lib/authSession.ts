export const DEFAULT_API_BASE = '/sumly/api/v1';

const TOKEN_KEY = 'sumly_admin_session_token';
const USERNAME_KEY = 'sumly_admin_username';
const MUST_CHANGE_PASSWORD_KEY = 'sumly_admin_must_change_password';
const API_BASE_KEY = 'sumly_admin_api_base';

// 管理员的登录会话。apiBase 与 token 用来发请求；username 显示在顶栏与改密界面；
// mustChangePassword 为 true 时 App 先显示强制改密页，改完才进入后台。
export interface AdminSession {
  token: string;
  username: string;
  mustChangePassword: boolean;
  apiBase: string;
}

// API 地址只认两种写法：以单个 / 开头的站内路径（如 /sumly/api/v1），或 http:、https: 的绝对地址
// （如 https://admin.example.com/api/v1）。查询串、片段、反斜杠、空白与其他协议都不认。
// 反斜杠与空白必须拒掉：URL 解析器把 \ 当成 /，并在解析前去掉制表符与换行，
// `/\evil.com`、`/<TAB>/evil.com` 都会被解析成另一个源，登录密码与令牌随之发往那里。
const SITE_PATH_API_BASE = /^\/(?![/\\])[^\s?#\\]*$/;
const ABSOLUTE_API_BASE = /^https?:\/\/[^\s?#\\]+$/i;

export type ApiBaseValidationResult =
  | { ok: true; value: string }
  | { ok: false; error: string };

const INVALID_API_BASE_ERROR =
  'API 地址格式无效，请填写以 / 开头的站内路径或 http(s):// 地址';

/**
 * 校验登录页填写的 API 地址：
 * - 空字符串或纯空白视为使用默认地址；
 * - 仅允许以单个 / 开头的站内路径（不含 //、\、?、# 或空白），或 http(s):// 绝对地址（不含查询串、片段、反斜杠或空白，且 host 合法）；
 * - 其余非法输入返回错误，避免静默回退到默认（可能是生产）地址。
 */
export function validateApiBase(raw: string): ApiBaseValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, value: DEFAULT_API_BASE };
  }
  if (ABSOLUTE_API_BASE.test(trimmed)) {
    // 正则只看外形。再交给 URL 解析器确认这是个写得出来的地址（如 https://[bad 在这里被拒）。
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return { ok: false, error: INVALID_API_BASE_ERROR };
    }
    if (
      (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
      !parsed.hostname
    ) {
      return { ok: false, error: INVALID_API_BASE_ERROR };
    }
    return { ok: true, value: trimmed.replace(/\/+$/, '') };
  }
  if (!SITE_PATH_API_BASE.test(trimmed)) {
    return { ok: false, error: INVALID_API_BASE_ERROR };
  }
  // 单独一个 /（站点根）去掉末尾斜杠后为空前缀，站内路径中间也不允许出现 //。
  const normalized = trimmed.replace(/\/+$/, '');
  if (!normalized || normalized.includes('//')) {
    return { ok: false, error: INVALID_API_BASE_ERROR };
  }
  return { ok: true, value: normalized };
}

/**
 * 把保存在 sessionStorage 里的 API 地址归一成接口前缀：去掉首尾空白与末尾的斜杠。
 * 不合法时返回默认地址作为兜底，避免把脏数据原样拿去发请求。
 */
export function normalizeApiBase(raw: string): string {
  const result = validateApiBase(raw);
  return result.ok ? result.value : DEFAULT_API_BASE;
}

export function loadAdminSession(): AdminSession | null {
  try {
    const token = sessionStorage.getItem(TOKEN_KEY)?.trim() ?? '';
    if (!token) {
      return null;
    }
    const username = sessionStorage.getItem(USERNAME_KEY)?.trim() || 'admin';
    const mustChangePassword = sessionStorage.getItem(MUST_CHANGE_PASSWORD_KEY) === 'true';
    const apiBase = normalizeApiBase(sessionStorage.getItem(API_BASE_KEY) ?? DEFAULT_API_BASE);
    return { token, username, mustChangePassword, apiBase };
  } catch {
    return null;
  }
}

export function saveAdminSession(session: AdminSession): void {
  try {
    const normalizedUsername = session.username.trim() || 'admin';
    sessionStorage.setItem(TOKEN_KEY, session.token.trim());
    sessionStorage.setItem(USERNAME_KEY, normalizedUsername);
    sessionStorage.setItem(
      MUST_CHANGE_PASSWORD_KEY,
      session.mustChangePassword ? 'true' : 'false',
    );
    sessionStorage.setItem(API_BASE_KEY, normalizeApiBase(session.apiBase));
  } catch {
    // Ignore storage quota or privacy-mode failures.
  }
}

export function clearAdminSession(): void {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USERNAME_KEY);
    sessionStorage.removeItem(MUST_CHANGE_PASSWORD_KEY);
    sessionStorage.removeItem(API_BASE_KEY);
  } catch {
    // Ignore storage failures.
  }
}

export function getSavedApiBase(): string {
  try {
    return normalizeApiBase(sessionStorage.getItem(API_BASE_KEY) ?? DEFAULT_API_BASE);
  } catch {
    return DEFAULT_API_BASE;
  }
}
