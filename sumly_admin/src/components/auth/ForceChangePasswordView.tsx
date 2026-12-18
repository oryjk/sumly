import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  Check,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  ShieldAlert,
} from "lucide-react";

import { changeAdminPassword } from "@/api/auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { AdminApiError } from "@/lib/apiClient";
import type { AdminSession } from "@/lib/authSession";
import {
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_LENGTH,
  validatePasswordChange,
  type PasswordStrengthInfo,
} from "@/lib/password";

interface ForceChangePasswordViewProps {
  session: AdminSession;
  loggingOut: boolean;
  onPasswordChanged: (username: string) => void;
  onLogout: () => Promise<void> | void;
}

interface PasswordFieldProps {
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

function PasswordField({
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

function StrengthMeter({ strength, length }: { strength: PasswordStrengthInfo; length: number }) {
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

function RuleRow({ passed, active, label }: { passed: boolean; active: boolean; label: string }) {
  return (
    <li className="auth-rule" data-passed={passed} data-active={active}>
      <span className="auth-rule-mark" aria-hidden="true">
        {passed ? <Check /> : <span className="auth-rule-dot" />}
      </span>
      <span>{label}</span>
    </li>
  );
}

function forcePasswordErrorTitle(status: number | null): string {
  if (status === 401) {
    return "原密码验证失败或会话已过期（HTTP 401）";
  }
  if (status === 422) {
    return "新密码不符合安全规则（HTTP 422）";
  }
  return "无法完成密码修改";
}

export function ForceChangePasswordView({
  session,
  loggingOut,
  onPasswordChanged,
  onLogout,
}: ForceChangePasswordViewProps) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);

  const validation = validatePasswordChange(currentPassword, newPassword, confirmPassword);
  const busy = submitting || loggingOut;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validation.canSubmit) {
      setErrorMessage(validation.blockingMessage ?? "请完整核对密码输入");
      setErrorStatus(null);
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    setErrorStatus(null);

    try {
      const result = await changeAdminPassword(session.apiBase, session.token, {
        current_password: currentPassword,
        new_password: newPassword,
      });
      onPasswordChanged(result.username || session.username);
    } catch (error) {
      if (error instanceof AdminApiError) {
        setErrorMessage(error.message);
        setErrorStatus(error.status || null);
      } else {
        setErrorMessage("修改密码失败，请检查网络连接后重试");
        setErrorStatus(null);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page force-password-page">
      <header className="force-password-header">
        <div className="force-password-brand">
          <span className="force-password-brand-mark" aria-hidden="true">
            <ShieldAlert />
          </span>
          <div className="force-password-brand-text">
            <p className="force-password-brand-title">记金管理后台</p>
            <code className="force-password-brand-endpoint">{session.apiBase}</code>
          </div>
        </div>
        <div className="force-password-actions">
          <Badge variant="secondary">{session.username}</Badge>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={() => void onLogout()}
          >
            {loggingOut ? <Loader2 className="icon-spin" /> : <LogOut />}
            退出登录
          </Button>
        </div>
      </header>

      <main className="force-password-main">
        <div className="auth-panel">
          <header className="auth-brand">
            <div className="auth-brand-mark" aria-hidden="true">
              <KeyRound />
            </div>
            <Badge>首次登录安全拦截</Badge>
            <h1 className="auth-title">首次登录请设置永久密码</h1>
            <p className="auth-subtitle">完成初始密码更换后，即可立即进入配置工作台</p>
          </header>

          <Card className="auth-card">
            <form className="auth-form" onSubmit={handleSubmit}>
              <div className="force-password-notice">
                <Database />
                <div>
                  <p className="force-password-notice-title">新密码将加密持久化保存至数据库</p>
                  <p className="force-password-notice-body">
                    密码使用 bcrypt 哈希安全持久化，服务重启不会被重置；修改完成后，以后均请使用此永久密码登录。
                  </p>
                </div>
              </div>

              <FormField
                label={`当前初始密码（账号：${session.username}）`}
                htmlFor="force-current-password"
              >
                <PasswordField
                  id="force-current-password"
                  name="当前初始密码"
                  autoComplete="current-password"
                  autoFocus
                  value={currentPassword}
                  onChange={setCurrentPassword}
                  show={showCurrent}
                  onToggle={() => setShowCurrent((previous) => !previous)}
                  placeholder="请输入当前登录使用的初始密码"
                  disabled={busy}
                />
              </FormField>

              <FormField label="设置新永久密码" htmlFor="force-new-password">
                <PasswordField
                  id="force-new-password"
                  name="新密码"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={setNewPassword}
                  show={showNew}
                  onToggle={() => setShowNew((previous) => !previous)}
                  placeholder={`请输入至少 ${PASSWORD_MIN_LENGTH} 位新密码`}
                  disabled={busy}
                />
                <StrengthMeter strength={validation.strength} length={newPassword.length} />
                <ul className="auth-rules" role="list">
                  <RuleRow
                    passed={validation.lengthOk && validation.maxBytesOk}
                    active={newPassword.length > 0}
                    label={`长度 ≥ ${PASSWORD_MIN_LENGTH} 位且不超过 ${PASSWORD_MAX_BYTES} 字节（当前 ${newPassword.length} 位 / ${validation.byteLength} 字节）`}
                  />
                  <RuleRow
                    passed={validation.differentFromCurrent}
                    active={newPassword.length > 0 && currentPassword.length > 0}
                    label="新密码不能与当前初始密码相同"
                  />
                </ul>
              </FormField>

              <FormField label="确认新密码" htmlFor="force-confirm-password">
                <PasswordField
                  id="force-confirm-password"
                  name="确认密码"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={setConfirmPassword}
                  show={showConfirm}
                  onToggle={() => setShowConfirm((previous) => !previous)}
                  placeholder="请再次输入新密码以确认"
                  disabled={busy}
                  invalid={confirmPassword.length > 0 && !validation.confirmMatches}
                />
                {confirmPassword.length > 0 ? (
                  <p className="auth-match" data-match={validation.confirmMatches} role="status">
                    {validation.confirmMatches ? "两次输入一致" : "两次输入不一致"}
                  </p>
                ) : null}
              </FormField>

              {errorMessage ? (
                <div className="auth-error" role="alert">
                  <AlertCircle className="auth-error-icon" />
                  <div>
                    <p className="auth-error-title">{forcePasswordErrorTitle(errorStatus)}</p>
                    <p className="auth-error-message">{errorMessage}</p>
                  </div>
                </div>
              ) : null}

              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="auth-submit"
                disabled={busy || !validation.canSubmit}
              >
                {submitting ? (
                  <>
                    <Loader2 className="icon-spin" />
                    正在加密保存并进入...
                  </>
                ) : (
                  "确认修改并进入控制台"
                )}
              </Button>

              <Button
                type="button"
                variant="secondary"
                className="auth-submit"
                disabled={busy}
                onClick={() => void onLogout()}
              >
                <LogOut />
                暂不修改，退出登录
              </Button>
            </form>
          </Card>
        </div>
      </main>
    </div>
  );
}
