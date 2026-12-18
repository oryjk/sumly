import { AlertCircle, Check, Eye, EyeOff } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_LENGTH,
  type PasswordStrengthInfo,
} from "@/lib/password";

// 登录页与两个改密界面共用的小部件：样式类名都是 auth- 前缀，写在 shell.css 里。

export interface PasswordFieldProps {
  id: string;
  // 用于拼出显隐按钮的无障碍标签，例如「显示新密码」
  name: string;
  autoComplete: string;
  value: string;
  onChange: (value: string) => void;
  show: boolean;
  onToggle: () => void;
  placeholder: string;
  disabled: boolean;
  invalid?: boolean;
  autoFocus?: boolean;
}

export function PasswordField({
  id,
  name,
  autoComplete,
  value,
  onChange,
  show,
  onToggle,
  placeholder,
  disabled,
  invalid = false,
  autoFocus = false,
}: PasswordFieldProps) {
  return (
    <div className="auth-password-field">
      <Input
        id={id}
        className="auth-password-input"
        type={show ? "text" : "password"}
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-invalid={invalid || undefined}
        disabled={disabled}
      />
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="auth-password-toggle"
        aria-label={`${show ? "隐藏" : "显示"}${name}`}
        onClick={onToggle}
      >
        {show ? <EyeOff /> : <Eye />}
      </Button>
    </div>
  );
}

export function StrengthMeter({ strength, length }: { strength: PasswordStrengthInfo; length: number }) {
  return (
    <div className="auth-strength">
      <div className="auth-strength-meter" aria-hidden="true">
        {[1, 2, 3, 4].map((step) => (
          <span
            key={step}
            className="auth-strength-segment"
            data-level={strength.level >= step ? strength.level : 0}
          />
        ))}
      </div>
      <p className="auth-strength-label" data-level={strength.level}>
        {strength.label} · {length} 位
      </p>
      <p className="auth-strength-hint">{strength.hint}</p>
    </div>
  );
}

export interface RuleRowProps {
  passed: boolean;
  active: boolean;
  label: string;
}

export function RuleRow({ passed, active, label }: RuleRowProps) {
  return (
    <li className="auth-rule" data-passed={passed} data-active={active}>
      <span className="auth-rule-mark" aria-hidden="true">
        {passed ? <Check /> : <span className="auth-rule-dot" />}
      </span>
      <span>{label}</span>
    </li>
  );
}

// 长度与字节上限的规则文案：两个改密界面共用同一种说法。
export function passwordLengthRuleLabel(length: number, byteLength: number): string {
  return `至少 ${PASSWORD_MIN_LENGTH} 位且 ≤ ${PASSWORD_MAX_BYTES} 字节（当前 ${length} 位 / ${byteLength} 字节）`;
}

export interface AuthErrorProps {
  title: string;
  message: string;
}

export function AuthError({ title, message }: AuthErrorProps) {
  return (
    <div className="auth-error" role="alert">
      <AlertCircle className="auth-error-icon" />
      <div>
        <p className="auth-error-title">{title}</p>
        <p className="auth-error-message">{message}</p>
      </div>
    </div>
  );
}
