import { useState, type FormEvent } from "react";

import type { AdminUserDetail, UpdateUserProfilePayload, UserType } from "@/api/adminUsers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormAlert } from "@/components/ui/form-alert";
import { FormField } from "@/components/ui/form-field";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { formatBeijingTime } from "@/lib/format";
import { fieldErrorMessage } from "./grantForm";
import {
  ADMIN_NOTE_MAX_LENGTH,
  USER_TYPE_OPTIONS,
  buildUpdateProfilePayload,
  countCodePoints,
  isProfileDirty,
  userTypeBadge,
  userTypeShortLabel,
  userTypeSourceLabel,
  validateAdminNote,
} from "./userProfileModel";

export interface UserProfileCardProps {
  user: AdminUserDetail;
  saving: boolean;
  disabled: boolean;
  serverError?: string;
  formError?: string;
  onSubmit: (payload: UpdateUserProfilePayload) => Promise<boolean>;
}

function profileSignature(user: AdminUserDetail): string {
  return `${user.id}:${user.user_type}:${user.admin_note}:${user.profile_updated_at ?? ""}`;
}

export function UserProfileCard({
  user,
  saving,
  disabled,
  serverError,
  formError,
  onSubmit,
}: UserProfileCardProps) {
  const signature = profileSignature(user);
  const [syncedSignature, setSyncedSignature] = useState(signature);
  const [userType, setUserType] = useState<UserType>(user.user_type);
  const [adminNote, setAdminNote] = useState(user.admin_note);
  const [attempted, setAttempted] = useState(false);

  if (syncedSignature !== signature) {
    setSyncedSignature(signature);
    setUserType(user.user_type);
    setAdminNote(user.admin_note);
    setAttempted(false);
  }

  const dirty = isProfileDirty(
    { user_type: user.user_type, admin_note: user.admin_note },
    { user_type: userType, admin_note: adminNote },
  );
  const noteCount = countCodePoints(adminNote.trim());
  const localNoteError = validateAdminNote(adminNote);
  const shownLocalError = attempted || adminNote !== user.admin_note ? localNoteError : null;

  const serverMessage = serverError?.trim() || undefined;
  const formMessage = formError?.trim() || undefined;
  const isNoteServerError = Boolean(
    serverMessage && /\b(?:admin_note|note)\b|备注/i.test(serverMessage),
  );
  const noteFieldError = fieldErrorMessage(
    shownLocalError,
    isNoteServerError ? serverMessage : undefined,
  );
  const formMessages = [
    formMessage,
    serverMessage && !isNoteServerError ? fieldErrorMessage(null, serverMessage) : undefined,
  ].filter((message): message is string => message !== undefined);

  const badge = userTypeBadge(user.user_type, user.user_type_source);
  const controlsDisabled = saving || disabled;

  function handleReset() {
    setUserType(user.user_type);
    setAdminNote(user.admin_note);
    setAttempted(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (controlsDisabled || !dirty) {
      return;
    }
    setAttempted(true);
    if (localNoteError !== null) {
      return;
    }
    await onSubmit(buildUpdateProfilePayload({ user_type: userType, admin_note: adminNote }));
  }

  return (
    <Card>
      <div className="user-card-title">
        <h2>运营归属与备注</h2>
        <div className="user-card-badges">
          {badge ? (
            <Badge variant={badge.variant}>{badge.label}</Badge>
          ) : (
            <Badge variant="secondary">{userTypeShortLabel(user.user_type)}</Badge>
          )}
          {user.is_dev_openid ? <Badge variant="muted">dev- 登录</Badge> : null}
        </div>
      </div>

      <dl className="user-field-list">
        <dt>分类来源</dt>
        <dd>{userTypeSourceLabel(user.user_type_source)}</dd>
        <dt>上次更新</dt>
        <dd className={user.profile_updated_at ? "user-field-mono" : undefined}>
          {user.profile_updated_at
            ? `${user.profile_updated_by.trim() || "管理员"} · ${formatBeijingTime(user.profile_updated_at)}`
            : "尚未人工修改"}
        </dd>
      </dl>

      <Separator />

      <form className="users-form-fields" onSubmit={handleSubmit} noValidate>
        <div className="user-profile-type-field">
          <span className="user-profile-field-label" id="user-profile-type-label">
            归属分类
          </span>
          <div
            className="user-profile-type-group"
            role="group"
            aria-labelledby="user-profile-type-label"
          >
            {USER_TYPE_OPTIONS.map((option) => (
              <Button
                key={option.value}
                type="button"
                variant="secondary"
                size="sm"
                aria-pressed={userType === option.value}
                disabled={controlsDisabled}
                onClick={() => setUserType(option.value)}
              >
                {option.label}
              </Button>
            ))}
          </div>
        </div>

        <FormField
          label="内部备注"
          htmlFor="user-profile-admin-note"
          error={noteFieldError}
          hint={`已输入 ${noteCount} / ${ADMIN_NOTE_MAX_LENGTH} 字（选填，仅运营后台可见）`}
        >
          <Textarea
            id="user-profile-admin-note"
            rows={3}
            maxLength={ADMIN_NOTE_MAX_LENGTH}
            placeholder="例如：内部主力机、TestFlight 热心内测用户、问题排查测试号"
            value={adminNote}
            onChange={(event) => setAdminNote(event.target.value)}
            disabled={controlsDisabled}
            aria-invalid={noteFieldError ? true : undefined}
          />
        </FormField>

        {formMessages.map((message) => (
          <FormAlert key={message} title="保存失败" message={message} />
        ))}

        <div className="user-profile-actions">
          {dirty ? (
            <Button type="button" variant="secondary" disabled={controlsDisabled} onClick={handleReset}>
              还原
            </Button>
          ) : null}
          <Button
            type="submit"
            variant="primary"
            disabled={controlsDisabled || !dirty || localNoteError !== null}
            aria-busy={saving || undefined}
          >
            {saving ? "保存中…" : "保存归属"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
