import { AdminApiError, adminRequest } from '../lib/apiClient';
import { isAdminUserDetail } from './adminUserShape.ts';

export type MembershipState = 'permanent' | 'timed' | 'expired' | 'revoked';
export type Provider = 'apple' | 'phone' | 'email' | 'wechat' | 'google';

export interface AdminMembership {
  source: 'grant';
  state: MembershipState;
  granted_at: string;
  expires_at: string | null;
  revoked_at: string | null;
  reason: string;
}

export interface AdminUserSummary {
  id: number;
  nickname: string;
  avatar_url: string | null;
  status: 'active' | 'frozen';
  created_at: string;
  providers: Provider[];
  contact_masked: string;
  membership: AdminMembership | null;
}

export interface AdminUserIdentity {
  provider: Provider;
  masked: string;
  linked_email_masked: string | null;
}

export interface AdminUserDetail {
  id: number;
  nickname: string;
  avatar_url: string | null;
  real_name: string | null;
  status: 'active' | 'frozen';
  created_at: string;
  updated_at: string;
  identities: AdminUserIdentity[];
  membership: AdminMembership | null;
  sessions: { active_count: number; last_authenticated_at: string | null };
}

export interface AdminUserListQuery {
  member?: 'all' | 'granted' | 'none';
  status?: 'all' | 'active' | 'frozen';
  provider?: 'all' | Provider;
  q?: string;
  limit?: number;
  offset?: number;
}

export interface AdminUserListResponse {
  items: AdminUserSummary[];
  total: number;
  summary: { total_users: number; granted_members: number; granted_timed: number };
  limit: number;
  offset: number;
}

export interface SetMembershipGrantPayload {
  expires_at: string | null;
  reason: string;
}

export async function fetchAdminUsers(apiBase: string, token: string, query: AdminUserListQuery): Promise<AdminUserListResponse> {
  const params = new URLSearchParams();
  params.set('member', query.member ?? 'all');
  params.set('status', query.status ?? 'all');
  params.set('provider', query.provider ?? 'all');
  params.set('q', (query.q ?? '').trim());
  params.set('limit', String(query.limit ?? 20));
  params.set('offset', String(query.offset ?? 0));
  const data = await adminRequest<AdminUserListResponse>(apiBase, token, `/admin/users?${params.toString()}`, { method: 'GET' });
  return {
    items: Array.isArray(data?.items) ? data.items : [],
    total: typeof data?.total === 'number' ? data.total : 0,
    summary: data?.summary ?? { total_users: 0, granted_members: 0, granted_timed: 0 },
    limit: data?.limit ?? 20,
    offset: data?.offset ?? 0,
  };
}

export async function fetchAdminUser(apiBase: string, token: string, id: number): Promise<AdminUserDetail> {
  const data: unknown = await adminRequest<unknown>(apiBase, token, `/admin/users/${encodeURIComponent(String(id))}`, { method: 'GET' });
  if (!isAdminUserDetail(data)) {
    // 服务端回了 200，但 data 不是用户详情的形状（前后端版本不一致，或网关、代理换掉了内容）。
    // 状态码取 502：不会被页面当成 401、403、404 或 409，而是按可重试的加载失败显示这句文案。
    throw new AdminApiError('用户详情数据格式异常，请稍后重试', { status: 502 });
  }
  return data;
}

export async function setMembershipGrant(
  apiBase: string,
  token: string,
  id: number,
  payload: SetMembershipGrantPayload,
): Promise<AdminMembership> {
  return adminRequest<AdminMembership>(apiBase, token, `/admin/users/${encodeURIComponent(String(id))}/membership-grant`, {
    method: 'PUT',
    body: JSON.stringify({ expires_at: payload.expires_at, reason: payload.reason }),
  });
}

export async function revokeMembershipGrant(
  apiBase: string,
  token: string,
  id: number,
  payload: { reason: string },
): Promise<AdminMembership> {
  return adminRequest<AdminMembership>(apiBase, token, `/admin/users/${encodeURIComponent(String(id))}/membership-grant/revoke`, {
    method: 'POST',
    body: JSON.stringify({ reason: payload.reason }),
  });
}
