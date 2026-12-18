import { useEffect, useState, type FormEvent, type RefObject } from "react";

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
import {
  MAX_REASON_LENGTH,
  fieldErrorMessage,
  locateServerError,
  validateReason,
} from "./grantForm";

export type MembershipRevokeDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  revoking: boolean;
  // 返回 true 表示成功：提示、刷新详情和关闭对话框都由调用方负责；失败时返回 false 并自行提示。
  onConfirm: (reason: string) => Promise<boolean>;
  onToast: (type: ToastType, title: string, description?: string) => void;
  // 服务端 422 返回的文案，按内容显示在原因下方或操作按钮上方；调用方在重新打开对话框时清空。
  serverError?: string;
  // 没有字段可挂的失败（网络错误、服务端异常）：显示在操作按钮上方；调用方在重新打开与再次提交时清空。
  formError?: string;
  // 关闭后把焦点还给它指向的元素。不传时 Radix 会去聚焦触发按钮，而这里没有触发按钮，焦点落到 body。
  returnFocusTo?: RefObject<HTMLElement | null>;
};

export function MembershipRevokeDialog({
  open,
  onOpenChange,
  revoking,
  onConfirm,
  onToast,
  serverError,
  formError,
  returnFocusTo,
}: MembershipRevokeDialogProps) {
  const [reason, setReason] = useState("");

  // 关闭后清空，下次打开是干净的初始状态；提交中不允许关闭，所以不会打断进行中的请求。
  useEffect(() => {
    if (!open) {
      setReason("");
    }
  }, [open]);

  // 只输入空白也算没填：确认按钮保持禁用。还没输入时不显示本地提示。空字符串视为没有错误文案。
  const reasonError = validateReason(reason);
  const serverMessage = serverError?.trim() || undefined;
  const formMessage = formError?.trim() || undefined;
  // 撤销只有一个字段：文案点了原因才挂在它下面，其余按 locateServerError 落到弹层级，不硬挂。
  // 落点只取决于文案本身，不随输入变化，所以不用记状态。
  const serverTarget = serverMessage
    ? locateServerError(serverMessage, { kind: "permanent", expiresLocal: "", reason })
    : undefined;
  const fieldError = fieldErrorMessage(
    reason ? reasonError : null,
    serverTarget === "reason" ? serverMessage : undefined,
  );
  const formMessages = [
    formMessage,
    serverTarget === "form" ? fieldErrorMessage(null, serverMessage) : undefined,
  ].filter((message): message is string => message !== undefined);

  // Escape 与取消按钮都会走到这里（AlertDialog 点遮罩不关闭）；提交中不关闭，请求结束后由调用方关闭。
  function handleOpenChange(nextOpen: boolean) {
    if (revoking) {
      return;
    }
    onOpenChange(nextOpen);
  }

  // 关闭后把焦点还给调用方指定的元素。不处理的话 Radix 会去聚焦触发按钮，而这里没有触发按钮，焦点落到 body。
  function handleCloseAutoFocus(event: Event) {
    const target = returnFocusTo?.current;
    if (!target) {
      return;
    }
    event.preventDefault();
    target.focus();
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
      <AlertDialogContent onCloseAutoFocus={handleCloseAutoFocus}>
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

          {formMessages.map((message) => (
            <AuthError key={message} title="撤销失败" message={message} />
          ))}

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
