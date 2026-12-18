import assert from "node:assert/strict";
import test from "node:test";

import {
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_LENGTH,
  evaluatePasswordStrength,
  validatePasswordChange,
} from "./password.ts";

const STRENGTH_KEYS = ["hint", "label", "level"];

test("constants are exported", () => {
  assert.equal(PASSWORD_MIN_LENGTH, 8);
  assert.equal(PASSWORD_MAX_BYTES, 72);
});

test("strength info carries no class names", () => {
  const samples = ["", "abcdefgh", "abcdef12ijkl", "abcDEF12ijkl!@#$xyz"];
  let previousLevel = -1;
  for (const password of samples) {
    const info = evaluatePasswordStrength(password);
    assert.deepEqual(Object.keys(info).sort(), STRENGTH_KEYS, password);
    assert.ok(Number.isInteger(info.level) && info.level >= 0 && info.level <= 4, password);
    assert.ok(info.level > previousLevel, `${JSON.stringify(password)}: level ${previousLevel} -> ${info.level}`);
    previousLevel = info.level;
  }
});

test("validation blocking messages stay the same", () => {
  const strong = "abcDEF12ijkl!@#$xyz";

  assert.equal(validatePasswordChange("", strong, strong).blockingMessage, "请输入当前密码");
  assert.equal(validatePasswordChange("old-password", "short", "short").blockingMessage, "新密码长度不能少于 8 位");
  assert.equal(validatePasswordChange("old-password", strong, `${strong}x`).blockingMessage, "两次输入的新密码不一致");

  const valid = validatePasswordChange("old-password", strong, strong);
  assert.equal(valid.blockingMessage, null);
  assert.equal(valid.canSubmit, true);
});
