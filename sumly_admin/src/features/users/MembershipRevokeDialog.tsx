import { useEffect, useState, type FormEvent } from "react";

import { AuthError } from "@/components/auth/AuthFormParts";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Textarea } from "@/components/ui/textarea";
import type { ToastType } from "@/components/ui/toast";
import { MAX_REASON_LENGTH, fieldErrorMessage, validateReason } from "./grantForm";

export type MembershipRevokeDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  revoking: boolean;
  // 返回 true 表示成功：提示、刷新详情和关闭对话框都由调用方负责；失败时返回 false 并自行提示。
  onConfirm: (reason: string) => Promise<boolean>;
  onToast: (type: ToastType, title: string, description?: string) => void;
  // 服务端 422 返回的文案，显示在原因字段下方；调用方在重新打开对话框时清空。
  serverError?: string;
  // 没有字段可挂的失败（网络错误、服务端异常）：显示在操作按钮上方；调用方在重新打开与再次提交时清空。
  formError?: string;
};

export function MembershipRevokeDialog({
  open,
  onOpenChange,
  revoking,
  onConfirm,
  onToast,
  serverError,
  formError,
}: MembershipRevokeDialogProps) {
  const [reason, setReason] = useState("");

  // 关闭后清空，下次打开是干净的初始状态；提交中不允许关闭，所以不会打断进行中的请求。
  useEffect(() => {
    if (!open) {
      setReason("");
    }
  }, [open]);

  // 只输入空白也算没填：确认按钮保持禁用。还没输入时不显示本地提示。空字符串的服务端文案视为没有。
  const reasonError = validateReason(reason);
  const fieldError = fieldErrorMessage(reason ? reasonError : null, serverError?.trim() || undefined);
  // 空字符串视为没有弹层级的错误说明。
  const formMessage = formError?.trim() || undefined;

  // Escape 与取消按钮都会走到这里（AlertDialog 点遮罩不关闭）；提交中不关闭，请求结束后由调用方关闭。
  function handleOpenChange(nextOpen: boolean) {
    if (revoking) {
      return;
    }
    onOpenChange(nextOpen);
  }

  async function handleConfirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (revoking || reasonError !== null) {
      return;
    }
    try {
      await onConfirm(reason.trim());
    } catch {
      // 约定由调用方处理接口错误并返回 false；走到这里说明调用方抛出了未处理的异常。
      onToast("error", "撤销失败，请稍后重试");
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>撤销赠送</AlertDialogTitle>
          <AlertDialogDescription>
            撤销后，用户端在下次登录或刷新时失去赠送权益，不会影响用户的 Apple 订阅。
          </AlertDialogDescription>
        </AlertDialogHeader>

        <form className="users-form-fields" onSubmit={handleConfirm}>
          <FormField label="撤销原因" htmlFor="membership-revoke-reason" error={fieldError}>
            <Textarea
              id="membership-revoke-reason"
              rows={3}
              maxLength={MAX_REASON_LENGTH}
              required
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              disabled={revoking}
              aria-invalid={fieldError ? true : undefined}
            />
          </FormField>

          {formMessage ? <AuthError title="撤销失败" message={formMessage} /> : null}

          <div className="users-form-actions">
            <AlertDialogCancel disabled={revoking}>取消</AlertDialogCancel>
            <Button
              type="submit"
              variant="destructive"
              disabled={revoking || reasonError !== null}
              aria-busy={revoking || undefined}
            >
              {revoking ? "提交中…" : "确认撤销"}
            </Button>
          </div>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
