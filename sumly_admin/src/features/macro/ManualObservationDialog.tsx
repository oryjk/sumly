import { useState, type FormEvent, type RefObject } from "react";

import type {
  ManualObservation,
  UpsertManualObservationPayload,
} from "@/api/adminMacro";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormAlert } from "@/components/ui/form-alert";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  MAX_NOTE_LENGTH,
  buildObservationPayload,
  fieldErrorMessage,
  initialObservationFormValues,
  locateMacroServerError,
  validateObservationForm,
  type MacroServerErrorTarget,
  type ObservationFormValues,
} from "./macroForm";

export type ManualObservationDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  seriesId: string;
  seriesName: string;
  observation: ManualObservation | null;
  saving: boolean;
  onSubmit: (payload: UpsertManualObservationPayload) => Promise<boolean>;
  serverError?: string;
  formError?: string;
  returnFocusTo?: RefObject<HTMLElement | null>;
};

type LocatedServerError = {
  message: string;
  target: MacroServerErrorTarget;
};

export function ManualObservationDialog({
  open,
  onOpenChange,
  seriesId,
  seriesName,
  observation,
  saving,
  onSubmit,
  serverError,
  formError,
  returnFocusTo,
}: ManualObservationDialogProps) {
  const [values, setValues] = useState<ObservationFormValues>(() =>
    initialObservationFormValues(observation),
  );
  const [editing] = useState(() => observation !== null);
  const [attempted, setAttempted] = useState(false);
  const [locatedServerError, setLocatedServerError] = useState<LocatedServerError | null>(null);

  const serverMessage = serverError?.trim() || undefined;
  const formMessage = formError?.trim() || undefined;

  if ((locatedServerError?.message ?? null) !== (serverMessage ?? null)) {
    setLocatedServerError(
      serverMessage
        ? { message: serverMessage, target: locateMacroServerError(serverMessage) }
        : null,
    );
  }

  const errors = validateObservationForm(values);
  const obsDateLocal = attempted || values.obsDate !== "" ? errors.obs_date : undefined;
  const releaseDateLocal = attempted || values.releaseDate !== "" ? errors.release_date : undefined;
  const valueLocal = attempted || values.value !== "" ? errors.value : undefined;
  const noteLocal = attempted ? errors.note : undefined;

  const obsDateError = fieldErrorMessage(
    obsDateLocal,
    locatedServerError?.target === "obs_date" ? locatedServerError.message : undefined,
  );
  const releaseDateError = fieldErrorMessage(
    releaseDateLocal,
    locatedServerError?.target === "release_date" ? locatedServerError.message : undefined,
  );
  const valueError = fieldErrorMessage(
    valueLocal,
    locatedServerError?.target === "value" ? locatedServerError.message : undefined,
  );
  const noteError = fieldErrorMessage(
    noteLocal,
    locatedServerError?.target === "note" ? locatedServerError.message : undefined,
  );

  const formMessages = [
    formMessage,
    locatedServerError?.target === "form"
      ? fieldErrorMessage(null, locatedServerError.message)
      : undefined,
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
    if (saving) {
      return;
    }
    setAttempted(true);
    if (Object.keys(validateObservationForm(values)).length > 0) {
      return;
    }
    await onSubmit(buildObservationPayload(values));
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="macro-observation-sheet"
        closeButtonDisabled={saving}
        onCloseAutoFocus={handleCloseAutoFocus}
      >
        <DialogHeader>
          <DialogTitle>{editing ? "编辑净购金记录" : "新增净购金记录"}</DialogTitle>
          <DialogDescription>
            {seriesName}（{seriesId}）。保存后将自动重算黄金温度。
          </DialogDescription>
        </DialogHeader>

        <form className="macro-form-fields" onSubmit={handleSubmit} noValidate>
          <FormField
            label="观测日"
            htmlFor="macro-obs-date"
            error={obsDateError}
            hint={
              editing
                ? "编辑模式下观测日不可修改；如需变更日期请新增后删除旧记录"
                : "格式 YYYY-MM-DD，例如季末日期 2026-03-31"
            }
          >
            <Input
              id="macro-obs-date"
              type="date"
              required
              value={values.obsDate}
              onChange={(event) =>
                setValues((previous) => ({ ...previous, obsDate: event.target.value }))
              }
              disabled={saving || editing}
              aria-invalid={obsDateError ? true : undefined}
            />
          </FormField>

          <FormField
            label="发布日（可选）"
            htmlFor="macro-release-date"
            error={releaseDateError}
            hint="选填；若填写须为合法日期且不早于观测日"
          >
            <Input
              id="macro-release-date"
              type="date"
              value={values.releaseDate}
              onChange={(event) =>
                setValues((previous) => ({ ...previous, releaseDate: event.target.value }))
              }
              disabled={saving}
              aria-invalid={releaseDateError ? true : undefined}
            />
          </FormField>

          <FormField
            label="净购金吨数（吨）"
            htmlFor="macro-obs-value"
            error={valueError}
            hint="允许范围 -5000 至 5000，负值代表净卖出"
          >
            <Input
              id="macro-obs-value"
              type="number"
              inputMode="decimal"
              step="any"
              required
              placeholder="例如 245.5"
              value={values.value}
              onChange={(event) =>
                setValues((previous) => ({ ...previous, value: event.target.value }))
              }
              disabled={saving}
              aria-invalid={valueError ? true : undefined}
            />
          </FormField>

          <FormField
            label="操作备注"
            htmlFor="macro-obs-note"
            error={noteError}
            hint="必填，1–200 字，记录数据来源或修订说明"
          >
            <Textarea
              id="macro-obs-note"
              rows={3}
              maxLength={MAX_NOTE_LENGTH}
              required
              placeholder="例如：WGC 2026 Q1 黄金需求趋势报告"
              value={values.note}
              onChange={(event) =>
                setValues((previous) => ({ ...previous, note: event.target.value }))
              }
              disabled={saving}
              aria-invalid={noteError ? true : undefined}
            />
          </FormField>

          {formMessages.map((message) => (
            <FormAlert key={message} title="保存失败" message={message} />
          ))}

          <div className="macro-form-actions">
            <Button
              type="button"
              variant="secondary"
              disabled={saving}
              onClick={() => handleOpenChange(false)}
            >
              取消
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={saving}
              aria-busy={saving || undefined}
            >
              {saving ? "保存中…" : editing ? "保存修改" : "确认新增"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
