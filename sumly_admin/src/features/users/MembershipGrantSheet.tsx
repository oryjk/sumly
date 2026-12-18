import { useEffect, useState, type FormEvent, type RefObject } from "react";

import type { AdminMembership, SetMembershipGrantPayload } from "@/api/adminUsers";
import { AuthError } from "@/components/auth/AuthFormParts";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ToastType } from "@/components/ui/toast";
import {
  MAX_REASON_LENGTH,
  buildGrantPayload,
  fieldErrorMessage,
  hasActiveGrant,
  initialGrantFormValues,
  locateServerError,
  validateGrantForm,
  type GrantFormValues,
  type ServerErrorTarget,
} from "./grantForm";

export type MembershipGrantSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // 当前赠送记录，没有记录时为 null；已到期、已撤销按「没有有效赠送」处理。
  membership: AdminMembership | null;
  saving: boolean;
  // 返回 true 表示成功：提示、刷新详情和关闭弹层都由调用方负责；失败时返回 false 并自行提示。
  onSubmit: (payload: SetMembershipGrantPayload) => Promise<boolean>;
  onToast: (type: ToastType, title: string, description?: string) => void;
  // 服务端 422 返回的文案，按内容显示在字段下方或操作按钮上方；调用方在重新打开弹层时清空。
  serverError?: string;
  // 没有字段可挂的失败（网络错误、服务端异常）：显示在操作按钮上方；调用方在重新打开与再次提交时清空。
  formError?: string;
  // 关闭后把焦点还给它指向的元素。不传时 Radix 会去聚焦触发按钮，而这里没有 DialogTrigger，焦点落到 body。
  returnFocusTo?: RefObject<HTMLElement | null>;
};

// 一条服务端文案到达时定下的落点。
type LocatedServerError = {
  message: string;
  target: ServerErrorTarget;
};

export function MembershipGrantSheet({
  open,
  onOpenChange,
  membership,
  saving,
  onSubmit,
  onToast,
  serverError,
  formError,
  returnFocusTo,
}: MembershipGrantSheetProps) {
  const [values, setValues] = useState<GrantFormValues>(() => initialGrantFormValues(membership));
  // 打开时是否有有效赠送，决定标题与确认按钮的文案。
  const [editing, setEditing] = useState(() => hasActiveGrant(membership));
  // 提交过一次之后才显示全部错误；到期时间填了内容时会即时提示。
  const [attempted, setAttempted] = useState(false);
  const [locatedServerError, setLocatedServerError] = useState<LocatedServerError | null>(null);

  // 每次打开都按当时的赠送记录重新预填，关闭后清空，下次打开不会闪现上一次的输入。
  // 只在 open 变化时读取 membership：弹层打开期间页面刷新详情，不应覆盖正在编辑的内容。
  useEffect(() => {
    setValues(initialGrantFormValues(open ? membership : null));
    setEditing(hasActiveGrant(membership));
    setAttempted(false);
  }, [open]);

  // 空字符串视为没有服务端文案，也没有弹层级的错误说明。
  const serverMessage = serverError?.trim() || undefined;
  const formMessage = formError?.trim() || undefined;

  const errors = validateGrantForm(values);
  const expiresError = attempted || values.expiresLocal !== "" ? errors.expires_at : undefined;
  const reasonError = attempted ? errors.reason : undefined;

  // 服务端文案到达时定位一次，规则见 locateServerError：先看文案里的字段名，再看本地校验，最后落到弹层级。
  // 定位结果不随之后的编辑改变，否则用户改好到期时间后，这条文案会挪到别处。
  if ((locatedServerError?.message ?? null) !== (serverMessage ?? null)) {
    setLocatedServerError(
      serverMessage
        ? { message: serverMessage, target: locateServerError(serverMessage, values) }
        : null,
    );
  }

  const expiresFieldError = fieldErrorMessage(
    expiresError,
    locatedServerError?.target === "expires_at" ? locatedServerError.message : undefined,
  );
  const reasonFieldError = fieldErrorMessage(
    reasonError,
    locatedServerError?.target === "reason" ? locatedServerError.message : undefined,
  );
  // 落到弹层级的服务端文案与没有字段可挂的失败一起显示在操作按钮上方。
  const formMessages = [
    formMessage,
    locatedServerError?.target === "form"
      ? fieldErrorMessage(null, locatedServerError.message)
      : undefined,
  ].filter((message): message is string => message !== undefined);

  // Escape、点遮罩、右上角关闭按钮与「取消」都会走到这里；提交中不关闭，请求结束后由调用方关闭。
  function handleOpenChange(nextOpen: boolean) {
    if (saving) {
      return;
    }
    onOpenChange(nextOpen);
  }

  // 关闭后把焦点还给调用方指定的元素。不处理的话 Radix 会去聚焦触发按钮，而这里没有 DialogTrigger，焦点落到 body。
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
    if (saving) {
      return;
    }
    setAttempted(true);
    if (Object.keys(validateGrantForm(values)).length > 0) {
      return;
    }
    try {
      await onSubmit(buildGrantPayload(values));
    } catch {
      // 约定由调用方处理接口错误并返回 false；走到这里说明调用方抛出了未处理的异常。
      onToast("error", "提交失败，请稍后重试");
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="users-grant-sheet"
        closeButtonDisabled={saving}
        onCloseAutoFocus={handleCloseAutoFocus}
      >
        <DialogHeader>
          <DialogTitle>{editing ? "修改赠送" : "赠送会员"}</DialogTitle>
          <DialogDescription>
            {editing ? "修改后" : "赠送后"}，用户端在下次登录或刷新时生效。
          </DialogDescription>
        </DialogHeader>

        {/* 校验提示显示在字段下方，不用浏览器原生气泡；原因上的 required 只是语义，读屏软件会读出「必填」。 */}
        <form className="users-form-fields" onSubmit={handleSubmit} noValidate>
          <div className="users-form-kind" role="group" aria-label="赠送类型">
            <Button
              type="button"
              variant="secondary"
              aria-pressed={values.kind === "permanent"}
              disabled={saving}
              onClick={() => setValues((previous) => ({ ...previous, kind: "permanent" }))}
            >
              永久
            </Button>
            <Button
              type="button"
              variant="secondary"
              aria-pressed={values.kind === "timed"}
              disabled={saving}
              onClick={() => setValues((previous) => ({ ...previous, kind: "timed" }))}
            >
              限时
            </Button>
          </div>

          {values.kind === "timed" ? (
            <FormField
              label="到期时间"
              htmlFor="membership-grant-expires-at"
              error={expiresFieldError}
            >
              <Input
                id="membership-grant-expires-at"
                type="datetime-local"
                value={values.expiresLocal}
                onChange={(event) =>
                  setValues((previous) => ({ ...previous, expiresLocal: event.target.value }))
                }
                disabled={saving}
                aria-invalid={expiresFieldError ? true : undefined}
              />
            </FormField>
          ) : null}

          <FormField
            label="原因"
            htmlFor="membership-grant-reason"
            error={reasonFieldError}
            hint="只填授权原因，不填个人资料"
          >
            <Textarea
              id="membership-grant-reason"
              rows={3}
              maxLength={MAX_REASON_LENGTH}
              required
              value={values.reason}
              onChange={(event) =>
                setValues((previous) => ({ ...previous, reason: event.target.value }))
              }
              disabled={saving}
              aria-invalid={reasonFieldError ? true : undefined}
            />
          </FormField>

          {formMessages.map((message) => (
            <AuthError key={message} title="提交失败" message={message} />
          ))}

          <div className="users-form-actions">
            <Button type="button" variant="secondary" disabled={saving} onClick={() => handleOpenChange(false)}>
              取消
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={saving}
              aria-busy={saving || undefined}
            >
              {saving ? "提交中…" : editing ? "确认修改" : "确认赠送"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
