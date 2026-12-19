import { useState, type FormEvent, type RefObject } from "react";

import type { ManualObservation } from "@/api/adminMacro";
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
  MAX_NOTE_LENGTH,
  fieldErrorMessage,
  formatTons,
  locateMacroServerError,
  validateNote,
} from "./macroForm";

export type DeleteObservationDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  seriesName: string;
  observation: ManualObservation | null;
  deleting: boolean;
  onConfirm: (note: string) => Promise<boolean>;
  serverError?: string;
  formError?: string;
  returnFocusTo?: RefObject<HTMLElement | null>;
};

export function DeleteObservationDialog({
  open,
  onOpenChange,
  seriesName,
  observation,
  deleting,
  onConfirm,
  serverError,
  formError,
  returnFocusTo,
}: DeleteObservationDialogProps) {
  const [note, setNote] = useState("");

  const noteError = validateNote(note);
  const serverMessage = serverError?.trim() || undefined;
  const formMessage = formError?.trim() || undefined;
  const serverTarget = serverMessage ? locateMacroServerError(serverMessage) : undefined;

  const fieldError = fieldErrorMessage(
    note ? noteError : null,
    serverTarget === "note" ? serverMessage : undefined,
  );

  const formMessages = [
    formMessage,
    serverTarget !== "note" ? fieldErrorMessage(null, serverMessage) : undefined,
  ].filter((message): message is string => message !== undefined);

  function handleOpenChange(nextOpen: boolean) {
    if (deleting) {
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

  async function handleConfirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (deleting || noteError !== null) {
      return;
    }
    await onConfirm(note.trim());
  }

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogContent onCloseAutoFocus={handleCloseAutoFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle>删除净购金记录</AlertDialogTitle>
          <AlertDialogDescription>
            {observation
              ? `即将删除「${seriesName}」中观测日为 ${observation.obs_date}（${formatTons(observation.value)}）的记录，删除后将自动重算黄金温度。`
              : `即将删除「${seriesName}」的观测记录，删除后将自动重算黄金温度。`}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <form className="macro-form-fields" onSubmit={handleConfirm} noValidate>
          <FormField
            label="删除备注"
            htmlFor="macro-delete-note"
            error={fieldError}
            hint="必填，1–200 字，记录删除原因"
          >
            <Textarea
              id="macro-delete-note"
              rows={3}
              maxLength={MAX_NOTE_LENGTH}
              required
              placeholder="例如：误录入重复季度数据"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              disabled={deleting}
              aria-invalid={fieldError ? true : undefined}
            />
          </FormField>

          {formMessages.map((message) => (
            <FormAlert key={message} title="删除失败" message={message} />
          ))}

          <div className="macro-form-actions">
            <AlertDialogCancel disabled={deleting}>取消</AlertDialogCancel>
            <Button
              type="submit"
              variant="destructive"
              disabled={deleting || noteError !== null}
              aria-busy={deleting || undefined}
            >
              {deleting ? "删除中…" : "确认删除"}
            </Button>
          </div>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
