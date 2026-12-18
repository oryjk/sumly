import assert from "node:assert/strict";
import test from "node:test";

import type { AdminMembership } from "../../api/adminUsers.ts";
import {
  MAX_REASON_LENGTH,
  buildGrantPayload,
  fieldErrorMessage,
  hasActiveGrant,
  initialGrantFormValues,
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
  assert.equal(fieldErrorMessage(null, "reason is required"), "reason is required");
  assert.equal(
    fieldErrorMessage("到期时间必须晚于当前时间", "expires_at must be later than now"),
    "到期时间必须晚于当前时间（服务端：expires_at must be later than now）",
  );
  assert.equal(fieldErrorMessage(null, undefined), undefined);
  assert.equal(fieldErrorMessage("", "reason is required"), "reason is required");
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
  assert.deepEqual(prefilled, { kind: "timed", expiresLocal: toLocalInput(expiresAt), reason: "" });
  // 预填值不改直接提交时，发出的到期时间与当前到期时间是同一时刻。
  assert.equal(buildGrantPayload({ ...prefilled, reason: "续期" }, NOW).expires_at, new Date(expiresAt).toISOString());
});

test("a timed grant without a usable expiry opens with an empty datetime", () => {
  const emptyTimed = { kind: "timed", expiresLocal: "", reason: "" };
  assert.deepEqual(initialGrantFormValues({ ...MEMBERSHIP, state: "timed", expires_at: null }), emptyTimed);
  assert.deepEqual(initialGrantFormValues({ ...MEMBERSHIP, state: "timed", expires_at: "not-a-date" }), emptyTimed);
});
