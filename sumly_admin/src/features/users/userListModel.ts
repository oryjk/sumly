import { remainingDays } from "../../lib/format.ts";
import type {
  AdminMembership,
  AdminUserListQuery,
  AdminUserListSummary,
  AdminUserSummary,
  ChannelFilter,
  HoldingsFilter,
  Provider,
  UserListSort,
  UserTypeFilter,
} from "../../api/adminUsers.ts";
import { channelLabel, userTypeBadge } from "./userProfileModel.ts";

export { channelLabel, userTypeBadge };

export type MemberFilter = "all" | "granted" | "none";
export type StatusFilter = "all" | "active" | "frozen";
export type ProviderFilter = "all" | Provider;

export type UserListFilters = {
  userType: UserTypeFilter;
  member: MemberFilter;
  status: StatusFilter;
  provider: ProviderFilter;
  channel: ChannelFilter;
  holdings: HoldingsFilter;
  sort: UserListSort;
  q: string;
};

/** 搜索关键词的长度上限，与后端一致。 */
export const QUERY_MAX_LENGTH = 64;

export const DEFAULT_FILTERS: UserListFilters = {
  userType: "real",
  member: "all",
  status: "all",
  provider: "all",
  channel: "all",
  holdings: "all",
  sort: "created_desc",
  q: "",
};

export const PAGE_SIZE = 20;

const USER_TYPE_FILTERS: readonly UserTypeFilter[] = ["real", "all", "normal", "internal", "test"];
const MEMBER_FILTERS: readonly MemberFilter[] = ["all", "granted", "none"];
const STATUS_FILTERS: readonly StatusFilter[] = ["all", "active", "frozen"];
const PROVIDER_FILTERS: readonly ProviderFilter[] = ["all", "apple", "phone", "email", "wechat", "google"];
const CHANNEL_FILTERS: readonly ChannelFilter[] = ["all", "appstore", "testflight", "debug", "unknown"];
const HOLDINGS_FILTERS: readonly HoldingsFilter[] = ["all", "yes", "no"];
const SORT_OPTIONS: readonly UserListSort[] = ["created_desc", "active_desc", "holdings_desc"];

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

const CHANNEL_FILTER_LABELS: Record<ChannelFilter, string> = {
  all: "全部渠道",
  appstore: "App Store",
  testflight: "TestFlight",
  debug: "Debug",
  unknown: "未知渠道",
};

const HOLDINGS_FILTER_LABELS: Record<HoldingsFilter, string> = {
  all: "全部记账状态",
  yes: "已记账",
  no: "未记账",
};

const SORT_LABELS: Record<UserListSort, string> = {
  created_desc: "最新注册",
  active_desc: "最近活跃",
  holdings_desc: "记账最多",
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
    user_type: filters.userType,
    member: filters.member,
    status: filters.status,
    provider: filters.provider,
    channel: filters.channel,
    holdings: filters.holdings,
    sort: filters.sort,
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
      userType: readEnum(params.get("user_type"), USER_TYPE_FILTERS, DEFAULT_FILTERS.userType),
      member: readEnum(params.get("member"), MEMBER_FILTERS, DEFAULT_FILTERS.member),
      status: readEnum(params.get("status"), STATUS_FILTERS, DEFAULT_FILTERS.status),
      provider: readEnum(params.get("provider"), PROVIDER_FILTERS, DEFAULT_FILTERS.provider),
      channel: readEnum(params.get("channel"), CHANNEL_FILTERS, DEFAULT_FILTERS.channel),
      holdings: readEnum(params.get("holdings"), HOLDINGS_FILTERS, DEFAULT_FILTERS.holdings),
      sort: readEnum(params.get("sort"), SORT_OPTIONS, DEFAULT_FILTERS.sort),
      q: capQuery(params.get("q") ?? ""),
    },
    page: parsePage(params.get("page")),
  };
}

export function toListSearchParams(filters: UserListFilters, page: number): string {
  const params = new URLSearchParams();
  params.set("user_type", filters.userType);
  params.set("member", filters.member);
  params.set("status", filters.status);
  params.set("provider", filters.provider);
  params.set("channel", filters.channel);
  params.set("holdings", filters.holdings);
  params.set("sort", filters.sort);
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

/** 是否有偏离默认条件的筛选、排序或搜索词；全空白的搜索词不算。 */
export function hasActiveFilters(filters: UserListFilters): boolean {
  return (
    filters.userType !== DEFAULT_FILTERS.userType ||
    filters.member !== DEFAULT_FILTERS.member ||
    filters.status !== DEFAULT_FILTERS.status ||
    filters.provider !== DEFAULT_FILTERS.provider ||
    filters.channel !== DEFAULT_FILTERS.channel ||
    filters.holdings !== DEFAULT_FILTERS.holdings ||
    filters.sort !== DEFAULT_FILTERS.sort ||
    filters.q.trim() !== ""
  );
}

/** 列表为空的两种原因。 */
export type EmptyListKind = "noMatch" | "noUsers";

/**
 * 列表为空时该怎么解释：有筛选或搜索词，或者用户其实存在、只是这一页或这一口径下没有，
 * 都算「没有符合条件的用户」；只有全站没有用户时才是「还没有用户」。
 */
export function emptyListKind(
  total: number,
  filters: UserListFilters,
  totalUsersInSystem?: number,
): EmptyListKind {
  if (hasActiveFilters(filters) || total > 0) {
    return "noMatch";
  }
  if (totalUsersInSystem !== undefined && totalUsersInSystem > 0) {
    return "noMatch";
  }
  return "noUsers";
}

export function isRealUserScope(userType: UserTypeFilter): boolean {
  return userType === "real" || userType === "normal";
}

export function formatPercent(numerator: number, denominator: number): string {
  if (denominator <= 0 || numerator <= 0) {
    return "0%";
  }
  const rounded = Math.round((numerator / denominator) * 1000) / 10;
  return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
}

export type SummaryCardModel = {
  id: string;
  label: string;
  value: string;
  subtext: string;
};

export type SummaryViewModel = {
  scope: "real" | "all";
  scopeLabel: string;
  scopeHint: string;
  cards: SummaryCardModel[];
};

export function buildSummaryCards(
  summary: AdminUserListSummary | null,
  userType: UserTypeFilter,
): SummaryViewModel {
  const realScope = isRealUserScope(userType);
  if (realScope) {
    const realPermanent = summary
      ? Math.max(0, summary.real_granted_members - summary.real_granted_timed)
      : 0;
    return {
      scope: "real",
      scopeLabel: "真实用户口径",
      scopeHint: "顶部指标按真实用户口径统计（已排除内部与测试账号）；内购会员暂未接入",
      cards: [
        {
          id: "real-users",
          label: "真实用户",
          value: summary ? String(summary.real_users) : "—",
          subtext: summary
            ? `共 ${summary.total_users} 账号 · 内部/测试 ${summary.internal_test_users}`
            : "—",
        },
        {
          id: "real-holdings",
          label: "已记账用户",
          value: summary ? String(summary.real_with_holdings) : "—",
          subtext: summary
            ? `占真实用户 ${formatPercent(summary.real_with_holdings, summary.real_users)}`
            : "—",
        },
        {
          id: "real-active",
          label: "近 7 日活跃",
          value: summary ? String(summary.real_active_7d) : "—",
          subtext: summary
            ? `占真实用户 ${formatPercent(summary.real_active_7d, summary.real_users)}`
            : "—",
        },
        {
          id: "real-granted",
          label: "有效赠送会员",
          value: summary ? String(summary.real_granted_members) : "—",
          subtext: summary ? `永久 ${realPermanent} · 限时 ${summary.real_granted_timed}` : "—",
        },
      ],
    };
  }

  const allPermanent = summary
    ? Math.max(0, summary.granted_members - summary.granted_timed)
    : 0;
  return {
    scope: "all",
    scopeLabel: "全站口径",
    scopeHint: "当前正在查看全站/非真实账号，顶部指标以全站口径汇总；内购会员暂未接入",
    cards: [
      {
        id: "total-users",
        label: "总账号数（全站）",
        value: summary ? String(summary.total_users) : "—",
        subtext: summary
          ? `真实 ${summary.real_users} · 内部/测试 ${summary.internal_test_users}`
          : "—",
      },
      {
        id: "real-users",
        label: "真实用户",
        value: summary ? String(summary.real_users) : "—",
        subtext: summary
          ? `占全站 ${formatPercent(summary.real_users, summary.total_users)}`
          : "—",
      },
      {
        id: "real-holdings",
        label: "已记账真实用户",
        value: summary ? String(summary.real_with_holdings) : "—",
        subtext: summary ? `近 7 日活跃 ${summary.real_active_7d}` : "—",
      },
      {
        id: "all-granted",
        label: "全站有效赠送会员",
        value: summary ? String(summary.granted_members) : "—",
        subtext: summary ? `永久 ${allPermanent} · 限时 ${summary.granted_timed}` : "—",
      },
    ],
  };
}

export function holdingsSummaryText(recordCount: number): string {
  return recordCount > 0 ? `已记 ${recordCount} 笔` : "未记账";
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

export function channelFilterLabel(channel: ChannelFilter): string {
  return CHANNEL_FILTER_LABELS[channel];
}

export function holdingsFilterLabel(holdings: HoldingsFilter): string {
  return HOLDINGS_FILTER_LABELS[holdings];
}

export function sortLabel(sort: UserListSort): string {
  return SORT_LABELS[sort];
}
