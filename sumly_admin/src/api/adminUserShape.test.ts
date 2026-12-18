import assert from "node:assert/strict";
import test from "node:test";
import { inspect } from "node:util";

import { isAdminUserDetail } from "./adminUserShape.ts";

const GRANTED_AT = "2026-12-01T03:00:00Z";

// 与 docs/openapi.yaml 里 AdminUserDetailResponse 的示例同形：服务端正常时的最小完整样本。
function validDetail(): Record<string, unknown> {
  return {
    id: 123,
    nickname: "小明",
    avatar_url: null,
    real_name: null,
    status: "active",
    created_at: "2026-11-02T08:12:33Z",
    updated_at: "2026-11-03T01:00:00Z",
    identities: [
      { provider: "apple", masked: "****ab12", linked_email_masked: "a***@x.com" },
      { provider: "email", masked: "a***@x.com", linked_email_masked: null },
    ],
    membership: null,
    sessions: { active_count: 2, last_authenticated_at: "2026-12-18T12:00:00Z" },
  };
}

// 一条永久赠送的记录，只换与用例有关的字段。
function membership(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    source: "grant",
    state: "permanent",
    granted_at: GRANTED_AT,
    expires_at: null,
    revoked_at: null,
    reason: "活动赠送",
    ...overrides,
  };
}

// 断言失败时的说明：被改动的那个值。
function shown(value: unknown): string {
  return inspect(value);
}

test("a complete detail is accepted", () => {
  assert.equal(isAdminUserDetail(validDetail()), true);
});

test("every nullable field may hold a value or null", () => {
  const filled = validDetail();
  filled.avatar_url = "https://example.com/avatar.png";
  filled.real_name = "王小明";
  filled.status = "frozen";
  filled.identities = [{ provider: "wechat", masked: "****cd34", linked_email_masked: null }];
  assert.equal(isAdminUserDetail(filled), true);

  const empty = validDetail();
  empty.identities = [];
  empty.sessions = { active_count: 0, last_authenticated_at: null };
  assert.equal(isAdminUserDetail(empty), true);
});

test("no membership record is null", () => {
  assert.equal(isAdminUserDetail({ ...validDetail(), membership: null }), true);
});

test("each of the four membership states is accepted", () => {
  const records = [
    membership({ expires_at: null }),
    membership({ state: "timed", expires_at: "2027-01-31T15:59:59Z" }),
    membership({ state: "expired", expires_at: "2026-12-18T15:59:59Z" }),
    membership({ state: "revoked", expires_at: null, revoked_at: GRANTED_AT }),
  ];
  for (const record of records) {
    assert.equal(isAdminUserDetail({ ...validDetail(), membership: record }), true, shown(record));
  }
});

test("data that is not a detail object is rejected", () => {
  for (const data of [null, undefined, [], [validDetail()], "user", 123, {}]) {
    assert.equal(isAdminUserDetail(data), false, shown(data));
  }
});

test("a detail missing any field is rejected", () => {
  for (const field of Object.keys(validDetail())) {
    const detail = validDetail();
    delete detail[field];
    assert.equal(isAdminUserDetail(detail), false, field);
  }
});

test("the id must be a positive integer", () => {
  for (const id of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, NaN, Infinity, "123", null]) {
    assert.equal(isAdminUserDetail({ ...validDetail(), id }), false, `id ${shown(id)}`);
  }
});

test("a real name must be a string or null", () => {
  assert.equal(isAdminUserDetail({ ...validDetail(), real_name: "王小明" }), true);
  for (const realName of [42, true, {}, undefined]) {
    assert.equal(isAdminUserDetail({ ...validDetail(), real_name: realName }), false, shown(realName));
  }
});

test("an unknown account status is rejected", () => {
  for (const status of ["disabled", "ACTIVE", "", "toString", 1]) {
    assert.equal(isAdminUserDetail({ ...validDetail(), status }), false, shown(status));
  }
});

test("nickname, avatar and timestamps must have the right types", () => {
  for (const field of ["nickname", "created_at", "updated_at"]) {
    for (const value of [null, undefined, 1793962800000]) {
      assert.equal(isAdminUserDetail({ ...validDetail(), [field]: value }), false, `${field} ${shown(value)}`);
    }
  }
  for (const avatar of [undefined, 5, false]) {
    assert.equal(isAdminUserDetail({ ...validDetail(), avatar_url: avatar }), false, shown(avatar));
  }
});

test("a missing or non-array identity list is rejected", () => {
  // 最后一项长得像数组（有 length 与下标），但不是数组。
  const arrayLike = { length: 1, 0: { provider: "apple", masked: "****ab12", linked_email_masked: null } };
  for (const identities of [undefined, null, {}, "apple", arrayLike]) {
    assert.equal(isAdminUserDetail({ ...validDetail(), identities }), false, shown(identities));
  }
});

test("an identity list with a malformed entry is rejected", () => {
  const good = { provider: "apple", masked: "****ab12", linked_email_masked: "a***@x.com" };
  const bad = [
    null,
    "apple",
    {},
    { provider: "apple", masked: "****ab12" },
    { provider: "apple", masked: 7, linked_email_masked: null },
    { provider: "apple", masked: "****ab12", linked_email_masked: 7 },
    { provider: "github", masked: "****ab12", linked_email_masked: null },
    { provider: "constructor", masked: "****ab12", linked_email_masked: null },
  ];
  for (const identity of bad) {
    // 坏项排在正常项后面：每一项都要检查，不能只看第一项。
    assert.equal(isAdminUserDetail({ ...validDetail(), identities: [good, identity] }), false, shown(identity));
  }
});

test("a membership record that is neither null nor an object is rejected", () => {
  for (const record of ["permanent", 0, [], undefined]) {
    assert.equal(isAdminUserDetail({ ...validDetail(), membership: record }), false, shown(record));
  }
});

test("a membership record missing any field is rejected", () => {
  for (const field of Object.keys(membership())) {
    const record = membership();
    delete record[field];
    assert.equal(isAdminUserDetail({ ...validDetail(), membership: record }), false, field);
  }
});

test("membership states and sources are only the known values", () => {
  // 继承自 Object.prototype 的键不算已知值：`state in HEADLINES` 对 "toString"、"constructor" 也为真。
  for (const state of ["toString", "constructor", "__proto__", "hasOwnProperty", "valueOf", "permanent ", "TIMED"]) {
    assert.equal(
      isAdminUserDetail({ ...validDetail(), membership: membership({ state }) }),
      false,
      shown(state),
    );
  }
  for (const source of ["purchase", "constructor", ""]) {
    assert.equal(
      isAdminUserDetail({ ...validDetail(), membership: membership({ source }) }),
      false,
      shown(source),
    );
  }
});

test("membership times and reason must have the right types", () => {
  // granted_at 后端总是给出字符串（admin_handler.go 的 GrantedAt string），其余两个时间可以是 null。
  const records = [
    membership({ granted_at: null }),
    membership({ granted_at: 1793962800000 }),
    membership({ expires_at: 1793962800000 }),
    membership({ expires_at: undefined }),
    membership({ revoked_at: false }),
    membership({ reason: 42 }),
    membership({ reason: null }),
    membership({ reason: undefined }),
  ];
  for (const record of records) {
    assert.equal(isAdminUserDetail({ ...validDetail(), membership: record }), false, shown(record));
  }
});

test("sessions with a missing or mistyped field are rejected", () => {
  const samples = [
    undefined,
    null,
    {},
    { active_count: 2 },
    { last_authenticated_at: null },
    { active_count: "2", last_authenticated_at: null },
    { active_count: 1.5, last_authenticated_at: null },
    { active_count: -1, last_authenticated_at: null },
    { active_count: 2, last_authenticated_at: 1793962800000 },
    { active_count: 2, last_authenticated_at: undefined },
  ];
  for (const sessions of samples) {
    assert.equal(isAdminUserDetail({ ...validDetail(), sessions }), false, shown(sessions));
  }
});
