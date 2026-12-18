import type { AdminMembership, SetMembershipGrantPayload } from "../../api/adminUsers";

// 原因最多 200 个字，与后端的上限一致。
export const MAX_REASON_LENGTH = 200;

export type GrantKind = "permanent" | "timed";

export type GrantFormValues = {
  kind: GrantKind;
  // datetime-local 输入框的原值：不带时区的本地时间，形如 2026-12-31T18:00。
  expiresLocal: string;
  reason: string;
};

export type GrantFormErrors = {
  reason?: string;
  expires_at?: string;
};

// 一个字段只显示一条文案：本地校验文案在前，服务端 422 文案放在括号里，两者都没有时返回 undefined。
export function fieldErrorMessage(
  local: string | null | undefined,
  server: string | undefined,
): string | undefined {
  if (local && server) {
    return `${local}（服务端：${server}）`;
  }
  return local || server || undefined;
}

export function validateReason(reason: string): string | null {
  const trimmed = reason.trim();
  if (!trimmed) {
    return "请填写原因";
  }
  // 按码点计数，与后端按字符计数的口径一致。
  if (Array.from(trimmed).length > MAX_REASON_LENGTH) {
    return `原因最多 ${MAX_REASON_LENGTH} 个字`;
  }
  return null;
}

export function validateGrantForm(values: GrantFormValues, now: number = Date.now()): GrantFormErrors {
  const errors: GrantFormErrors = {};

  if (values.kind === "timed") {
    if (!values.expiresLocal) {
      errors.expires_at = "请选择到期时间";
    } else if (!(new Date(values.expiresLocal).getTime() > now)) {
      // 无法解析的值得到 NaN，同样落到这里。
      errors.expires_at = "到期时间必须晚于当前时间";
    }
  }

  const reasonError = validateReason(values.reason);
  if (reasonError !== null) {
    errors.reason = reasonError;
  }

  return errors;
}

export function buildGrantPayload(
  values: GrantFormValues,
  now: number = Date.now(),
): SetMembershipGrantPayload {
  if (Object.keys(validateGrantForm(values, now)).length > 0) {
    throw new Error("表单未通过校验");
  }

  const reason = values.reason.trim();
  if (values.kind === "permanent") {
    return { expires_at: null, reason };
  }
  return { expires_at: new Date(values.expiresLocal).toISOString(), reason };
}

// 当前是否有有效赠送：状态为永久或限时。没有记录、已到期、已撤销都不算。
export function hasActiveGrant(membership: AdminMembership | null): boolean {
  return membership !== null && (membership.state === "permanent" || membership.state === "timed");
}

const EMPTY_VALUES: GrantFormValues = { kind: "permanent", expiresLocal: "", reason: "" };

// 弹层打开时的表单初值：有效的限时赠送用当前到期时间预填，其余默认永久；原因一律留空。
export function initialGrantFormValues(membership: AdminMembership | null): GrantFormValues {
  if (!membership || membership.state !== "timed") {
    return { ...EMPTY_VALUES };
  }
  return {
    kind: "timed",
    expiresLocal: toLocalDatetimeInput(Date.parse(membership.expires_at ?? "")),
    reason: "",
  };
}

// 把时间戳转成 datetime-local 的原值（本地时间，精确到分钟）；无效时间返回空字符串。
function toLocalDatetimeInput(ms: number): string {
  if (!Number.isFinite(ms)) {
    return "";
  }
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
