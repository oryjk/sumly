import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_FILTERS,
  PAGE_SIZE,
  QUERY_MAX_LENGTH,
  emptyListKind,
  fallbackPage,
  filtersToQuery,
  hasActiveFilters,
  membershipBadge,
  normalizeQuery,
  parseListSearchParams,
  providerLabel,
  statusLabel,
  submittedQuery,
  toListSearchParams,
  totalPages,
} from "./userListModel.ts";
import type { AdminMembership } from "../../api/adminUsers.ts";

test("filters map to the backend query with paging", () => {
  assert.deepEqual(
    filtersToQuery({ ...DEFAULT_FILTERS, member: "granted", q: "  阿甲  " }, 3),
    { member: "granted", status: "all", provider: "all", q: "阿甲", limit: PAGE_SIZE, offset: 40 },
  );
});

test("search params round trip and invalid values fall back to defaults", () => {
  const parsed = parseListSearchParams("?member=granted&status=frozen&provider=phone&q=138&page=2");
  assert.deepEqual(parsed.filters, { member: "granted", status: "frozen", provider: "phone", q: "138" });
  assert.equal(parsed.page, 2);
  assert.equal(toListSearchParams(parsed.filters, 2), "?member=granted&status=frozen&provider=phone&q=138&page=2");
  const fallback = parseListSearchParams("?member=maybe&page=abc");
  assert.deepEqual(fallback.filters, DEFAULT_FILTERS);
  assert.equal(fallback.page, 1);
});

test("a query with reserved characters and unicode round trips without loss", () => {
  // 地址里的保留字符、空格、中文与 emoji 写进地址栏再读回来，必须还是同一串；发给接口的 q 也一样。
  const q = "a+b#c&d?e%f 中文😀";
  const filters = {
    ...DEFAULT_FILTERS,
    member: "granted" as const,
    status: "frozen" as const,
    provider: "phone" as const,
    q,
  };
  const search = toListSearchParams(filters, 3);
  // 写进地址时逐个转义：+、#、&、?、% 都不会被地址栏当成自己的语法，空格是 +。
  assert.equal(
    search,
    "?member=granted&status=frozen&provider=phone&q=a%2Bb%23c%26d%3Fe%25f+%E4%B8%AD%E6%96%87%F0%9F%98%80&page=3",
  );
  assert.deepEqual(parseListSearchParams(search), { filters, page: 3 });
  assert.equal(filtersToQuery(filters, 3).q, q);
});

test("total pages is at least one", () => {
  assert.equal(totalPages(0), 1);
  assert.equal(totalPages(PAGE_SIZE), 1);
  assert.equal(totalPages(PAGE_SIZE + 1), 2);
});

test("membership badges distinguish null, permanent, timed, expired and revoked states", () => {
  const now = Date.parse("2026-12-19T00:00:00Z");
  assert.deepEqual(membershipBadge(null, now), { variant: "muted", label: "无会员记录" });
  const permanent: AdminMembership = {
    source: "grant", state: "permanent", granted_at: "2026-12-01T00:00:00Z", expires_at: null, revoked_at: null, reason: "",
  };
  assert.deepEqual(membershipBadge(permanent, now), { variant: "default", label: "赠送·永久" });
  const timed: AdminMembership = { ...permanent, state: "timed", expires_at: "2027-01-18T00:00:00Z" };
  assert.deepEqual(membershipBadge(timed, now), { variant: "default", label: "赠送·限时 · 剩 30 天" });
  const timedNoExpiry: AdminMembership = { ...permanent, state: "timed", expires_at: null };
  assert.deepEqual(membershipBadge(timedNoExpiry, now), { variant: "default", label: "赠送·限时" });
  const expiredState: AdminMembership = {
    ...permanent, state: "expired", expires_at: "2026-12-10T00:00:00Z",
  };
  assert.deepEqual(membershipBadge(expiredState, now), { variant: "muted", label: "赠送·限时 · 已到期" });
  // 永久赠送被撤销时 expires_at 为 null，必须显示灰色「赠送 · 已撤销」，不能落到金色限时分支。
  const revokedPermanent: AdminMembership = {
    ...permanent, state: "revoked", expires_at: null, revoked_at: "2026-12-15T00:00:00Z",
  };
  assert.deepEqual(membershipBadge(revokedPermanent, now), { variant: "muted", label: "赠送 · 已撤销" });
  const revokedTimed: AdminMembership = {
    ...permanent, state: "revoked", expires_at: "2027-01-18T00:00:00Z", revoked_at: "2026-12-15T00:00:00Z",
  };
  assert.deepEqual(membershipBadge(revokedTimed, now), { variant: "muted", label: "赠送 · 已撤销" });
});

test("query text is capped and non-positive pages fall back to the first page", () => {
  assert.equal(QUERY_MAX_LENGTH, 64);
  const capped = "字".repeat(QUERY_MAX_LENGTH);
  const long = `${capped}多出来的`;
  assert.equal(filtersToQuery({ ...DEFAULT_FILTERS, q: long }, 1).q, capped);
  assert.equal(parseListSearchParams(`?q=${encodeURIComponent(long)}`).filters.q, capped);
  assert.equal(toListSearchParams(DEFAULT_FILTERS, 1), "?member=all&status=all&provider=all&q=&page=1");
  assert.deepEqual(parseListSearchParams(""), { filters: DEFAULT_FILTERS, page: 1 });
  for (const page of ["0", "-1", "1.5", "01", "abc", "99999999999999999999"]) {
    assert.equal(parseListSearchParams(`?page=${page}`).page, 1, page);
  }
});

test("capping search text keeps whole characters", () => {
  // 一个码点占两个 UTF-16 码元：按码元截断会留下半个字符。
  const emoji = "😀";
  const capped = emoji.repeat(QUERY_MAX_LENGTH);
  assert.equal(filtersToQuery({ ...DEFAULT_FILTERS, q: emoji.repeat(QUERY_MAX_LENGTH + 6) }, 1).q, capped);
  assert.equal(parseListSearchParams(`?q=${emoji.repeat(QUERY_MAX_LENGTH + 6)}`).filters.q, capped);
});

test("search text is trimmed before it is capped", () => {
  assert.equal(normalizeQuery("   "), "");
  assert.equal(normalizeQuery("  阿甲  "), "阿甲");
  assert.equal(normalizeQuery("字".repeat(QUERY_MAX_LENGTH + 6)), "字".repeat(QUERY_MAX_LENGTH));
  // 全空白的输入规范化后等于没有搜索词（提交时直接不动，见下面 submittedQuery 的测试）。
  assert.equal(
    toListSearchParams({ ...DEFAULT_FILTERS, q: normalizeQuery("   ") }, 1),
    toListSearchParams(DEFAULT_FILTERS, 1),
  );
});

test("submitting whitespace-only search text does nothing", () => {
  // null 表示这次提交不改地址、不翻页，输入框内容保留；当前在不在第 1 页都一样。
  assert.equal(submittedQuery("   "), null);
  assert.equal(submittedQuery(" \n\t"), null);
  assert.equal(submittedQuery("\u3000"), null); // 全角空格也算空白
  // 空输入是一次正常提交：等于清空搜索词。
  assert.equal(submittedQuery(""), "");
  // 有内容的输入照常去掉首尾空白再截到上限。
  assert.equal(submittedQuery("  阿甲  "), "阿甲");
  assert.equal(submittedQuery("字".repeat(QUERY_MAX_LENGTH + 6)), "字".repeat(QUERY_MAX_LENGTH));
});

test("a page past the last one falls back to the last page", () => {
  assert.equal(fallbackPage(0, 24, 9), 2);
  assert.equal(fallbackPage(0, 24, 3), 2);
  assert.equal(fallbackPage(4, 24, 2), null); // 末页本身有数据
  assert.equal(fallbackPage(20, 24, 1), null);
  assert.equal(fallbackPage(4, 24, 9), null); // 本页有数据就不跳，哪怕页码看起来越界
  assert.equal(fallbackPage(0, 0, 1), null); // 没有用户：显示空态，不跳
  assert.equal(fallbackPage(0, 0, 9), null);
  // 总数说这一页应该有数据、接口却返回空列表：停在原地，不跳，也就不会循环。
  assert.equal(fallbackPage(0, 40, 2), null);
});

test("active filters ignore blank search text", () => {
  assert.equal(hasActiveFilters(DEFAULT_FILTERS), false);
  assert.equal(hasActiveFilters({ ...DEFAULT_FILTERS, q: "   " }), false);
  assert.equal(hasActiveFilters({ ...DEFAULT_FILTERS, q: "阿甲" }), true);
  assert.equal(hasActiveFilters({ ...DEFAULT_FILTERS, member: "none" }), true);
  assert.equal(hasActiveFilters({ ...DEFAULT_FILTERS, status: "frozen" }), true);
  assert.equal(hasActiveFilters({ ...DEFAULT_FILTERS, provider: "phone" }), true);
});

test("an empty list says no match unless there are no users at all", () => {
  assert.equal(emptyListKind(0, DEFAULT_FILTERS), "noUsers");
  assert.equal(emptyListKind(0, { ...DEFAULT_FILTERS, q: "   " }), "noUsers");
  assert.equal(emptyListKind(0, { ...DEFAULT_FILTERS, member: "granted" }), "noMatch");
  assert.equal(emptyListKind(0, { ...DEFAULT_FILTERS, q: "阿甲" }), "noMatch");
  // 用户存在、只是本页为空（页码超出范围）
  assert.equal(emptyListKind(24, DEFAULT_FILTERS), "noMatch");
});

test("timed badges count down to expiry and labels name providers and status", () => {
  const now = Date.parse("2026-12-19T00:00:00Z");
  const timed: AdminMembership = {
    source: "grant", state: "timed", granted_at: "2026-12-01T00:00:00Z", expires_at: "2026-12-19T01:00:00Z", revoked_at: null, reason: "",
  };
  assert.deepEqual(membershipBadge(timed, now), { variant: "default", label: "赠送·限时 · 剩 1 天" });
  // 剩余天数对未来时刻至少是 1，0 只出现在已经过期之后。
  const almostExpired: AdminMembership = { ...timed, expires_at: "2026-12-19T00:00:01Z" };
  assert.deepEqual(membershipBadge(almostExpired, now), { variant: "default", label: "赠送·限时 · 剩 1 天" });
  const expired: AdminMembership = { ...timed, expires_at: "2026-12-18T00:00:00Z" };
  assert.deepEqual(membershipBadge(expired, now), { variant: "muted", label: "赠送·限时 · 已到期" });
  assert.deepEqual(
    (["apple", "phone", "email", "wechat", "google"] as const).map(providerLabel),
    ["Apple", "手机号", "邮箱", "微信", "Google"],
  );
  assert.equal(statusLabel("active"), "正常");
  assert.equal(statusLabel("frozen"), "已冻结");
});
