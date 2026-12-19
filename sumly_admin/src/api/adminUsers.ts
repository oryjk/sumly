import { AdminApiError, adminRequest } from '../lib/apiClient.ts';
import {
  isAdminUserDetail,
  isAdminUserListResponse,
  isUpdateUserProfileResponse,
  isUpdateUserStatusResponse,
} from './adminUserShape.ts';

export type MembershipState = 'permanent' | 'timed' | 'expired' | 'revoked';
export type Provider = 'apple' | 'phone' | 'email' | 'wechat' | 'google';
export type UserType = 'normal' | 'internal' | 'test';
export type UserTypeSource = 'manual' | 'auto_dev' | 'auto_debug' | 'default';
export type ClientChannel = 'appstore' | 'testflight' | 'debug';
export type UserListSort = 'created_desc' | 'active_desc' | 'holdings_desc';
export type UserTypeFilter = 'real' | 'all' | 'normal' | 'internal' | 'test';
export type ChannelFilter = 'all' | 'appstore' | 'testflight' | 'debug' | 'unknown';
export type HoldingsFilter = 'all' | 'yes' | 'no';

export interface AdminMembership {
  source: 'grant';
  state: MembershipState;
  granted_at: string;
  expires_at: string | null;
  revoked_at: string | null;
  reason: string;
}

export interface AdminUserHoldingsSummary {
  record_count: number;
  revision: number;
  updated_at: string | null;
}

export interface AdminUserHoldingsDetail {
  has_snapshot: boolean;
  ledger_count: number;
  record_count: number;
  revision: number;
  updated_at: string | null;
}

export interface AdminUserClientChannelDetail {
  first: ClientChannel;
  last: ClientChannel;
  last_seen_at: string;
}

export interface AdminUserFeedbackSummary {
  id: number;
  category: string;
  content_preview: string;
  status: string;
  created_at: string;
}

export interface AdminUserOperationLog {
  id: number;
  admin_username: string;
  action: string;
  note: string;
  created_at: string;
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
  user_type: UserType;
  user_type_source: UserTypeSource;
  admin_note: string;
  client_channel: ClientChannel | null;
  holdings: AdminUserHoldingsSummary;
  last_active_at: string | null;
  feedback_count: number;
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
  user_type: UserType;
  user_type_source: UserTypeSource;
  admin_note: string;
  profile_updated_by: string;
  profile_updated_at: string | null;
  is_dev_openid: boolean;
  client_channel: AdminUserClientChannelDetail | null;
  holdings: AdminUserHoldingsDetail;
  last_active_at: string | null;
  feedback_count: number;
  recent_feedbacks: AdminUserFeedbackSummary[];
  operation_logs: AdminUserOperationLog[];
}

export interface AdminUserListQuery {
  member?: 'all' | 'granted' | 'none';
  status?: 'all' | 'active' | 'frozen';
  provider?: 'all' | Provider;
  user_type?: UserTypeFilter;
  channel?: ChannelFilter;
  holdings?: HoldingsFilter;
  sort?: UserListSort;
  q?: string;
  limit?: number;
  offset?: number;
}

export interface AdminUserListSummary {
  total_users: number;
  real_users: number;
  internal_test_users: number;
  real_with_holdings: number;
  real_active_7d: number;
  granted_members: number;
  granted_timed: number;
  real_granted_members: number;
  real_granted_timed: number;
}

export interface AdminUserListResponse {
  items: AdminUserSummary[];
  total: number;
  summary: AdminUserListSummary;
  limit: number;
  offset: number;
}

export interface SetMembershipGrantPayload {
  expires_at: string | null;
  reason: string;
}

export interface UpdateUserProfilePayload {
  user_type: UserType;
  admin_note: string;
}

export interface UpdateUserProfileResponse {
  user_type: UserType;
  user_type_source: UserTypeSource;
  admin_note: string;
  profile_updated_by: string;
  profile_updated_at: string | null;
}

export interface UpdateUserStatusPayload {
  status: 'active' | 'frozen';
  reason: string;
}

export interface UpdateUserStatusResponse {
  status: 'active' | 'frozen';
  updated_at: string;
}

export interface AdminRequestOptions {
  signal?: AbortSignal;
}

export async function fetchAdminUsers(
  apiBase: string,
  token: string,
  query: AdminUserListQuery,
  options?: AdminRequestOptions,
): Promise<AdminUserListResponse> {
  const params = new URLSearchParams();
  params.set('member', query.member ?? 'all');
  params.set('status', query.status ?? 'all');
  params.set('provider', query.provider ?? 'all');
  params.set('user_type', query.user_type ?? 'all');
  params.set('channel', query.channel ?? 'all');
  params.set('holdings', query.holdings ?? 'all');
  params.set('sort', query.sort ?? 'created_desc');
  params.set('q', (query.q ?? '').trim());
  params.set('limit', String(query.limit ?? 20));
  params.set('offset', String(query.offset ?? 0));
  const data: unknown = await adminRequest<unknown>(
    apiBase,
    token,
    `/admin/users?${params.toString()}`,
    { method: 'GET', signal: options?.signal },
  );
  if (!isAdminUserListResponse(data)) {
    // 与详情同理：服务端回了 200，但 data 不是用户列表的形状。状态码取 502，页面按可重试的加载失败
    // 显示这句文案，而不是把缺了汇总、少了总数的响应显示成「0 个用户」与空列表。
    throw new AdminApiError('用户列表数据格式异常，请稍后重试', { status: 502 });
  }
  return data;
}

export async function fetchAdminUser(
  apiBase: string,
  token: string,
  id: number,
  options?: AdminRequestOptions,
): Promise<AdminUserDetail> {
  const data: unknown = await adminRequest<unknown>(
    apiBase,
    token,
    `/admin/users/${encodeURIComponent(String(id))}`,
    { method: 'GET', signal: options?.signal },
  );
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

export async function updateUserProfile(
  apiBase: string,
  token: string,
  id: number,
  payload: UpdateUserProfilePayload,
): Promise<UpdateUserProfileResponse> {
  const data: unknown = await adminRequest<unknown>(
    apiBase,
    token,
    `/admin/users/${encodeURIComponent(String(id))}/profile`,
    {
      method: 'PUT',
      body: JSON.stringify({ user_type: payload.user_type, admin_note: payload.admin_note }),
    },
  );
  if (!isUpdateUserProfileResponse(data)) {
    throw new AdminApiError('运营归属更新响应格式异常，请刷新页面核对', { status: 502 });
  }
  return data;
}

export async function updateUserStatus(
  apiBase: string,
  token: string,
  id: number,
  payload: UpdateUserStatusPayload,
): Promise<UpdateUserStatusResponse> {
  const data: unknown = await adminRequest<unknown>(
    apiBase,
    token,
    `/admin/users/${encodeURIComponent(String(id))}/status`,
    {
      method: 'PUT',
      body: JSON.stringify({ status: payload.status, reason: payload.reason }),
    },
  );
  if (!isUpdateUserStatusResponse(data)) {
    throw new AdminApiError('账号状态更新响应格式异常，请刷新页面核对', { status: 502 });
  }
  return data;
}
