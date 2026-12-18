import type {
  AdminMembership,
  AdminUserDetail,
  AdminUserIdentity,
  AdminUserListResponse,
  AdminUserSummary,
  MembershipState,
  Provider,
} from './adminUsers.ts';

// adminUsers.ts 的两个读接口（详情与列表）用这里判断服务端的 data 是不是约定的形状。

// 枚举与后端一致，改动前先核对：status 见 sumly_go/internal/user/domain/user.go，provider 见同目录的
// admin.go，source 与 state 见 internal/membership/domain/grant.go；docs/openapi.yaml 的 AdminUserDetail
// 与 AdminMembership 写的是同一组值。写成 Record<…, true> 是为了让编译器要求这里列全类型里的每个值。
const USER_STATUSES: Readonly<Record<AdminUserDetail['status'], true>> = {
  active: true,
  frozen: true,
};

const PROVIDERS: Readonly<Record<Provider, true>> = {
  apple: true,
  email: true,
  google: true,
  phone: true,
  wechat: true,
};

const MEMBERSHIP_SOURCES: Readonly<Record<AdminMembership['source'], true>> = {
  grant: true,
};

const MEMBERSHIP_STATES: Readonly<Record<MembershipState, true>> = {
  permanent: true,
  timed: true,
  expired: true,
  revoked: true,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// 契约里可为空的字段（avatar_url、real_name、linked_email_masked、expires_at、revoked_at、
// last_authenticated_at）都是必填：没有值时服务端回 null，不会省略字段。
function isNullableString(value: unknown): value is string | null {
  return typeof value === 'string' || value === null;
}

// 只认自有属性：`in` 与直接取属性会把 'toString'、'constructor' 这类原型上的键也当成已知值。
function isKnown<T extends string>(value: unknown, known: Readonly<Record<T, true>>): value is T {
  return typeof value === 'string' && Object.hasOwn(known, value);
}

// 后端的 int64 到了 JS 里只能是安全的整数；小数、NaN 与超出安全范围的数都不认。
function isInt64(value: unknown, min: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min;
}

function isIdentity(value: unknown): value is AdminUserIdentity {
  return (
    isRecord(value) &&
    isKnown(value.provider, PROVIDERS) &&
    typeof value.masked === 'string' &&
    isNullableString(value.linked_email_masked)
  );
}

function isMembership(value: unknown): value is AdminMembership {
  return (
    isRecord(value) &&
    isKnown(value.source, MEMBERSHIP_SOURCES) &&
    isKnown(value.state, MEMBERSHIP_STATES) &&
    // 赠送时间总是有值（后端的 GrantedAt 不是指针），到期时间与撤销时间才可以为 null。
    typeof value.granted_at === 'string' &&
    isNullableString(value.expires_at) &&
    isNullableString(value.revoked_at) &&
    typeof value.reason === 'string'
  );
}

function isSessions(value: unknown): value is AdminUserDetail['sessions'] {
  return (
    isRecord(value) &&
    isInt64(value.active_count, 0) &&
    isNullableString(value.last_authenticated_at)
  );
}

// 服务端正常时 data 一定是完整的用户详情。这里逐个字段核对形状，拦住会让页面渲染出错的数据
// （例如 data 为 null、真实姓名不是字符串、账号状态是前端不认识的值），由调用方按可重试的错误处理，
// 而不是带着残缺的数据去渲染。
export function isAdminUserDetail(value: unknown): value is AdminUserDetail {
  if (!isRecord(value)) {
    return false;
  }
  return (
    isInt64(value.id, 1) &&
    typeof value.nickname === 'string' &&
    isNullableString(value.avatar_url) &&
    isNullableString(value.real_name) &&
    isKnown(value.status, USER_STATUSES) &&
    typeof value.created_at === 'string' &&
    typeof value.updated_at === 'string' &&
    Array.isArray(value.identities) &&
    value.identities.every(isIdentity) &&
    (value.membership === null || isMembership(value.membership)) &&
    isSessions(value.sessions)
  );
}

// ---- 用户列表 ----

// providers 是登录方式的数组，空时为 []；每一项都要是前端认识的登录方式。
function isProviders(value: unknown): value is Provider[] {
  return Array.isArray(value) && value.every((provider) => isKnown(provider, PROVIDERS));
}

// 列表里的一行。列表页直接渲染昵称、会员徽标与登录方式，并按 membership 算剩余天数，
// 所以与详情一样逐个字段核对，不让一行坏数据把整页渲染带崩。
export function isAdminUserSummary(value: unknown): value is AdminUserSummary {
  return (
    isRecord(value) &&
    isInt64(value.id, 1) &&
    typeof value.nickname === 'string' &&
    isNullableString(value.avatar_url) &&
    isKnown(value.status, USER_STATUSES) &&
    typeof value.created_at === 'string' &&
    isProviders(value.providers) &&
    typeof value.contact_masked === 'string' &&
    (value.membership === null || isMembership(value.membership))
  );
}

// 计数类的字段：后端的 int64，而且不会是负数。
function isCount(value: unknown): value is number {
  return isInt64(value, 0);
}

function isSummary(value: unknown): value is AdminUserListResponse['summary'] {
  return (
    isRecord(value) &&
    isCount(value.total_users) &&
    isCount(value.granted_members) &&
    isCount(value.granted_timed)
  );
}

// 服务端正常时 data 一定是完整的列表：缺了汇总或总数的响应不能被当成「0 个用户」，
// 字段不全时由调用方按可重试的加载失败处理。limit 与 offset 是回显的生效分页条件，
// 契约里必填（limit 至少为 1），一并核对。
export function isAdminUserListResponse(value: unknown): value is AdminUserListResponse {
  return (
    isRecord(value) &&
    Array.isArray(value.items) &&
    value.items.every(isAdminUserSummary) &&
    isCount(value.total) &&
    isSummary(value.summary) &&
    isInt64(value.limit, 1) &&
    isCount(value.offset)
  );
}
