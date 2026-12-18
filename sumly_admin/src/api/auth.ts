import { AdminApiError, adminRequest } from '../lib/apiClient';

export type { AdminSession } from '../lib/authSession';

export interface AuthLoginPayload {
  username: string;
  password: string;
}

export interface AuthLoginResult {
  token: string;
  username: string;
  must_change_password: boolean;
  expires_at?: string;
}

export interface AuthVerifyResult {
  valid: boolean;
  username: string;
  must_change_password: boolean;
}

export interface ChangePasswordPayload {
  current_password: string;
  new_password: string;
}

export interface ChangePasswordResult {
  username: string;
  must_change_password: boolean;
}

export interface AuthLogoutResult {
  logged_out: boolean;
}

export async function loginAdmin(
  apiBase: string,
  payload: AuthLoginPayload,
): Promise<AuthLoginResult> {
  const data = await adminRequest<AuthLoginResult>(apiBase, null, '/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      username: payload.username.trim(),
      password: payload.password,
    }),
  });
  if (!data || typeof data.token !== 'string' || !data.token.trim()) {
    throw new AdminApiError('登录响应缺少会话令牌，请联系服务端排查', { status: 500 });
  }
  return {
    token: data.token.trim(),
    username:
      typeof data.username === 'string' && data.username.trim()
        ? data.username.trim()
        : payload.username.trim() || 'admin',
    must_change_password: Boolean(data.must_change_password),
    expires_at: typeof data.expires_at === 'string' ? data.expires_at : undefined,
  };
}

export async function verifyAdminSession(
  apiBase: string,
  token: string,
): Promise<AuthVerifyResult> {
  const data = await adminRequest<AuthVerifyResult>(apiBase, token, '/admin/auth/verify', {
    method: 'GET',
  });
  if (!data || data.valid !== true) {
    throw new AdminApiError('登录会话校验未通过，请重新登录', { status: 401 });
  }
  return {
    valid: true,
    username:
      typeof data.username === 'string' && data.username.trim() ? data.username.trim() : 'admin',
    must_change_password: Boolean(data.must_change_password),
  };
}

export async function changeAdminPassword(
  apiBase: string,
  token: string,
  payload: ChangePasswordPayload,
): Promise<ChangePasswordResult> {
  const data = await adminRequest<ChangePasswordResult>(
    apiBase,
    token,
    '/admin/auth/change-password',
    {
      method: 'POST',
      body: JSON.stringify({
        current_password: payload.current_password,
        new_password: payload.new_password,
      }),
    },
  );
  return {
    username:
      typeof data?.username === 'string' && data.username.trim() ? data.username.trim() : '',
    must_change_password: Boolean(data?.must_change_password),
  };
}

export async function logoutAdmin(apiBase: string, token: string): Promise<AuthLogoutResult> {
  const data = await adminRequest<AuthLogoutResult>(apiBase, token, '/admin/auth/logout', {
    method: 'POST',
  });
  return {
    logged_out: Boolean(data?.logged_out ?? true),
  };
}
