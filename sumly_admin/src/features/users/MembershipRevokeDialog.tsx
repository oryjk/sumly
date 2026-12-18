import { useState, type FormEvent, type RefObject } from "react";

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
  // 返回 true 表示成功：提示、刷新详情和关闭对话框都由调用方负责；失败时返回 false 并自行提示，
  // 接口错误一律在调用方处理，不向这里抛出。
  onConfirm: (reason: string) => Promise<boolean>;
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
  serverError,
  formError,
  returnFocusTo,
}: MembershipRevokeDialogProps) {
  // 调用方每打开一次都换一个新实例（key 递增），所以原因总是从空开始，上一次的输入不会留下来。
  // 提交中不允许关闭，换实例不会打断进行中的请求。
  const [reason, setReason] = useState("");

  // 只输入空白也算没填：确认按钮保持禁用。还没输入时不显示本地提示。空字符串视为没有错误文案。
  const reasonError = validateReason(reason);
  const serverMessage = serverError?.trim() || undefined;
  const formMessage = formError?.trim() || undefined;
  // 撤销只有一个字段：文案点了原因才挂在它下面。其余都显示在操作按钮上方，不硬挂到原因下面——
  // 包括点到 expires_at 的文案（locateServerError 会把它定位到到期时间，而撤销表单没有这个字段）。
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
    serverTarget !== "reason" ? fieldErrorMessage(null, serverMessage) : undefined,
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
    // 接口错误（含网络错误、服务端异常）由调用方提示并返回 false，这里不再另提示。
    await onConfirm(reason.trim());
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

        {/* 校验提示显示在字段下方，不用浏览器原生气泡；原因上的 required 只是语义，读屏软件会读出「必填」。 */}
        <form className="users-form-fields" onSubmit={handleConfirm} noValidate>
          <FormField label="撤销原因" htmlFor="membership-revoke-reason" error={fieldError}>
            <Textarea
              id="membership-revoke-reason"
              rows={3}
              // maxLength 按 UTF-16 码元计、校验按码点计：含增补字符（emoji 等，一个占两个码元）时实际能输入的字数更少，只会比上限短，不会超。
              maxLength={MAX_REASON_LENGTH}
              required
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              disabled={revoking}
              aria-invalid={fieldError ? true : undefined}
            />
          </FormField>

          {formMessages.map((message) => (
            <FormAlert key={message} title="撤销失败" message={message} />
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
