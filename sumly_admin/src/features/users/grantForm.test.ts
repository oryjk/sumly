import assert from "node:assert/strict";
import test from "node:test";

import type { AdminMembership } from "../../api/adminUsers.ts";
import {
  MAX_REASON_LENGTH,
  buildGrantPayload,
  fieldErrorMessage,
  hasActiveGrant,
  initialGrantFormValues,
  locateServerError,
  validateGrantForm,
  validateReason,
} from "./grantForm.ts";

const NOW = Date.parse("2026-12-19T08:00:00Z");

// datetime-local 的值是本地时间，按运行机器的时区生成，测试不依赖时区。
function toLocalInput(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

test("reason is trimmed and bounded", () => {
  assert.equal(validateReason("  活动赠送  "), null);
  assert.equal(validateReason("   "), "请填写原因");
  assert.equal(validateReason("字".repeat(MAX_REASON_LENGTH + 1)), `原因最多 ${MAX_REASON_LENGTH} 个字`);
});

test("a reason of exactly the maximum length passes", () => {
  const reason = "字".repeat(MAX_REASON_LENGTH);
  assert.equal(validateReason(reason), null);
  assert.deepEqual(buildGrantPayload({ kind: "permanent", expiresLocal: "", reason }, NOW), {
    expires_at: null,
    reason,
  });
});

test("permanent grant only needs a reason", () => {
  assert.deepEqual(
    buildGrantPayload({ kind: "permanent", expiresLocal: "", reason: "活动赠送" }, NOW),
    { expires_at: null, reason: "活动赠送" },
  );
});

test("timed grant requires a future local datetime", () => {
  const late = { kind: "timed" as const, expiresLocal: toLocalInput(NOW - 60_000), reason: "活动赠送" };
  assert.deepEqual(validateGrantForm(late, NOW), { expires_at: "到期时间必须晚于当前时间" });
  const ok = { kind: "timed" as const, expiresLocal: toLocalInput(NOW + 30 * 86_400_000), reason: "活动赠送" };
  assert.deepEqual(validateGrantForm(ok, NOW), {});
  const payload = buildGrantPayload(ok, NOW);
  assert.equal(payload.reason, "活动赠送");
  assert.ok(payload.expires_at !== null && Date.parse(payload.expires_at) > NOW);
});

test("empty timed expiry is reported", () => {
  assert.deepEqual(
    validateGrantForm({ kind: "timed", expiresLocal: "", reason: "活动赠送" }, NOW),
    { expires_at: "请选择到期时间" },
  );
});

const GRANTED_AT = "2026-11-01T08:00:00Z";

const MEMBERSHIP: AdminMembership = {
  source: "grant",
  state: "permanent",
  granted_at: GRANTED_AT,
  expires_at: null,
  revoked_at: null,
  reason: "活动赠送",
};

test("an unparseable timed expiry is reported like a past one", () => {
  assert.deepEqual(
    validateGrantForm({ kind: "timed", expiresLocal: "not-a-datetime", reason: "活动赠送" }, NOW),
    { expires_at: "到期时间必须晚于当前时间" },
  );
});

test("expiry and reason errors are reported together", () => {
  assert.deepEqual(validateGrantForm({ kind: "timed", expiresLocal: "", reason: "   " }, NOW), {
    expires_at: "请选择到期时间",
    reason: "请填写原因",
  });
});

test("a permanent grant ignores the expiry field", () => {
  const values = { kind: "permanent" as const, expiresLocal: toLocalInput(NOW - 60_000), reason: "  活动赠送  " };
  assert.deepEqual(validateGrantForm(values, NOW), {});
  assert.deepEqual(buildGrantPayload(values, NOW), { expires_at: null, reason: "活动赠送" });
});

test("buildGrantPayload refuses values that fail validation", () => {
  assert.throws(
    () => buildGrantPayload({ kind: "timed", expiresLocal: "", reason: "活动赠送" }, NOW),
    /表单未通过校验/,
  );
  assert.throws(
    () => buildGrantPayload({ kind: "permanent", expiresLocal: "", reason: "   " }, NOW),
    /表单未通过校验/,
  );
});

test("a field shows the local message first and the server message in brackets", () => {
  assert.equal(fieldErrorMessage("请填写原因", undefined), "请填写原因");
  // 单独显示的服务端文案带前缀，管理员才知道这是服务端的回复。
  assert.equal(fieldErrorMessage(null, "reason is required"), "服务端：reason is required");
  assert.equal(
    fieldErrorMessage("到期时间必须晚于当前时间", "expires_at must be later than now"),
    "到期时间必须晚于当前时间（服务端：expires_at must be later than now）",
  );
  assert.equal(fieldErrorMessage(null, undefined), undefined);
  assert.equal(fieldErrorMessage("", "reason is required"), "服务端：reason is required");
});

// 服务端 422 文案的落点。后端的文案是英文：字段级的都点了字段名，请求体级别的没有字段名。
const VALID_TIMED = { kind: "timed" as const, expiresLocal: toLocalInput(NOW + 86_400_000), reason: "活动赠送" };

test("a server message that names a field is placed on that field", () => {
  // 服务端时钟快于浏览器时本地校验通过，仍然按文案里的字段名落到到期时间，不会挂到原因下面。
  assert.equal(locateServerError("expires_at must be later than now", VALID_TIMED, NOW), "expires_at");
  assert.equal(locateServerError("expires_at must be an RFC 3339 timestamp: parsing time failed", VALID_TIMED, NOW), "expires_at");
  assert.equal(locateServerError("reason is required", VALID_TIMED, NOW), "reason");
  assert.equal(locateServerError("reason must not exceed 200 characters", VALID_TIMED, NOW), "reason");
});

test("a server message without a field name falls back to local validation, then to the form", () => {
  const body = "invalid JSON request body";
  assert.equal(locateServerError(body, VALID_TIMED, NOW), "form");
  assert.equal(locateServerError("request body too large", VALID_TIMED, NOW), "form");
  // 本地校验能定位到到期时间时放那里
  const past = { kind: "timed" as const, expiresLocal: toLocalInput(NOW - 60_000), reason: "活动赠送" };
  assert.equal(locateServerError(body, past, NOW), "expires_at");
  // 只有原因不合法时不硬挂到原因上
  assert.equal(locateServerError(body, { kind: "permanent", expiresLocal: "", reason: "" }, NOW), "form");
});

test("a server message that names both fields lands on the field named first", () => {
  // 现有行为：两个字段名同时出现时，落在文案里先出现的那个字段下面，另一处不显示；
  // 先后顺序反过来落点也反过来，与表单当前的值无关。后端的文案每次只点一个字段名，这里是假设场景。
  assert.equal(
    locateServerError("expires_at must be later than now; reason is required", VALID_TIMED, NOW),
    "expires_at",
  );
  assert.equal(
    locateServerError("reason must not exceed 200 characters; expires_at must be later than now", VALID_TIMED, NOW),
    "reason",
  );
  // 大小写不影响判断；表单值换了也一样。
  const empty = { kind: "timed" as const, expiresLocal: "", reason: "" };
  assert.equal(locateServerError("Reason: required; Expires_at: invalid", empty, NOW), "reason");
  assert.equal(locateServerError("expires_at: invalid; Reason: required", empty, NOW), "expires_at");
});

test("only permanent and timed states count as an active grant", () => {
  assert.equal(hasActiveGrant(null), false);
  assert.equal(hasActiveGrant({ ...MEMBERSHIP, state: "permanent" }), true);
  assert.equal(hasActiveGrant({ ...MEMBERSHIP, state: "timed", expires_at: "2027-01-18T08:00:00Z" }), true);
  assert.equal(hasActiveGrant({ ...MEMBERSHIP, state: "expired", expires_at: "2026-12-01T08:00:00Z" }), false);
  assert.equal(hasActiveGrant({ ...MEMBERSHIP, state: "revoked", revoked_at: GRANTED_AT }), false);
});

test("the form opens with the current grant prefilled and an empty reason", () => {
  const empty = { kind: "permanent", expiresLocal: "", reason: "" };
  assert.deepEqual(initialGrantFormValues(null), empty);
  assert.deepEqual(initialGrantFormValues({ ...MEMBERSHIP, state: "revoked", revoked_at: GRANTED_AT }), empty);
  assert.deepEqual(initialGrantFormValues({ ...MEMBERSHIP, state: "expired", expires_at: "2026-12-01T08:00:00Z" }), empty);
  assert.deepEqual(initialGrantFormValues(MEMBERSHIP), empty);

  const expiresAt = NOW + 30 * 86_400_000;
  const prefilled = initialGrantFormValues({
    ...MEMBERSHIP,
    state: "timed",
    expires_at: new Date(expiresAt).toISOString(),
    reason: "上一轮填写的原因",
  });
  // 预填值同时记下输入框的初始原值与接口给的原始 expires_at，提交时据此判断输入框有没有被改动。
  assert.deepEqual(prefilled, {
    kind: "timed",
    expiresLocal: toLocalInput(expiresAt),
    reason: "",
    expiresLocalInitial: toLocalInput(expiresAt),
    expiresOriginal: new Date(expiresAt).toISOString(),
  });
  // 预填值不改直接提交时，发出的到期时间与当前到期时间逐字相同。
  assert.equal(buildGrantPayload({ ...prefilled, reason: "续期" }, NOW).expires_at, new Date(expiresAt).toISOString());
});

test("an untouched expiry is sent back verbatim even when it carries seconds", () => {
  // 接口以外的途径写入的记录带秒；输入框只到分钟，预填值已经把秒截掉了。
  const expiresAt = "2027-01-18T08:00:30.500Z";
  const prefilled = initialGrantFormValues({ ...MEMBERSHIP, state: "timed", expires_at: expiresAt });
  // 输入框只到分钟：仅凭预填值再转回 ISO 会丢掉秒，与原来的不再相同。
  assert.equal(prefilled.expiresLocal, toLocalInput(Date.parse(expiresAt)));
  assert.notEqual(new Date(prefilled.expiresLocal).toISOString(), expiresAt);
  // 只改原因：回传的到期时间与原来的逐字相同，不会被提前。
  const payload = buildGrantPayload({ ...prefilled, reason: "只改原因" }, NOW);
  assert.equal(payload.expires_at, expiresAt);
  assert.equal(payload.reason, "只改原因");
  // 先切到永久再切回限时，输入框没动，仍然原样回传。
  const switchedToPermanent = { ...prefilled, kind: "permanent" as const };
  const backToTimed = { ...switchedToPermanent, kind: "timed" as const, reason: "只改原因" };
  assert.equal(buildGrantPayload(backToTimed, NOW).expires_at, expiresAt);
  // 改过到期时间才用输入框的值。
  const changedLocal = toLocalInput(NOW + 5 * 86_400_000);
  const changed = buildGrantPayload({ ...prefilled, expiresLocal: changedLocal, reason: "改到期" }, NOW);
  assert.equal(changed.expires_at, new Date(changedLocal).toISOString());
});

test("a timed grant without a usable expiry opens with an empty datetime", () => {
  const emptyTimed = { kind: "timed", expiresLocal: "", reason: "" };
  assert.deepEqual(initialGrantFormValues({ ...MEMBERSHIP, state: "timed", expires_at: null }), emptyTimed);
  assert.deepEqual(initialGrantFormValues({ ...MEMBERSHIP, state: "timed", expires_at: "not-a-date" }), emptyTimed);
});
