import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_FILTERS,
  PAGE_SIZE,
  QUERY_MAX_LENGTH,
  buildSummaryCards,
  channelFilterLabel,
  emptyListKind,
  fallbackPage,
  filtersToQuery,
  formatPercent,
  hasActiveFilters,
  holdingsFilterLabel,
  holdingsSummaryText,
  isRealUserScope,
  membershipBadge,
  normalizeQuery,
  parseListSearchParams,
  providerLabel,
  sortLabel,
  statusLabel,
  submittedQuery,
  toListSearchParams,
  totalPages,
} from "./userListModel.ts";
import type { AdminMembership, AdminUserListSummary } from "../../api/adminUsers.ts";

const SAMPLE_SUMMARY: AdminUserListSummary = {
  total_users: 100,
  real_users: 80,
  internal_test_users: 20,
  real_with_holdings: 30,
  real_active_7d: 25,
  granted_members: 10,
  granted_timed: 4,
  real_granted_members: 7,
  real_granted_timed: 2,
};

test("default filters target real users sorted by newest registration", () => {
  assert.deepEqual(DEFAULT_FILTERS, {
    userType: "real",
    member: "all",
    status: "all",
    provider: "all",
    channel: "all",
    holdings: "all",
    sort: "created_desc",
    q: "",
  });
});

test("filters map to the backend query with paging", () => {
  assert.deepEqual(
    filtersToQuery(
      {
        ...DEFAULT_FILTERS,
        userType: "internal",
        member: "granted",
        channel: "testflight",
        holdings: "yes",
        sort: "active_desc",
        q: "  阿甲  ",
      },
      3,
    ),
    {
      user_type: "internal",
      member: "granted",
      status: "all",
      provider: "all",
      channel: "testflight",
      holdings: "yes",
      sort: "active_desc",
      q: "阿甲",
      limit: PAGE_SIZE,
      offset: 40,
    },
  );
});

test("search params round trip and invalid values fall back to defaults", () => {
  const parsed = parseListSearchParams(
    "?user_type=test&member=granted&status=frozen&provider=phone&channel=debug&holdings=no&sort=holdings_desc&q=138&page=2",
  );
  assert.deepEqual(parsed.filters, {
    userType: "test",
    member: "granted",
    status: "frozen",
    provider: "phone",
    channel: "debug",
    holdings: "no",
    sort: "holdings_desc",
    q: "138",
  });
  assert.equal(parsed.page, 2);
  assert.equal(
    toListSearchParams(parsed.filters, 2),
    "?user_type=test&member=granted&status=frozen&provider=phone&channel=debug&holdings=no&sort=holdings_desc&q=138&page=2",
  );

  const fallback = parseListSearchParams(
    "?user_type=invalid&member=maybe&channel=web&holdings=maybe&sort=random&page=abc",
  );
  assert.deepEqual(fallback.filters, DEFAULT_FILTERS);
  assert.equal(fallback.page, 1);
});

test("a query with reserved characters and unicode round trips without loss", () => {
  const q = "a+b#c&d?e%f 中文😀";
  const filters = {
    ...DEFAULT_FILTERS,
    userType: "all" as const,
    member: "granted" as const,
    status: "frozen" as const,
    provider: "phone" as const,
    q,
  };
  const search = toListSearchParams(filters, 3);
  assert.deepEqual(parseListSearchParams(search), { filters, page: 3 });
  assert.equal(filtersToQuery(filters, 3).q, q);
});

test("total pages is at least one", () => {
  assert.equal(totalPages(0), 1);
  assert.equal(totalPages(PAGE_SIZE), 1);
  assert.equal(totalPages(PAGE_SIZE + 1), 2);
});

test("formatPercent handles zero denominators and rounds cleanly", () => {
  assert.equal(formatPercent(0, 0), "0%");
  assert.equal(formatPercent(5, 0), "0%");
  assert.equal(formatPercent(0, 10), "0%");
  assert.equal(formatPercent(1, 2), "50%");
  assert.equal(formatPercent(1, 3), "33.3%");
  assert.equal(formatPercent(30, 80), "37.5%");
});

test("buildSummaryCards switches cleanly between real-user scope and site-wide scope", () => {
  assert.equal(isRealUserScope("real"), true);
  assert.equal(isRealUserScope("normal"), true);
  assert.equal(isRealUserScope("all"), false);
  assert.equal(isRealUserScope("internal"), false);
  assert.equal(isRealUserScope("test"), false);

  const realView = buildSummaryCards(SAMPLE_SUMMARY, "real");
  assert.equal(realView.scope, "real");
  assert.equal(realView.cards.length, 4);
  assert.deepEqual(
    realView.cards.map((card) => [card.label, card.value, card.subtext]),
    [
      ["真实用户", "80", "共 100 账号 · 内部/测试 20"],
      ["已记账用户", "30", "占真实用户 37.5%"],
      ["近 7 日活跃", "25", "占真实用户 31.3%"],
      ["有效赠送会员", "7", "永久 5 · 限时 2"],
    ],
  );

  const allView = buildSummaryCards(SAMPLE_SUMMARY, "all");
  assert.equal(allView.scope, "all");
  assert.deepEqual(
    allView.cards.map((card) => [card.label, card.value, card.subtext]),
    [
      ["总账号数（全站）", "100", "真实 80 · 内部/测试 20"],
      ["真实用户", "80", "占全站 80%"],
      ["已记账真实用户", "30", "近 7 日活跃 25"],
      ["全站有效赠送会员", "10", "永久 6 · 限时 4"],
    ],
  );

  // 分母为 0 时显示 0%
  const zeroSummary: AdminUserListSummary = {
    total_users: 0,
    real_users: 0,
    internal_test_users: 0,
    real_with_holdings: 0,
    real_active_7d: 0,
    granted_members: 0,
    granted_timed: 0,
    real_granted_members: 0,
    real_granted_timed: 0,
  };
  const zeroReal = buildSummaryCards(zeroSummary, "real");
  assert.equal(zeroReal.cards[1]?.subtext, "占真实用户 0%");

  // 首次加载中 summary 为 null
  const loading = buildSummaryCards(null, "real");
  assert.equal(loading.cards[0]?.value, "—");
  assert.equal(loading.cards[0]?.subtext, "—");
});

test("membership badges distinguish null, permanent, timed, expired and revoked states", () => {
  const now = Date.parse("2026-12-19T00:00:00Z");
  assert.deepEqual(membershipBadge(null, now), { variant: "muted", label: "无会员记录" });
  const permanent: AdminMembership = {
    source: "grant",
    state: "permanent",
    granted_at: "2026-12-01T00:00:00Z",
    expires_at: null,
    revoked_at: null,
    reason: "",
  };
  assert.deepEqual(membershipBadge(permanent, now), { variant: "default", label: "赠送·永久" });
  const timed: AdminMembership = { ...permanent, state: "timed", expires_at: "2027-01-18T00:00:00Z" };
  assert.deepEqual(membershipBadge(timed, now), { variant: "default", label: "赠送·限时 · 剩 30 天" });
  const timedNoExpiry: AdminMembership = { ...permanent, state: "timed", expires_at: null };
  assert.deepEqual(membershipBadge(timedNoExpiry, now), { variant: "default", label: "赠送·限时" });
  const expiredState: AdminMembership = {
    ...permanent,
    state: "expired",
    expires_at: "2026-12-10T00:00:00Z",
  };
  assert.deepEqual(membershipBadge(expiredState, now), { variant: "muted", label: "赠送·限时 · 已到期" });
  const revokedPermanent: AdminMembership = {
    ...permanent,
    state: "revoked",
    expires_at: null,
    revoked_at: "2026-12-15T00:00:00Z",
  };
  assert.deepEqual(membershipBadge(revokedPermanent, now), { variant: "muted", label: "赠送 · 已撤销" });
});

test("query text is capped and non-positive pages fall back to the first page", () => {
  assert.equal(QUERY_MAX_LENGTH, 64);
  const capped = "字".repeat(QUERY_MAX_LENGTH);
  const long = `${capped}多出来的`;
  assert.equal(filtersToQuery({ ...DEFAULT_FILTERS, q: long }, 1).q, capped);
  assert.equal(parseListSearchParams(`?q=${encodeURIComponent(long)}`).filters.q, capped);
  assert.deepEqual(parseListSearchParams(""), { filters: DEFAULT_FILTERS, page: 1 });
  for (const page of ["0", "-1", "1.5", "01", "abc", "99999999999999999999"]) {
    assert.equal(parseListSearchParams(`?page=${page}`).page, 1, page);
  }
});

test("capping search text keeps whole characters and trims whitespace", () => {
  const emoji = "😀";
  const capped = emoji.repeat(QUERY_MAX_LENGTH);
  assert.equal(filtersToQuery({ ...DEFAULT_FILTERS, q: emoji.repeat(QUERY_MAX_LENGTH + 6) }, 1).q, capped);
  assert.equal(normalizeQuery("   "), "");
  assert.equal(normalizeQuery("  阿甲  "), "阿甲");
  assert.equal(submittedQuery("   "), null);
  assert.equal(submittedQuery("\u3000"), null);
  assert.equal(submittedQuery(""), "");
  assert.equal(submittedQuery("  阿甲  "), "阿甲");
});

test("a page past the last one falls back to the last page", () => {
  assert.equal(fallbackPage(0, 24, 9), 2);
  assert.equal(fallbackPage(0, 24, 3), 2);
  assert.equal(fallbackPage(4, 24, 2), null);
  assert.equal(fallbackPage(0, 0, 1), null);
  assert.equal(fallbackPage(0, 40, 2), null);
});

test("active filters and emptyListKind cover all filter dimensions", () => {
  assert.equal(hasActiveFilters(DEFAULT_FILTERS), false);
  assert.equal(hasActiveFilters({ ...DEFAULT_FILTERS, q: "   " }), false);
  assert.equal(hasActiveFilters({ ...DEFAULT_FILTERS, userType: "all" }), true);
  assert.equal(hasActiveFilters({ ...DEFAULT_FILTERS, channel: "appstore" }), true);
  assert.equal(hasActiveFilters({ ...DEFAULT_FILTERS, holdings: "yes" }), true);
  assert.equal(hasActiveFilters({ ...DEFAULT_FILTERS, sort: "active_desc" }), true);
  assert.equal(hasActiveFilters({ ...DEFAULT_FILTERS, member: "none" }), true);
  assert.equal(hasActiveFilters({ ...DEFAULT_FILTERS, status: "frozen" }), true);
  assert.equal(hasActiveFilters({ ...DEFAULT_FILTERS, provider: "phone" }), true);

  assert.equal(emptyListKind(0, DEFAULT_FILTERS, 0), "noUsers");
  assert.equal(emptyListKind(0, DEFAULT_FILTERS, 3), "noMatch");
  assert.equal(emptyListKind(0, { ...DEFAULT_FILTERS, member: "granted" }, 0), "noMatch");
  assert.equal(emptyListKind(24, DEFAULT_FILTERS, 24), "noMatch");
});

test("labels cover holdings, channels, sorts, providers and statuses", () => {
  assert.equal(holdingsSummaryText(0), "未记账");
  assert.equal(holdingsSummaryText(6), "已记 6 笔");
  assert.equal(holdingsFilterLabel("all"), "全部记账状态");
  assert.equal(holdingsFilterLabel("yes"), "已记账");
  assert.equal(holdingsFilterLabel("no"), "未记账");
  assert.equal(channelFilterLabel("appstore"), "App Store");
  assert.equal(channelFilterLabel("testflight"), "TestFlight");
  assert.equal(channelFilterLabel("debug"), "Debug");
  assert.equal(channelFilterLabel("unknown"), "未知渠道");
  assert.equal(sortLabel("created_desc"), "最新注册");
  assert.equal(sortLabel("active_desc"), "最近活跃");
  assert.equal(sortLabel("holdings_desc"), "记账最多");
  assert.deepEqual(
    (["apple", "phone", "email", "wechat", "google"] as const).map(providerLabel),
    ["Apple", "手机号", "邮箱", "微信", "Google"],
  );
  assert.equal(statusLabel("active"), "正常");
  assert.equal(statusLabel("frozen"), "已冻结");
});
