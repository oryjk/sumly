import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_FILTERS,
  PAGE_SIZE,
  QUERY_MAX_LENGTH,
  filtersToQuery,
  membershipBadge,
  parseListSearchParams,
  providerLabel,
  statusLabel,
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

test("total pages is at least one", () => {
  assert.equal(totalPages(0), 1);
  assert.equal(totalPages(PAGE_SIZE), 1);
  assert.equal(totalPages(PAGE_SIZE + 1), 2);
});

test("membership badges distinguish permanent, timed and no record", () => {
  const now = Date.parse("2026-12-19T00:00:00Z");
  assert.deepEqual(membershipBadge(null, now), { variant: "muted", label: "无会员记录" });
  const permanent: AdminMembership = {
    source: "grant", state: "permanent", granted_at: "2026-12-01T00:00:00Z", expires_at: null, revoked_at: null, reason: "",
  };
  assert.deepEqual(membershipBadge(permanent, now), { variant: "default", label: "赠送·永久" });
  const timed: AdminMembership = { ...permanent, state: "timed", expires_at: "2027-01-18T00:00:00Z" };
  assert.deepEqual(membershipBadge(timed, now), { variant: "default", label: "赠送·限时 · 剩 30 天" });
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

test("timed badges count down to expiry and labels name providers and status", () => {
  const now = Date.parse("2026-12-19T00:00:00Z");
  const timed: AdminMembership = {
    source: "grant", state: "timed", granted_at: "2026-12-01T00:00:00Z", expires_at: "2026-12-19T01:00:00Z", revoked_at: null, reason: "",
  };
  assert.deepEqual(membershipBadge(timed, now), { variant: "default", label: "赠送·限时 · 剩 1 天" });
  const expiring: AdminMembership = { ...timed, expires_at: "2026-12-18T00:00:00Z" };
  assert.deepEqual(membershipBadge(expiring, now), { variant: "default", label: "赠送·限时 · 今天到期" });
  assert.deepEqual(
    (["apple", "phone", "email", "wechat", "google"] as const).map(providerLabel),
    ["Apple", "手机号", "邮箱", "微信", "Google"],
  );
  assert.equal(statusLabel("active"), "正常");
  assert.equal(statusLabel("frozen"), "已冻结");
});
