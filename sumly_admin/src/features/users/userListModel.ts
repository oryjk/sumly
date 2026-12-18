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

export function filtersToQuery(filters: UserListFilters, page: number): AdminUserListQuery {
  return {
    member: filters.member,
    status: filters.status,
    provider: filters.provider,
    q: filters.q.trim().slice(0, QUERY_MAX_LENGTH),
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
      q: (params.get("q") ?? "").slice(0, QUERY_MAX_LENGTH),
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

export type MembershipBadge = { variant: "default" | "muted"; label: string };

export function membershipBadge(
  membership: AdminMembership | null,
  now: number = Date.now(),
): MembershipBadge {
  if (!membership) {
    return { variant: "muted", label: "无会员记录" };
  }
  if (membership.state === "permanent") {
    return { variant: "default", label: "赠送·永久" };
  }
  const days = remainingDays(membership.expires_at, now);
  if (days === null) {
    return { variant: "default", label: "赠送·限时" };
  }
  if (days === 0) {
    return { variant: "default", label: "赠送·限时 · 今天到期" };
  }
  return { variant: "default", label: `赠送·限时 · 剩 ${days} 天` };
}

export function providerLabel(provider: Provider): string {
  return PROVIDER_LABELS[provider];
}

export function statusLabel(status: AdminUserSummary["status"]): string {
  return STATUS_LABELS[status];
}
