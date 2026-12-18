import { useEffect, useState, type FormEvent, type RefObject } from "react";
import { CheckCircle2, KeyRound, Loader2, ShieldCheck, X } from "lucide-react";

import { changeAdminPassword } from "@/api/auth";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormAlert } from "@/components/ui/form-alert";
import { FormField } from "@/components/ui/form-field";
import { AdminApiError } from "@/lib/apiClient";
import type { AdminSession } from "@/lib/authSession";
import { PASSWORD_MIN_LENGTH, validatePasswordChange } from "@/lib/password";

import {
  PasswordField,
  RuleRow,
  StrengthMeter,
  passwordLengthRuleLabel,
} from "./AuthFormParts";

interface ChangePasswordDialogProps {
  open: boolean;
  session: AdminSession;
  onClose: () => void;
  onSuccess: (username: string) => void;
  // 顶栏「修改密码」按钮：对话框不是由 DialogTrigger 打开的，Radix 关闭时不会自己把焦点还回去。
  returnFocusTo?: RefObject<HTMLElement | null>;
}

function changePasswordErrorTitle(status: number | null): string {
  if (status === 401) {
    return "当前密码错误或会话失效（HTTP 401）";
  }
  if (status === 422) {
    return "密码校验未通过（HTTP 422）";
  }
  return "修改密码失败";
}

export function ChangePasswordDialog({
  open,
  session,
  onClose,
  onSuccess,
  returnFocusTo,
}: ChangePasswordDialogProps) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);

  // 关闭后清空表单，下次打开是干净的初始状态。
  // 提交中不允许关闭，所以这里不会打断进行中的请求。
  useEffect(() => {
    if (open) {
      return;
    }
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setShowCurrent(false);
    setShowNew(false);
    setShowConfirm(false);
    setErrorMessage(null);
    setErrorStatus(null);
  }, [open]);

  // Escape、点遮罩和右上角关闭按钮都会走到这里，统一拦住提交中的关闭。
  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen || submitting) {
      return;
    }
    onClose();
  }

  const validation = validatePasswordChange(currentPassword, newPassword, confirmPassword);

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
      onSuccess(result.username || session.username);
    } catch (error) {
      if (error instanceof AdminApiError) {
        setErrorMessage(error.message);
        setErrorStatus(error.status || null);
      } else {
        setErrorMessage("修改密码失败，请稍后重试");
        setErrorStatus(null);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {/* 不用 DialogContent 自带的关闭按钮：它提交中仍可点击；换成下面自己的那一个 */}
      <DialogContent
        className="change-password-content"
        showCloseButton={false}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusTo?.current?.focus();
        }}
      >
        <div className="change-password-heading">
          <div className="change-password-title-row">
            <span className="change-password-mark" aria-hidden="true">
              <KeyRound />
            </span>
            <DialogTitle>修改管理员密码</DialogTitle>
          </div>
          <DialogDescription>
            当前账号：<code className="change-password-account">{session.username}</code>
          </DialogDescription>
        </div>

        <div className="change-password-notice">
          <ShieldCheck />
          <p>新密码将以哈希形式保存到数据库。修改成功后，当前登录会话保持有效，其他设备或标签页的旧会话将自动注销。</p>
        </div>

        <form className="auth-form" onSubmit={handleSubmit}>
          <FormField label="当前密码" htmlFor="modal-current-password">
            <PasswordField
              id="modal-current-password"
              name="当前密码"
              autoComplete="current-password"
              autoFocus
              value={currentPassword}
              onChange={setCurrentPassword}
              show={showCurrent}
              onToggle={() => setShowCurrent((previous) => !previous)}
              placeholder="请输入当前正在使用的密码"
              disabled={submitting}
            />
          </FormField>

          <FormField label="新密码" htmlFor="modal-new-password">
            <PasswordField
              id="modal-new-password"
              name="新密码"
              autoComplete="new-password"
              value={newPassword}
              onChange={setNewPassword}
              show={showNew}
              onToggle={() => setShowNew((previous) => !previous)}
              placeholder={`请输入至少 ${PASSWORD_MIN_LENGTH} 位新密码`}
              disabled={submitting}
            />
            <StrengthMeter strength={validation.strength} length={newPassword.length} />
            <ul className="auth-rules" role="list">
              <RuleRow
                passed={validation.lengthOk && validation.maxBytesOk}
                active={newPassword.length > 0}
                label={passwordLengthRuleLabel(newPassword.length, validation.byteLength)}
              />
              <RuleRow
                passed={validation.differentFromCurrent}
                active={newPassword.length > 0 && currentPassword.length > 0}
                label="不能与当前密码相同"
              />
            </ul>
          </FormField>

          <FormField label="确认新密码" htmlFor="modal-confirm-password">
            <PasswordField
              id="modal-confirm-password"
              name="确认密码"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={setConfirmPassword}
              show={showConfirm}
              onToggle={() => setShowConfirm((previous) => !previous)}
              placeholder="请再次输入新密码"
              disabled={submitting}
              invalid={confirmPassword.length > 0 && !validation.confirmMatches}
            />
            {confirmPassword.length > 0 ? (
              <p className="auth-match" data-match={validation.confirmMatches} role="status">
                {validation.confirmMatches ? "两次输入一致" : "两次输入不一致"}
              </p>
            ) : null}
          </FormField>

          {errorMessage ? (
            <FormAlert title={changePasswordErrorTitle(errorStatus)} message={errorMessage} />
          ) : null}

          <DialogFooter>
            <Button type="button" variant="secondary" disabled={submitting} onClick={onClose}>
              取消
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={submitting || !validation.canSubmit}
            >
              {submitting ? (
                <>
                  <Loader2 className="icon-spin" />
                  保存中...
                </>
              ) : (
                <>
                  <CheckCircle2 />
                  确认修改密码
                </>
              )}
            </Button>
          </DialogFooter>
        </form>

        {/* 放在内容之后，打开对话框时默认聚焦的仍是「当前密码」输入框 */}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="change-password-close"
          aria-label="关闭修改密码弹窗"
          disabled={submitting}
          onClick={() => handleOpenChange(false)}
        >
          <X />
        </Button>
      </DialogContent>
    </Dialog>
  );
}
