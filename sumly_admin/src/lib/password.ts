import { getUtf8ByteLength } from './format.ts';

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_BYTES = 72;

export type PasswordStrengthLevel = 0 | 1 | 2 | 3 | 4;

export interface PasswordStrengthInfo {
  level: PasswordStrengthLevel;
  label: string;
  hint: string;
}

export interface PasswordValidationState {
  lengthOk: boolean;
  maxBytesOk: boolean;
  differentFromCurrent: boolean;
  confirmMatches: boolean;
  byteLength: number;
  strength: PasswordStrengthInfo;
  canSubmit: boolean;
  blockingMessage: string | null;
}

// 密码的位数按码点数，与后端一致（Go 的 utf8.RuneCountInString）。增补平面的字符（如 emoji）
// 在 JS 字符串里占两个码元，用 .length 会把一位密码算成两位。
// 规则与界面显示的位数都用它，两边的数字才对得上。
export function passwordLength(password: string): number {
  return [...password].length;
}

export function evaluatePasswordStrength(password: string): PasswordStrengthInfo {
  if (!password) {
    return {
      level: 0,
      label: '待输入',
      hint: `建议至少 ${PASSWORD_MIN_LENGTH} 位，组合大小写字母、数字与符号`,
    };
  }

  const length = passwordLength(password);
  let score = 0;
  if (length >= PASSWORD_MIN_LENGTH) score += 1;
  if (length >= 12) score += 1;

  let categories = 0;
  if (/[a-z]/.test(password)) categories += 1;
  if (/[A-Z]/.test(password)) categories += 1;
  if (/\d/.test(password)) categories += 1;
  if (/[^a-zA-Z0-9]/.test(password)) categories += 1;

  if (categories >= 2) score += 1;
  if (categories >= 3) score += 1;

  if (length < PASSWORD_MIN_LENGTH) {
    return {
      level: 1,
      label: '长度不足',
      hint: `还差 ${PASSWORD_MIN_LENGTH - length} 位即可达到最低安全长度`,
    };
  }

  if (score <= 1) {
    return {
      level: 1,
      label: '较弱',
      hint: '建议增加大小写字母、数字或特殊字符提升安全性',
    };
  }

  if (score === 2) {
    return {
      level: 2,
      label: '中等',
      hint: '可使用，增加到 12 位以上或加入符号会更安全',
    };
  }

  if (score === 3) {
    return {
      level: 3,
      label: '良好',
      hint: '密码复杂度良好，适合作为后台永久密码',
    };
  }

  return {
    level: 4,
    label: '高强度',
    hint: '安全强度优秀，可安心作为管理员永久密码',
  };
}

export function validatePasswordChange(
  currentPassword: string,
  newPassword: string,
  confirmPassword: string,
): PasswordValidationState {
  const byteLength = getUtf8ByteLength(newPassword);
  const lengthOk = passwordLength(newPassword) >= PASSWORD_MIN_LENGTH;
  const maxBytesOk = byteLength <= PASSWORD_MAX_BYTES;
  // 只判断是否为空：空串既没有码点，也没有码元。
  const differentFromCurrent =
    newPassword !== '' && currentPassword !== '' && newPassword !== currentPassword;
  const confirmMatches = confirmPassword !== '' && newPassword === confirmPassword;
  const strength = evaluatePasswordStrength(newPassword);

  let blockingMessage: string | null = null;
  if (!currentPassword) {
    blockingMessage = '请输入当前密码';
  } else if (!lengthOk) {
    blockingMessage = `新密码长度不能少于 ${PASSWORD_MIN_LENGTH} 位`;
  } else if (!maxBytesOk) {
    blockingMessage = `新密码 UTF-8 字节长度不能超过 ${PASSWORD_MAX_BYTES} 字节（当前 ${byteLength} 字节）`;
  } else if (!differentFromCurrent) {
    blockingMessage = '新密码不能与当前密码相同';
  } else if (!confirmMatches) {
    blockingMessage = '两次输入的新密码不一致';
  }

  return {
    lengthOk,
    maxBytesOk,
    differentFromCurrent,
    confirmMatches,
    byteLength,
    strength,
    canSubmit: blockingMessage === null,
    blockingMessage,
  };
}
