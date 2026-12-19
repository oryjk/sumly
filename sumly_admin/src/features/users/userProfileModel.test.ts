import assert from "node:assert/strict";
import test from "node:test";

import {
  ADMIN_NOTE_MAX_LENGTH,
  STATUS_REASON_MAX_LENGTH,
  buildUpdateProfilePayload,
  channelLabel,
  countCodePoints,
  feedbackCategoryLabel,
  feedbackStatusMeta,
  isProfileDirty,
  nextAccountStatus,
  operationActionLabel,
  userTypeBadge,
  userTypeLabel,
  userTypeShortLabel,
  userTypeSourceLabel,
  validateAdminNote,
  validateStatusReason,
} from "./userProfileModel.ts";

test("user type labels, sources and badges reflect classification rules", () => {
  assert.equal(userTypeLabel("normal"), "正常用户");
  assert.equal(userTypeLabel("internal"), "内部账号");
  assert.equal(userTypeLabel("test"), "测试账号");
  assert.equal(userTypeShortLabel("normal"), "正常");
  assert.equal(userTypeShortLabel("internal"), "内部");
  assert.equal(userTypeShortLabel("test"), "测试");

  assert.equal(userTypeSourceLabel("manual"), "人工标记");
  assert.equal(userTypeSourceLabel("auto_dev"), "自动识别：开发登录 (dev-)");
  assert.equal(userTypeSourceLabel("auto_debug"), "自动识别：Debug 构建");
  assert.equal(userTypeSourceLabel("default"), "默认");

  assert.equal(userTypeBadge("normal", "default"), null);
  assert.equal(userTypeBadge("normal", "manual"), null);
  assert.deepEqual(userTypeBadge("internal", "manual"), { variant: "warning", label: "内部" });
  assert.deepEqual(userTypeBadge("test", "manual"), { variant: "secondary", label: "测试" });
  assert.deepEqual(userTypeBadge("test", "auto_dev"), { variant: "secondary", label: "测试·自动" });
  assert.deepEqual(userTypeBadge("test", "auto_debug"), { variant: "secondary", label: "测试·自动" });
});

test("channel labels map all client channels", () => {
  assert.equal(channelLabel("appstore"), "App Store");
  assert.equal(channelLabel("testflight"), "TestFlight");
  assert.equal(channelLabel("debug"), "Debug");
});

test("admin note validation counts Unicode code points and rejects NUL bytes", () => {
  assert.equal(validateAdminNote(""), null);
  assert.equal(validateAdminNote("   "), null);
  const exactEmoji = "😀".repeat(ADMIN_NOTE_MAX_LENGTH);
  assert.equal(countCodePoints(exactEmoji), ADMIN_NOTE_MAX_LENGTH);
  assert.equal(validateAdminNote(`  ${exactEmoji}  `), null);
  assert.equal(validateAdminNote(`${exactEmoji}多`), `备注最多 ${ADMIN_NOTE_MAX_LENGTH} 个字`);
  assert.equal(validateAdminNote("hello\0world"), "备注不能包含非法控制字符");
});

test("profile dirty check and payload builder trim notes", () => {
  assert.equal(
    isProfileDirty(
      { user_type: "normal", admin_note: "abc" },
      { user_type: "normal", admin_note: "  abc  " },
    ),
    false,
  );
  assert.equal(
    isProfileDirty(
      { user_type: "normal", admin_note: "abc" },
      { user_type: "internal", admin_note: "abc" },
    ),
    true,
  );
  assert.equal(
    isProfileDirty(
      { user_type: "normal", admin_note: "abc" },
      { user_type: "normal", admin_note: "abcd" },
    ),
    true,
  );

  assert.deepEqual(
    buildUpdateProfilePayload({ user_type: "test", admin_note: "  测试号  " }),
    { user_type: "test", admin_note: "测试号" },
  );
  assert.throws(() =>
    buildUpdateProfilePayload({ user_type: "test", admin_note: "x".repeat(ADMIN_NOTE_MAX_LENGTH + 1) }),
  );
});

test("status reason validation requires 1..200 code points without NUL", () => {
  assert.equal(validateStatusReason(""), "请填写操作原因");
  assert.equal(validateStatusReason("   \t\n "), "请填写操作原因");
  assert.equal(validateStatusReason("违规\0测试"), "原因不能包含非法控制字符");
  const exact = "原".repeat(STATUS_REASON_MAX_LENGTH);
  assert.equal(validateStatusReason(` ${exact} `), null);
  assert.equal(validateStatusReason(`${exact}超`), `原因最多 ${STATUS_REASON_MAX_LENGTH} 个字`);
  assert.equal(nextAccountStatus("active"), "frozen");
  assert.equal(nextAccountStatus("frozen"), "active");
});

test("feedback and operation log labels map known values and fall back safely", () => {
  assert.equal(feedbackCategoryLabel("suggestion"), "功能建议");
  assert.equal(feedbackCategoryLabel("bug"), "问题反馈");
  assert.equal(feedbackCategoryLabel("data"), "数据异常");
  assert.equal(feedbackCategoryLabel("other"), "其他");
  assert.equal(feedbackCategoryLabel("toString"), "toString");
  assert.equal(feedbackCategoryLabel(""), "其他");

  assert.deepEqual(feedbackStatusMeta("new"), { label: "待处理", variant: "warning" });
  assert.deepEqual(feedbackStatusMeta("in_progress"), { label: "处理中", variant: "default" });
  assert.deepEqual(feedbackStatusMeta("resolved"), { label: "已解决", variant: "success" });
  assert.deepEqual(feedbackStatusMeta("archived"), { label: "已归档", variant: "muted" });
  assert.deepEqual(feedbackStatusMeta("constructor"), { label: "constructor", variant: "muted" });

  assert.equal(operationActionLabel("membership_grant.set"), "赠送/修改会员");
  assert.equal(operationActionLabel("membership_grant.revoke"), "撤销会员");
  assert.equal(operationActionLabel("user_profile.update"), "更新运营归属");
  assert.equal(operationActionLabel("user_status.freeze"), "冻结账号");
  assert.equal(operationActionLabel("user_status.unfreeze"), "解冻账号");
  assert.equal(operationActionLabel("toString"), "toString");
  assert.equal(operationActionLabel(""), "未知操作");
});
