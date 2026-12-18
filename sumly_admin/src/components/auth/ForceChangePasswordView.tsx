import { useState, type FormEvent } from "react";
import { Database, KeyRound, Loader2, LogOut, ShieldAlert } from "lucide-react";

import { changeAdminPassword } from "@/api/auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormAlert } from "@/components/ui/form-alert";
import { FormField } from "@/components/ui/form-field";
import { AdminApiError } from "@/lib/apiClient";
import type { AdminSession } from "@/lib/authSession";
import { PASSWORD_MIN_LENGTH, passwordLength, validatePasswordChange } from "@/lib/password";

import {
  PasswordField,
  RuleRow,
  StrengthMeter,
  passwordLengthRuleLabel,
} from "./AuthFormParts";

interface ForceChangePasswordViewProps {
  session: AdminSession;
  loggingOut: boolean;
  onPasswordChanged: (username: string) => void;
  onLogout: () => Promise<void> | void;
}

// 401 与 422 的标题与改密对话框（ChangePasswordDialog）逐字相同，两个改密界面不要各说各的。
function forcePasswordErrorTitle(status: number | null): string {
  if (status === 401) {
    return "当前密码错误或会话失效（HTTP 401）";
  }
  if (status === 422) {
    return "密码校验未通过（HTTP 422）";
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
            <p className="auth-subtitle">完成初始密码更换后，即可立即进入管理后台</p>
          </header>

          <Card className="auth-card">
            <form className="auth-form" onSubmit={handleSubmit}>
              <div className="force-password-notice">
                <Database />
                <div>
                  <p className="force-password-notice-title">新密码将以哈希形式保存到数据库</p>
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
                <StrengthMeter strength={validation.strength} length={passwordLength(newPassword)} />
                <ul className="auth-rules" role="list">
                  <RuleRow
                    passed={validation.lengthOk && validation.maxBytesOk}
                    active={newPassword.length > 0}
                    label={passwordLengthRuleLabel(passwordLength(newPassword), validation.byteLength)}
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
                <FormAlert title={forcePasswordErrorTitle(errorStatus)} message={errorMessage} />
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
                    正在保存并进入...
                  </>
                ) : (
                  "确认修改并进入管理后台"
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
