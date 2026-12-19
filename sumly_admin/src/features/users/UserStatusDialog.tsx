import { useState, type FormEvent, type RefObject } from "react";

import type { UpdateUserStatusPayload } from "@/api/adminUsers";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/form-alert";
import { FormField } from "@/components/ui/form-field";
import { Textarea } from "@/components/ui/textarea";
import { fieldErrorMessage } from "./grantForm";
import {
  STATUS_REASON_MAX_LENGTH,
  countCodePoints,
  nextAccountStatus,
  validateStatusReason,
} from "./userProfileModel";

export interface UserStatusDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentStatus: "active" | "frozen";
  nickname: string;
  saving: boolean;
  onConfirm: (payload: UpdateUserStatusPayload) => Promise<boolean>;
  serverError?: string;
  formError?: string;
  returnFocusTo?: RefObject<HTMLElement | null>;
}

export function UserStatusDialog({
  open,
  onOpenChange,
  currentStatus,
  nickname,
  saving,
  onConfirm,
  serverError,
  formError,
  returnFocusTo,
}: UserStatusDialogProps) {
  // 调用方每打开一次都递增 key 重建实例，目标状态与原因都在首帧确定。
  const [targetStatus] = useState<"active" | "frozen">(() => nextAccountStatus(currentStatus));
  const [reason, setReason] = useState("");
  const isFreeze = targetStatus === "frozen";
  const displayName = nickname.trim() || "该用户";

  const reasonError = validateStatusReason(reason);
  const reasonCount = countCodePoints(reason.trim());
  const serverMessage = serverError?.trim() || undefined;
  const formMessage = formError?.trim() || undefined;
  const isReasonServerError = Boolean(serverMessage && /\breason\b|原因/i.test(serverMessage));
  const fieldError = fieldErrorMessage(
    reason ? reasonError : null,
    isReasonServerError ? serverMessage : undefined,
  );
  const formMessages = [
    formMessage,
    serverMessage && !isReasonServerError ? fieldErrorMessage(null, serverMessage) : undefined,
  ].filter((message): message is string => message !== undefined);

  function handleOpenChange(nextOpen: boolean) {
    if (saving) {
      return;
    }
    onOpenChange(nextOpen);
  }

  function handleCloseAutoFocus(event: Event) {
    const target = returnFocusTo?.current;
    if (!target) {
      return;
    }
    event.preventDefault();
    target.focus();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || reasonError !== null) {
      return;
    }
    await onConfirm({ status: targetStatus, reason: reason.trim() });
  }

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogContent onCloseAutoFocus={handleCloseAutoFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle>{isFreeze ? "冻结账号" : "解冻账号"}</AlertDialogTitle>
          <AlertDialogDescription>
            {isFreeze
              ? `确认冻结「${displayName}」？冻结后该用户的所有登录会话将立即失效，无法继续登录或云同步。`
              : `确认解冻「${displayName}」？解冻后该用户将恢复正常登录与使用。`}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <form className="users-form-fields" onSubmit={handleSubmit} noValidate>
          <FormField
            label={isFreeze ? "冻结原因" : "解冻原因"}
            htmlFor="user-status-reason"
            error={fieldError}
            hint={`已输入 ${reasonCount} / ${STATUS_REASON_MAX_LENGTH} 字（必填，将记入后台操作日志）`}
          >
            <Textarea
              id="user-status-reason"
              rows={3}
              maxLength={STATUS_REASON_MAX_LENGTH}
              required
              placeholder={isFreeze ? "请填写冻结原因（如违规测试、异常请求）" : "请填写解冻原因"}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              disabled={saving}
              aria-invalid={fieldError ? true : undefined}
            />
          </FormField>

          {formMessages.map((message) => (
            <FormAlert
              key={message}
              title={isFreeze ? "冻结失败" : "解冻失败"}
              message={message}
            />
          ))}

          <div className="users-form-actions">
            <AlertDialogCancel disabled={saving}>取消</AlertDialogCancel>
            <Button
              type="submit"
              variant={isFreeze ? "destructive" : "primary"}
              disabled={saving || reasonError !== null}
              aria-busy={saving || undefined}
            >
              {saving ? "提交中…" : isFreeze ? "确认冻结" : "确认解冻"}
            </Button>
          </div>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
