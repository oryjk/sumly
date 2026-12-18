import assert from "node:assert/strict";
import test from "node:test";

import {
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_LENGTH,
  evaluatePasswordStrength,
  passwordLength,
  validatePasswordChange,
} from "./password.ts";

const STRENGTH_KEYS = ["hint", "label", "level"];

test("constants are exported", () => {
  assert.equal(PASSWORD_MIN_LENGTH, 8);
  assert.equal(PASSWORD_MAX_BYTES, 72);
});

test("the exported length counter counts code points, like the rules", () => {
  // 界面上显示的位数要用它：用 .length 的话，含增补字符的密码会显示得比规则算的多。
  assert.equal(passwordLength(""), 0);
  assert.equal(passwordLength("abc123"), 6);
  assert.equal(passwordLength(`${ASTRAL.repeat(7)}a`), 8);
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

// 增补平面的字符（如 𝒜，U+1D49C）是一个码点、两个 UTF-16 码元。后端按码点数长度（Go 的
// utf8.RuneCountInString），前端用 .length 会把一位密码算成两位。
const ASTRAL = "𝒜";

test("password length is counted in code points, like the backend", () => {
  const seven = `${ASTRAL.repeat(6)}a`;
  assert.equal(seven.length, 13);
  assert.equal([...seven].length, 7);

  const tooShort = validatePasswordChange("old-password", seven, seven);
  assert.equal(tooShort.lengthOk, false);
  assert.equal(tooShort.blockingMessage, "新密码长度不能少于 8 位");
  assert.equal(evaluatePasswordStrength(seven).hint, "还差 1 位即可达到最低安全长度");

  const eight = `${seven}1`;
  const enough = validatePasswordChange("old-password", eight, eight);
  assert.equal(enough.lengthOk, true);
  assert.equal(enough.canSubmit, true);
  assert.equal(evaluatePasswordStrength(eight).label !== "长度不足", true);
});

test("strength thresholds are measured in code points too", () => {
  // 满 12 位才加「较长」的分：增补字符与 ASCII 字符按码点一视同仁。
  assert.equal(evaluatePasswordStrength(ASTRAL.repeat(11)).level, evaluatePasswordStrength("a".repeat(11)).level);
  assert.equal(evaluatePasswordStrength(ASTRAL.repeat(12)).level, evaluatePasswordStrength("a".repeat(12)).level);
  assert.equal(evaluatePasswordStrength(ASTRAL.repeat(12)).level, 2);
});
