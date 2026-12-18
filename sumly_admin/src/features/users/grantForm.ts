import type { AdminMembership, SetMembershipGrantPayload } from "../../api/adminUsers.ts";

// 原因最多 200 个字，与后端的上限一致。
export const MAX_REASON_LENGTH = 200;

export type GrantKind = "permanent" | "timed";

export type GrantFormValues = {
  kind: GrantKind;
  // datetime-local 输入框的原值：不带时区的本地时间，形如 2026-12-31T18:00。
  expiresLocal: string;
  reason: string;
  // 只在预填限时赠送时有：输入框的初始原值，以及接口返回的原始 expires_at。
  // 输入框只到分钟；没被改动时原样回传原始值，不会把带秒的到期时间提前。
  expiresLocalInitial?: string;
  expiresOriginal?: string;
};

export type GrantFormErrors = {
  reason?: string;
  expires_at?: string;
};

// 一条服务端文案该显示在哪里：某个字段下方，或者弹层级（操作按钮上方）。
export type ServerErrorTarget = "reason" | "expires_at" | "form";

// 判断服务端 422 文案该落在哪一级：
// 1. 文案里点了字段名（后端的字段级文案都带 expires_at 或 reason），就放那个字段下方；
// 2. 没点字段名时，用当前时间重跑本地校验，能定位到到期时间就放那里；
// 3. 还不行就落到弹层级，不硬挂到某个字段。
export function locateServerError(
  message: string,
  values: GrantFormValues,
  now: number = Date.now(),
): ServerErrorTarget {
  const expiryAt = message.search(/\bexpires_at\b/i);
  const reasonAt = message.search(/\breason\b/i);
  if (expiryAt !== -1 && (reasonAt === -1 || expiryAt <= reasonAt)) {
    return "expires_at";
  }
  if (reasonAt !== -1) {
    return "reason";
  }
  return validateGrantForm(values, now).expires_at !== undefined ? "expires_at" : "form";
}

// 一个字段只显示一条文案：本地校验文案在前，服务端 422 文案放在括号里；
// 只有服务端文案时加「服务端：」前缀，让管理员知道这是服务端的回复。
export function fieldErrorMessage(
  local: string | null | undefined,
  server: string | undefined,
): string | undefined {
  if (local && server) {
    return `${local}（服务端：${server}）`;
  }
  if (server) {
    return `服务端：${server}`;
  }
  return local || undefined;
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
  // 到期时间输入框没被改动：原样回传接口给的 expires_at（可能带秒，输入框显示不了）。
  if (values.expiresOriginal && values.expiresLocal === values.expiresLocalInitial) {
    return { expires_at: values.expiresOriginal, reason };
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
  const expiresLocal = toLocalDatetimeInput(Date.parse(membership.expires_at ?? ""));
  // 没有可用的到期时间时不记原始值：必须重新选择，提交时用输入框的值。
  if (!expiresLocal) {
    return { kind: "timed", expiresLocal: "", reason: "" };
  }
  return {
    kind: "timed",
    expiresLocal,
    reason: "",
    expiresLocalInitial: expiresLocal,
    expiresOriginal: membership.expires_at ?? "",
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
