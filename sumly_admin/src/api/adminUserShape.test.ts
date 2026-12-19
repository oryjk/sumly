import assert from "node:assert/strict";
import test from "node:test";
import { inspect } from "node:util";

import {
  isAdminUserDetail,
  isAdminUserListResponse,
  isAdminUserSummary,
  isUpdateUserProfileResponse,
  isUpdateUserStatusResponse,
} from "./adminUserShape.ts";

const GRANTED_AT = "2026-12-01T03:00:00Z";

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
    user_type: "normal",
    user_type_source: "default",
    admin_note: "",
    profile_updated_by: "",
    profile_updated_at: null,
    is_dev_openid: false,
    client_channel: null,
    holdings: {
      has_snapshot: false,
      ledger_count: 0,
      record_count: 0,
      revision: 0,
      updated_at: null,
    },
    last_active_at: null,
    feedback_count: 0,
    recent_feedbacks: [],
    operation_logs: [],
  };
}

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

function shown(value: unknown): string {
  return inspect(value);
}

test("a complete detail is accepted", () => {
  assert.equal(isAdminUserDetail(validDetail()), true);
});

test("every nullable and expanded detail field accepts valid values", () => {
  const filled = validDetail();
  filled.avatar_url = "https://example.com/avatar.png";
  filled.real_name = "王小明";
  filled.status = "frozen";
  filled.identities = [{ provider: "wechat", masked: "****cd34", linked_email_masked: null }];
  filled.user_type = "internal";
  filled.user_type_source = "manual";
  filled.admin_note = "创始人主力测试机";
  filled.profile_updated_by = "admin";
  filled.profile_updated_at = "2026-12-18T09:00:00Z";
  filled.is_dev_openid = true;
  filled.client_channel = {
    first: "testflight",
    last: "appstore",
    last_seen_at: "2026-12-19T01:00:00Z",
  };
  filled.holdings = {
    has_snapshot: true,
    ledger_count: 2,
    record_count: 14,
    revision: 8,
    updated_at: "2026-12-19T02:00:00Z",
  };
  filled.last_active_at = "2026-12-19T02:00:00Z";
  filled.feedback_count = 1;
  filled.recent_feedbacks = [
    {
      id: 9,
      category: "suggestion",
      content_preview: "希望增加克重曲线",
      status: "new",
      created_at: "2026-12-18T08:00:00Z",
    },
  ];
  filled.operation_logs = [
    {
      id: 11,
      admin_username: "admin",
      action: "user_profile.update",
      note: "标记内部账号",
      created_at: "2026-12-18T09:00:00Z",
    },
  ];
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

test("detail user_type, user_type_source and client_channel reject unknown or prototype keys", () => {
  for (const userType of ["real", "admin", "toString", "constructor", "", null]) {
    assert.equal(isAdminUserDetail({ ...validDetail(), user_type: userType }), false, shown(userType));
  }
  for (const source of ["auto", "constructor", "", null]) {
    assert.equal(isAdminUserDetail({ ...validDetail(), user_type_source: source }), false, shown(source));
  }
  const badChannels = [
    "appstore",
    {},
    { first: "appstore", last: "unknown", last_seen_at: "2026-12-19T00:00:00Z" },
    { first: "constructor", last: "appstore", last_seen_at: "2026-12-19T00:00:00Z" },
    { first: "appstore", last: "debug", last_seen_at: null },
  ];
  for (const channel of badChannels) {
    assert.equal(isAdminUserDetail({ ...validDetail(), client_channel: channel }), false, shown(channel));
  }
});

test("detail holdings, feedbacks and operation logs validate nested fields", () => {
  const badHoldings = [
    null,
    {},
    { has_snapshot: "yes", ledger_count: 0, record_count: 0, revision: 0, updated_at: null },
    { has_snapshot: true, ledger_count: -1, record_count: 0, revision: 0, updated_at: null },
    { has_snapshot: true, ledger_count: 1, record_count: 1.5, revision: 0, updated_at: null },
    { has_snapshot: true, ledger_count: 1, record_count: 1, revision: 0, updated_at: 123 },
  ];
  for (const holdings of badHoldings) {
    assert.equal(isAdminUserDetail({ ...validDetail(), holdings }), false, shown(holdings));
  }

  const goodFeedback = {
    id: 1,
    category: "bug",
    content_preview: "闪退",
    status: "new",
    created_at: "2026-12-19T00:00:00Z",
  };
  for (const badFeedback of [null, {}, { ...goodFeedback, id: 0 }, { ...goodFeedback, status: 1 }]) {
    assert.equal(
      isAdminUserDetail({ ...validDetail(), recent_feedbacks: [goodFeedback, badFeedback] }),
      false,
      shown(badFeedback),
    );
  }

  const goodLog = {
    id: 1,
    admin_username: "admin",
    action: "user_status.freeze",
    note: "异常",
    created_at: "2026-12-19T00:00:00Z",
  };
  for (const badLog of [null, {}, { ...goodLog, id: 0 }, { ...goodLog, note: null }]) {
    assert.equal(
      isAdminUserDetail({ ...validDetail(), operation_logs: [goodLog, badLog] }),
      false,
      shown(badLog),
    );
  }
});

test("an unknown account status is rejected", () => {
  for (const status of ["disabled", "ACTIVE", "", "toString", 1]) {
    assert.equal(isAdminUserDetail({ ...validDetail(), status }), false, shown(status));
  }
});

test("membership states and sources are only the known values", () => {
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

// ---- 用户列表 ----

function validSummary(): Record<string, unknown> {
  return {
    id: 123,
    nickname: "小明",
    avatar_url: null,
    status: "active",
    created_at: "2026-11-02T08:12:33Z",
    providers: ["apple", "phone"],
    contact_masked: "138****5678",
    membership: null,
    user_type: "normal",
    user_type_source: "default",
    admin_note: "",
    client_channel: "appstore",
    holdings: {
      record_count: 6,
      revision: 3,
      updated_at: "2026-12-18T10:00:00Z",
    },
    last_active_at: "2026-12-19T02:00:00Z",
    feedback_count: 1,
  };
}

function validListSummary(): Record<string, unknown> {
  return {
    total_users: 132,
    real_users: 120,
    internal_test_users: 12,
    real_with_holdings: 48,
    real_active_7d: 35,
    granted_members: 4,
    granted_timed: 1,
    real_granted_members: 3,
    real_granted_timed: 1,
  };
}

function validList(): Record<string, unknown> {
  return {
    items: [validSummary()],
    total: 1,
    summary: validListSummary(),
    limit: 20,
    offset: 0,
  };
}

test("a complete list is accepted", () => {
  assert.equal(isAdminUserListResponse(validList()), true);
  assert.equal(isAdminUserListResponse({ ...validList(), items: [], total: 0 }), true);
  assert.equal(
    isAdminUserListResponse({
      ...validList(),
      items: [
        {
          ...validSummary(),
          providers: [],
          contact_masked: "",
          client_channel: null,
          last_active_at: null,
          holdings: { record_count: 0, revision: 0, updated_at: null },
        },
      ],
    }),
    true,
  );
});

test("a list or summary missing any field is rejected", () => {
  for (const field of Object.keys(validList())) {
    const list = validList();
    delete list[field];
    assert.equal(isAdminUserListResponse(list), false, field);
  }
  for (const field of Object.keys(validListSummary())) {
    const summary = validListSummary();
    delete summary[field];
    assert.equal(isAdminUserListResponse({ ...validList(), summary }), false, field);
    for (const value of [undefined, null, "1", 1.5, -1, NaN]) {
      const mistyped = validListSummary();
      mistyped[field] = value;
      assert.equal(isAdminUserListResponse({ ...validList(), summary: mistyped }), false, `${field} ${shown(value)}`);
    }
  }
});

test("a summary item missing any field or with invalid incremental values is rejected", () => {
  assert.equal(isAdminUserSummary(validSummary()), true);
  for (const field of Object.keys(validSummary())) {
    const item = validSummary();
    delete item[field];
    assert.equal(isAdminUserSummary(item), false, field);
    assert.equal(isAdminUserListResponse({ ...validList(), items: [item] }), false, field);
  }

  const badItems = [
    { ...validSummary(), user_type: "real" },
    { ...validSummary(), user_type_source: "manual_override" },
    { ...validSummary(), admin_note: null },
    { ...validSummary(), client_channel: "unknown" },
    { ...validSummary(), holdings: { record_count: -1, revision: 0, updated_at: null } },
    { ...validSummary(), holdings: { record_count: 0, revision: 0, updated_at: 123 } },
    { ...validSummary(), last_active_at: 123 },
    { ...validSummary(), feedback_count: -1 },
  ];
  for (const item of badItems) {
    assert.equal(isAdminUserListResponse({ ...validList(), items: [validSummary(), item] }), false, shown(item));
  }
});

// ---- 写接口响应守卫 ----

test("isUpdateUserProfileResponse validates profile update response", () => {
  const valid = {
    user_type: "internal",
    user_type_source: "manual",
    admin_note: "内部测试",
    profile_updated_by: "admin",
    profile_updated_at: "2026-12-19T03:00:00Z",
  };
  assert.equal(isUpdateUserProfileResponse(valid), true);
  assert.equal(isUpdateUserProfileResponse({ ...valid, profile_updated_at: null }), true);
  for (const field of Object.keys(valid)) {
    const missing: Record<string, unknown> = { ...valid };
    delete missing[field];
    assert.equal(isUpdateUserProfileResponse(missing), false, field);
  }
  assert.equal(isUpdateUserProfileResponse({ ...valid, user_type: "other" }), false);
  assert.equal(isUpdateUserProfileResponse({ ...valid, user_type_source: "toString" }), false);
});

test("isUpdateUserStatusResponse validates status update response", () => {
  assert.equal(
    isUpdateUserStatusResponse({ status: "frozen", updated_at: "2026-12-19T03:00:00Z" }),
    true,
  );
  assert.equal(
    isUpdateUserStatusResponse({ status: "active", updated_at: "2026-12-19T03:00:00Z" }),
    true,
  );
  assert.equal(isUpdateUserStatusResponse({ status: "disabled", updated_at: "2026-12-19T03:00:00Z" }), false);
  assert.equal(isUpdateUserStatusResponse({ status: "frozen", updated_at: null }), false);
  assert.equal(isUpdateUserStatusResponse(null), false);
});
