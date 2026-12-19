import { remainingDays } from "../../lib/format.ts";
import type {
  AdminMembership,
  AdminUserListQuery,
  AdminUserSummary,
  Provider,
} from "../../api/adminUsers.ts";

export type MemberFilter = "all" | "granted" | "none";
export type StatusFilter = "all" | "active" | "frozen";
export type ProviderFilter = "all" | Provider;

export type UserListFilters = {
  member: MemberFilter;
  status: StatusFilter;
  provider: ProviderFilter;
  q: string;
};

/** 搜索关键词的长度上限，与后端一致。 */
export const QUERY_MAX_LENGTH = 64;

export const DEFAULT_FILTERS: UserListFilters = { member: "all", status: "all", provider: "all", q: "" };

export const PAGE_SIZE = 20;

const MEMBER_FILTERS: readonly MemberFilter[] = ["all", "granted", "none"];
const STATUS_FILTERS: readonly StatusFilter[] = ["all", "active", "frozen"];
const PROVIDER_FILTERS: readonly ProviderFilter[] = ["all", "apple", "phone", "email", "wechat", "google"];

const PROVIDER_LABELS: Record<Provider, string> = {
  apple: "Apple",
  phone: "手机号",
  email: "邮箱",
  wechat: "微信",
  google: "Google",
};

const STATUS_LABELS: Record<AdminUserSummary["status"], string> = {
  active: "正常",
  frozen: "已冻结",
};

/** 截到长度上限。按码点截而不是按 UTF-16 码元截，不会把代理对切成半个字符。 */
function capQuery(text: string): string {
  return Array.from(text).slice(0, QUERY_MAX_LENGTH).join("");
}

/** 把输入框里的文字变成搜索词：去掉首尾空白，再截到上限。全空白的输入等于没有搜索词。 */
export function normalizeQuery(text: string): string {
  return capQuery(text.trim());
}

/**
 * 搜索框提交后要写进地址的搜索词。输入有内容但只有空白时返回 null：这次提交什么都不做，
 * 地址栏不动（哪怕当前不在第 1 页），输入框里的内容也原样保留。
 */
export function submittedQuery(draft: string): string | null {
  if (draft !== "" && draft.trim() === "") {
    return null;
  }
  return normalizeQuery(draft);
}

export function filtersToQuery(filters: UserListFilters, page: number): AdminUserListQuery {
  return {
    member: filters.member,
    status: filters.status,
    provider: filters.provider,
    q: normalizeQuery(filters.q),
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  };
}

function readEnum<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  return allowed.find((item) => item === value) ?? fallback;
}

function parsePage(value: string | null): number {
  if (value === null || !/^[1-9]\d*$/.test(value)) {
    return 1;
  }
  const page = Number(value);
  return Number.isSafeInteger(page) ? page : 1;
}

export function parseListSearchParams(search: string): { filters: UserListFilters; page: number } {
  const params = new URLSearchParams(search);
  return {
    filters: {
      member: readEnum(params.get("member"), MEMBER_FILTERS, "all"),
      status: readEnum(params.get("status"), STATUS_FILTERS, "all"),
      provider: readEnum(params.get("provider"), PROVIDER_FILTERS, "all"),
      q: capQuery(params.get("q") ?? ""),
    },
    page: parsePage(params.get("page")),
  };
}

export function toListSearchParams(filters: UserListFilters, page: number): string {
  const params = new URLSearchParams();
  params.set("member", filters.member);
  params.set("status", filters.status);
  params.set("provider", filters.provider);
  params.set("q", filters.q);
  params.set("page", String(page));
  return `?${params.toString()}`;
}

export function totalPages(total: number): number {
  return Math.max(1, Math.ceil(total / PAGE_SIZE));
}

/**
 * 本页为空、用户总数却大于 0，而且当前页已经在最后一页之后时，返回应回到的最后一页页码；
 * 其余情况返回 null。筛选命中空结果、页码没有越界、全站没有用户时都不跳转，
 * 所以不会来回循环。
 */
export function fallbackPage(itemCount: number, total: number, page: number): number | null {
  if (itemCount > 0 || total <= 0) {
    return null;
  }
  const last = totalPages(total);
  return page > last ? last : null;
}

/** 是否有生效的筛选或搜索词；全空白的搜索词不算。 */
export function hasActiveFilters(filters: UserListFilters): boolean {
  return (
    filters.member !== "all" ||
    filters.status !== "all" ||
    filters.provider !== "all" ||
    filters.q.trim() !== ""
  );
}

/** 列表为空的两种原因。 */
export type EmptyListKind = "noMatch" | "noUsers";

/**
 * 列表为空时该怎么解释：有筛选或搜索词，或者用户其实存在、只是这一页没有（页码超出范围），
 * 都算「没有符合条件的用户」；只有全站没有用户时才是「还没有用户」。
 */
export function emptyListKind(total: number, filters: UserListFilters): EmptyListKind {
  return hasActiveFilters(filters) || total > 0 ? "noMatch" : "noUsers";
}

export type MembershipBadge = { variant: "default" | "muted"; label: string };

export function membershipBadge(
  membership: AdminMembership | null,
  now: number = Date.now(),
): MembershipBadge {
  if (!membership) {
    return { variant: "muted", label: "无会员记录" };
  }
  if (membership.state === "revoked") {
    return { variant: "muted", label: "赠送 · 已撤销" };
  }
  if (membership.state === "expired") {
    return { variant: "muted", label: "赠送·限时 · 已到期" };
  }
  if (membership.state === "permanent") {
    return { variant: "default", label: "赠送·永久" };
  }
  const days = remainingDays(membership.expires_at, now);
  if (days === null) {
    return { variant: "default", label: "赠送·限时" };
  }
  if (days === 0) {
    // 剩余天数向上取整，未来时刻至少是 1；0 只表示已经过期。
    return { variant: "muted", label: "赠送·限时 · 已到期" };
  }
  return { variant: "default", label: `赠送·限时 · 剩 ${days} 天` };
}

export function providerLabel(provider: Provider): string {
  return PROVIDER_LABELS[provider];
}

export function statusLabel(status: AdminUserSummary["status"]): string {
  return STATUS_LABELS[status];
}
