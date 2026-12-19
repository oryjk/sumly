import type {
  ClientChannel,
  UpdateUserProfilePayload,
  UserType,
  UserTypeSource,
} from "../../api/adminUsers.ts";

export const ADMIN_NOTE_MAX_LENGTH = 200;
export const STATUS_REASON_MAX_LENGTH = 200;

export const USER_TYPE_OPTIONS: ReadonlyArray<{ value: UserType; label: string }> = [
  { value: "normal", label: "正常用户" },
  { value: "internal", label: "内部账号" },
  { value: "test", label: "测试账号" },
];

const USER_TYPE_LABELS: Readonly<Record<UserType, string>> = {
  normal: "正常用户",
  internal: "内部账号",
  test: "测试账号",
};

const USER_TYPE_SHORT_LABELS: Readonly<Record<UserType, string>> = {
  normal: "正常",
  internal: "内部",
  test: "测试",
};

const USER_TYPE_SOURCE_LABELS: Readonly<Record<UserTypeSource, string>> = {
  manual: "人工标记",
  auto_dev: "自动识别：开发登录 (dev-)",
  auto_debug: "自动识别：Debug 构建",
  default: "默认",
};

const CHANNEL_LABELS: Readonly<Record<ClientChannel, string>> = {
  appstore: "App Store",
  testflight: "TestFlight",
  debug: "Debug",
};

const FEEDBACK_CATEGORY_LABELS: Readonly<Record<string, string>> = {
  suggestion: "功能建议",
  bug: "问题反馈",
  data: "数据异常",
  other: "其他",
};

const OPERATION_ACTION_LABELS: Readonly<Record<string, string>> = {
  "membership_grant.set": "赠送/修改会员",
  "membership_grant.revoke": "撤销会员",
  "user_profile.update": "更新运营归属",
  "user_status.freeze": "冻结账号",
  "user_status.unfreeze": "解冻账号",
};

export type UserTypeBadge = {
  variant: "warning" | "secondary";
  label: string;
};

export type FeedbackStatusMeta = {
  label: string;
  variant: "warning" | "default" | "success" | "muted";
};

const FEEDBACK_STATUS_MAP: Readonly<Record<string, FeedbackStatusMeta>> = {
  new: { label: "待处理", variant: "warning" },
  in_progress: { label: "处理中", variant: "default" },
  resolved: { label: "已解决", variant: "success" },
  archived: { label: "已归档", variant: "muted" },
};

export function countCodePoints(text: string): number {
  return Array.from(text).length;
}

export function userTypeLabel(userType: UserType): string {
  return USER_TYPE_LABELS[userType];
}

export function userTypeShortLabel(userType: UserType): string {
  return USER_TYPE_SHORT_LABELS[userType];
}

export function userTypeSourceLabel(source: UserTypeSource): string {
  return USER_TYPE_SOURCE_LABELS[source];
}

/** 列表与头像旁的小标签：正常用户不展示额外标签，减少噪点。 */
export function userTypeBadge(userType: UserType, source: UserTypeSource): UserTypeBadge | null {
  if (userType === "normal") {
    return null;
  }
  if (userType === "internal") {
    return { variant: "warning", label: "内部" };
  }
  if (source === "auto_dev" || source === "auto_debug") {
    return { variant: "secondary", label: "测试·自动" };
  }
  return { variant: "secondary", label: "测试" };
}

export function channelLabel(channel: ClientChannel): string {
  return CHANNEL_LABELS[channel];
}

export function validateAdminNote(note: string): string | null {
  if (note.includes("\0")) {
    return "备注不能包含非法控制字符";
  }
  const trimmed = note.trim();
  if (countCodePoints(trimmed) > ADMIN_NOTE_MAX_LENGTH) {
    return `备注最多 ${ADMIN_NOTE_MAX_LENGTH} 个字`;
  }
  return null;
}

export function isProfileDirty(
  current: { user_type: UserType; admin_note: string },
  draft: { user_type: UserType; admin_note: string },
): boolean {
  return draft.user_type !== current.user_type || draft.admin_note.trim() !== current.admin_note.trim();
}

export function buildUpdateProfilePayload(draft: {
  user_type: UserType;
  admin_note: string;
}): UpdateUserProfilePayload {
  const noteError = validateAdminNote(draft.admin_note);
  if (noteError !== null) {
    throw new Error(noteError);
  }
  return {
    user_type: draft.user_type,
    admin_note: draft.admin_note.trim(),
  };
}

export function validateStatusReason(reason: string): string | null {
  if (reason.includes("\0")) {
    return "原因不能包含非法控制字符";
  }
  const trimmed = reason.trim();
  if (!trimmed) {
    return "请填写操作原因";
  }
  if (countCodePoints(trimmed) > STATUS_REASON_MAX_LENGTH) {
    return `原因最多 ${STATUS_REASON_MAX_LENGTH} 个字`;
  }
  return null;
}

export function nextAccountStatus(current: "active" | "frozen"): "active" | "frozen" {
  return current === "frozen" ? "active" : "frozen";
}

export function feedbackCategoryLabel(category: string): string {
  if (Object.hasOwn(FEEDBACK_CATEGORY_LABELS, category)) {
    return FEEDBACK_CATEGORY_LABELS[category];
  }
  return category.trim() || "其他";
}

export function feedbackStatusMeta(status: string): FeedbackStatusMeta {
  if (Object.hasOwn(FEEDBACK_STATUS_MAP, status)) {
    return FEEDBACK_STATUS_MAP[status];
  }
  return { label: status.trim() || "未知", variant: "muted" };
}

export function operationActionLabel(action: string): string {
  if (Object.hasOwn(OPERATION_ACTION_LABELS, action)) {
    return OPERATION_ACTION_LABELS[action];
  }
  return action.trim() || "未知操作";
}
