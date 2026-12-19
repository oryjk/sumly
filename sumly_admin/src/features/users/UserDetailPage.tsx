import {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
  type RefObject,
} from "react";
import { AlertCircle, Copy, RefreshCw, UserX } from "lucide-react";

import {
  fetchAdminUser,
  revokeMembershipGrant,
  setMembershipGrant,
  updateUserProfile,
  updateUserStatus,
  type AdminMembership,
  type AdminUserDetail,
  type MembershipState,
  type SetMembershipGrantPayload,
  type UpdateUserProfilePayload,
  type UpdateUserStatusPayload,
} from "@/api/adminUsers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import type { ToastType } from "@/components/ui/toast";
import { AdminApiError } from "@/lib/apiClient";
import { formatBeijingTime, formatRelativeTime, remainingDays } from "@/lib/format";
import { usersPath } from "@/lib/routes";
import { MembershipGrantSheet } from "./MembershipGrantSheet";
import { MembershipRevokeDialog } from "./MembershipRevokeDialog";
import { UserAvatar } from "./UserAvatar";
import { UserProfileCard } from "./UserProfileCard";
import { UserStatusDialog } from "./UserStatusDialog";
import { hasActiveGrant } from "./grantForm";
import { providerLabel, statusLabel } from "./userListModel";
import {
  channelLabel,
  feedbackCategoryLabel,
  feedbackStatusMeta,
  operationActionLabel,
  userTypeBadge,
} from "./userProfileModel";

export interface UserDetailPageProps {
  apiBase: string;
  token: string;
  userId: number;
  onNavigate: (path: string) => void;
  onUnauthorized: (message?: string) => void;
  onMustChangePassword: (message?: string) => void;
  /** 复制用户 ID 与写操作的结果提示；加载方面的错误都在页面内展示。 */
  onToast: (type: ToastType, title: string, description?: string) => void;
}

// 成功、未找到、加载失败都记下是哪个 userId 的结果：userId 变化之后这些状态已经过期，
// 渲染时统一与当前的 userId 比较。
type DetailState =
  | { status: "loading" }
  | { status: "success"; userId: number; data: AdminUserDetail }
  | { status: "not-found"; userId: number }
  | { status: "error"; userId: number; message: string };

type BadgeVariant = NonNullable<ComponentProps<typeof Badge>["variant"]>;

// 账号状态始终用徽标显示；「已冻结」与列表页同为红标。
const STATUS_BADGE_VARIANTS: Record<AdminUserDetail["status"], BadgeVariant> = {
  active: "success",
  frozen: "destructive",
};

// 赠送记录的四种状态。列表页只看得到前两种，徽标沿用列表页的叫法；已到期与已撤销只出现在详情里。
const MEMBERSHIP_HEADLINES: Record<
  MembershipState,
  { title: string; variant: BadgeVariant; label: string }
> = {
  permanent: { title: "永久赠送", variant: "default", label: "赠送·永久" },
  timed: { title: "限时赠送", variant: "default", label: "赠送·限时" },
  expired: { title: "赠送已到期", variant: "muted", label: "已到期" },
  revoked: { title: "赠送已撤销", variant: "muted", label: "已撤销" },
};

type FieldRow = { label: string; value: ReactNode; mono?: boolean };

// navigator.clipboard 只在安全上下文（https 或 localhost）里存在，手机经局域网 http 访问时是 undefined。
// 不可用或写入失败都返回 false，由调用方提示手动复制。
async function copyText(text: string): Promise<boolean> {
  if (!navigator.clipboard) {
    return false;
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function remainingDaysLabel(days: number): string {
  if (days === 0) {
    return "已到期";
  }
  return `${days} 天`;
}

// 记录里没有的时间不出对应的行：永久赠送没有到期时间，只有已撤销的记录才有撤销时间。
function membershipRows(membership: AdminMembership, now: number): FieldRow[] {
  const rows: FieldRow[] = [];

  if (membership.state === "revoked") {
    rows.push({ label: "撤销时间", value: formatBeijingTime(membership.revoked_at), mono: true });
  }
  if (membership.expires_at) {
    rows.push({ label: "到期时间", value: formatBeijingTime(membership.expires_at), mono: true });
  }
  if (membership.state === "timed") {
    const days = remainingDays(membership.expires_at, now);
    if (days !== null) {
      rows.push({ label: "剩余天数", value: remainingDaysLabel(days), mono: true });
    }
  }
  rows.push({ label: "赠送时间", value: formatBeijingTime(membership.granted_at), mono: true });
  rows.push({ label: "赠送原因", value: membership.reason.trim() || "—" });

  return rows;
}

const UPDATED_TITLE = "已更新";
const UPDATED_DESCRIPTION = "用户端在下次登录或刷新时生效";

export function UserDetailPage({
  apiBase,
  token,
  userId,
  onNavigate,
  onUnauthorized,
  onMustChangePassword,
  onToast,
}: UserDetailPageProps) {
  const [detail, setDetail] = useState<DetailState>({ status: "loading" });
  const [retryCount, setRetryCount] = useState(0);
  const requestSeq = useRef(0);
  const activeControllerRef = useRef<AbortController | null>(null);

  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // 会员赠送/撤销弹层状态
  const [grantOpen, setGrantOpen] = useState(false);
  const [revokeOpen, setRevokeOpen] = useState(false);
  const [grantSeq, setGrantSeq] = useState(0);
  const [revokeSeq, setRevokeSeq] = useState(0);
  const [saving, setSaving] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [serverError, setServerError] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const membershipTitleRef = useRef<HTMLHeadingElement | null>(null);

  // 运营归属内联保存状态
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileServerError, setProfileServerError] = useState<string | undefined>(undefined);
  const [profileFormError, setProfileFormError] = useState<string | undefined>(undefined);

  // 账号冻结/解冻确认弹层状态
  const [statusOpen, setStatusOpen] = useState(false);
  const [statusSeq, setStatusSeq] = useState(0);
  const [statusSaving, setStatusSaving] = useState(false);
  const [statusServerError, setStatusServerError] = useState<string | undefined>(undefined);
  const [statusFormError, setStatusFormError] = useState<string | undefined>(undefined);
  const basicTitleRef = useRef<HTMLHeadingElement | null>(null);

  const requestDetail = useCallback(
    (showLoading: boolean): Promise<void> => {
      activeControllerRef.current?.abort();
      const controller = new AbortController();
      activeControllerRef.current = controller;

      const seq = requestSeq.current + 1;
      requestSeq.current = seq;
      if (showLoading) {
        setDetail({ status: "loading" });
      }

      return fetchAdminUser(apiBase, token, userId, { signal: controller.signal })
        .then((data) => {
          if (seq !== requestSeq.current) {
            return;
          }
          setDetail({ status: "success", userId, data });
        })
        .catch((error: unknown) => {
          if (seq !== requestSeq.current) {
            return;
          }
          if (error instanceof AdminApiError && error.isAborted) {
            return;
          }
          if (!(error instanceof AdminApiError)) {
            setDetail({ status: "error", userId, message: "用户详情加载失败，请稍后重试" });
            return;
          }
          if (error.isUnauthorized) {
            onUnauthorized(error.message);
            return;
          }
          if (error.isMustChangePassword) {
            onMustChangePassword(error.message);
            return;
          }
          if (error.isNotFound && error.code === 404) {
            setDetail({ status: "not-found", userId });
            return;
          }
          setDetail({ status: "error", userId, message: error.message });
        });
    },
    [apiBase, token, userId, onUnauthorized, onMustChangePassword],
  );

  useEffect(() => {
    setProfileServerError(undefined);
    setProfileFormError(undefined);
    setStatusServerError(undefined);
    setStatusFormError(undefined);
    setStatusOpen(false);
    void requestDetail(true);
    return () => {
      requestSeq.current += 1;
      activeControllerRef.current?.abort();
    };
  }, [requestDetail, retryCount]);

  function handOffSessionError(error: AdminApiError): boolean {
    if (error.isUnauthorized) {
      onUnauthorized(error.message);
      return true;
    }
    if (error.isMustChangePassword) {
      onMustChangePassword(error.message);
      return true;
    }
    return false;
  }

  function clearDialogErrors() {
    setServerError(undefined);
    setFormError(undefined);
  }

  function clearStatusDialogErrors() {
    setStatusServerError(undefined);
    setStatusFormError(undefined);
  }

  function handleGrantOpenChange(nextOpen: boolean) {
    setGrantOpen(nextOpen);
    if (!nextOpen) {
      clearDialogErrors();
    }
  }

  function handleRevokeOpenChange(nextOpen: boolean) {
    setRevokeOpen(nextOpen);
    if (!nextOpen) {
      clearDialogErrors();
    }
  }

  function handleStatusOpenChange(nextOpen: boolean) {
    setStatusOpen(nextOpen);
    if (!nextOpen) {
      clearStatusDialogErrors();
    }
  }

  function openGrantSheet() {
    clearDialogErrors();
    setGrantSeq((seq) => seq + 1);
    setGrantOpen(true);
  }

  function openRevokeDialog() {
    clearDialogErrors();
    setRevokeSeq((seq) => seq + 1);
    setRevokeOpen(true);
  }

  function openStatusDialog() {
    clearStatusDialogErrors();
    setStatusSeq((seq) => seq + 1);
    setStatusOpen(true);
  }

  function reportFormFailure(title: string, error: unknown) {
    const message = error instanceof AdminApiError ? error.message : "请稍后重试";
    setFormError(message);
    onToast("error", title, message);
  }

  async function handleSubmitGrant(payload: SetMembershipGrantPayload): Promise<boolean> {
    setSaving(true);
    clearDialogErrors();
    try {
      await setMembershipGrant(apiBase, token, userId, payload);
      if (!mountedRef.current) {
        return true;
      }
      setGrantOpen(false);
      onToast("success", UPDATED_TITLE, UPDATED_DESCRIPTION);
      await requestDetail(false);
      return true;
    } catch (error) {
      if (!mountedRef.current) {
        return false;
      }
      if (error instanceof AdminApiError && handOffSessionError(error)) {
        return false;
      }
      if (error instanceof AdminApiError && error.isUnprocessableEntity) {
        setServerError(error.message);
      } else {
        reportFormFailure("提交失败", error);
      }
      return false;
    } finally {
      if (mountedRef.current) {
        setSaving(false);
      }
    }
  }

  async function handleConfirmRevoke(reason: string): Promise<boolean> {
    setRevoking(true);
    clearDialogErrors();
    try {
      await revokeMembershipGrant(apiBase, token, userId, { reason });
      if (!mountedRef.current) {
        return true;
      }
      setRevokeOpen(false);
      onToast("success", UPDATED_TITLE, UPDATED_DESCRIPTION);
      await requestDetail(false);
      return true;
    } catch (error) {
      if (!mountedRef.current) {
        return false;
      }
      if (error instanceof AdminApiError && handOffSessionError(error)) {
        return false;
      }
      if (error instanceof AdminApiError && error.isUnprocessableEntity) {
        setServerError(error.message);
      } else if (error instanceof AdminApiError && error.isConflict) {
        setRevokeOpen(false);
        onToast("error", "当前没有有效赠送", "撤销未执行");
        await requestDetail(false);
      } else {
        reportFormFailure("撤销失败", error);
      }
      return false;
    } finally {
      if (mountedRef.current) {
        setRevoking(false);
      }
    }
  }

  async function handleSubmitProfile(payload: UpdateUserProfilePayload): Promise<boolean> {
    setProfileSaving(true);
    setProfileServerError(undefined);
    setProfileFormError(undefined);
    try {
      await updateUserProfile(apiBase, token, userId, payload);
      if (!mountedRef.current) {
        return true;
      }
      onToast("success", "运营归属已保存", "归属分类与内部备注已更新");
      await requestDetail(false);
      return true;
    } catch (error) {
      if (!mountedRef.current) {
        return false;
      }
      if (error instanceof AdminApiError && handOffSessionError(error)) {
        return false;
      }
      if (error instanceof AdminApiError && error.isUnprocessableEntity) {
        setProfileServerError(error.message);
      } else {
        const message = error instanceof AdminApiError ? error.message : "请稍后重试";
        setProfileFormError(message);
        onToast("error", "保存失败", message);
      }
      return false;
    } finally {
      if (mountedRef.current) {
        setProfileSaving(false);
      }
    }
  }

  async function handleConfirmStatus(payload: UpdateUserStatusPayload): Promise<boolean> {
    setStatusSaving(true);
    clearStatusDialogErrors();
    try {
      await updateUserStatus(apiBase, token, userId, payload);
      if (!mountedRef.current) {
        return true;
      }
      setStatusOpen(false);
      onToast(
        "success",
        payload.status === "frozen" ? "账号已冻结" : "账号已解冻",
        payload.status === "frozen"
          ? "该用户所有活跃会话已失效"
          : "该用户可恢复正常登录与使用",
      );
      await requestDetail(false);
      return true;
    } catch (error) {
      if (!mountedRef.current) {
        return false;
      }
      if (error instanceof AdminApiError && handOffSessionError(error)) {
        return false;
      }
      if (error instanceof AdminApiError && error.isUnprocessableEntity) {
        setStatusServerError(error.message);
      } else if (error instanceof AdminApiError && error.isConflict) {
        setStatusOpen(false);
        onToast("error", "账号状态已变更", "请查看最新账号状态");
        await requestDetail(false);
      } else {
        const message = error instanceof AdminApiError ? error.message : "请稍后重试";
        setStatusFormError(message);
        onToast("error", payload.status === "frozen" ? "冻结失败" : "解冻失败", message);
      }
      return false;
    } finally {
      if (mountedRef.current) {
        setStatusSaving(false);
      }
    }
  }

  if (detail.status === "loading" || detail.userId !== userId) {
    return <DetailSkeleton />;
  }

  if (detail.status === "not-found") {
    return (
      <Card className="user-not-found">
        <EmptyState
          icon={
            <span className="users-state-icon" aria-hidden="true">
              <UserX />
            </span>
          }
          title="用户不存在"
          description={`没有 ID 为 ${detail.userId} 的用户`}
          action={
            <Button variant="secondary" onClick={() => onNavigate(usersPath())}>
              返回列表
            </Button>
          }
        />
      </Card>
    );
  }

  if (detail.status === "error") {
    return (
      <Card className="user-load-error" role="alert">
        <EmptyState
          icon={
            <span className="users-state-icon" aria-hidden="true">
              <AlertCircle />
            </span>
          }
          title="用户详情加载失败"
          description={detail.message}
          action={
            <Button variant="secondary" onClick={() => setRetryCount((count) => count + 1)}>
              <RefreshCw />
              重试
            </Button>
          }
        />
      </Card>
    );
  }

  const anyBusy = saving || revoking || profileSaving || statusSaving;

  return (
    <>
      <UserDetail
        user={detail.data}
        onToast={onToast}
        onGrant={openGrantSheet}
        onRevoke={openRevokeDialog}
        onToggleStatus={openStatusDialog}
        onSubmitProfile={handleSubmitProfile}
        profileSaving={profileSaving}
        profileServerError={profileServerError}
        profileFormError={profileFormError}
        actionsDisabled={anyBusy}
        basicTitleRef={basicTitleRef}
        membershipTitleRef={membershipTitleRef}
      />
      <MembershipGrantSheet
        key={grantSeq}
        open={grantOpen}
        onOpenChange={handleGrantOpenChange}
        membership={detail.data.membership}
        saving={saving}
        onSubmit={handleSubmitGrant}
        serverError={serverError}
        formError={formError}
        returnFocusTo={membershipTitleRef}
      />
      <MembershipRevokeDialog
        key={revokeSeq}
        open={revokeOpen}
        onOpenChange={handleRevokeOpenChange}
        revoking={revoking}
        onConfirm={handleConfirmRevoke}
        serverError={serverError}
        formError={formError}
        returnFocusTo={membershipTitleRef}
      />
      <UserStatusDialog
        key={statusSeq}
        open={statusOpen}
        onOpenChange={handleStatusOpenChange}
        currentStatus={detail.data.status}
        nickname={detail.data.nickname}
        saving={statusSaving}
        onConfirm={handleConfirmStatus}
        serverError={statusServerError}
        formError={statusFormError}
        returnFocusTo={basicTitleRef}
      />
    </>
  );
}

function UserDetail({
  user,
  onToast,
  onGrant,
  onRevoke,
  onToggleStatus,
  onSubmitProfile,
  profileSaving,
  profileServerError,
  profileFormError,
  actionsDisabled,
  basicTitleRef,
  membershipTitleRef,
}: {
  user: AdminUserDetail;
  onToast: UserDetailPageProps["onToast"];
  onGrant: () => void;
  onRevoke: () => void;
  onToggleStatus: () => void;
  onSubmitProfile: (payload: UpdateUserProfilePayload) => Promise<boolean>;
  profileSaving: boolean;
  profileServerError?: string;
  profileFormError?: string;
  actionsDisabled: boolean;
  basicTitleRef: RefObject<HTMLHeadingElement | null>;
  membershipTitleRef: RefObject<HTMLHeadingElement | null>;
}) {
  const now = Date.now();
  const membership = user.membership;
  const headline = membership ? MEMBERSHIP_HEADLINES[membership.state] : null;
  const realName = user.real_name?.trim();
  const typeBadge = userTypeBadge(user.user_type, user.user_type_source);

  async function handleCopyId() {
    const id = String(user.id);
    if (await copyText(id)) {
      onToast("success", "已复制", `用户 ID：${id}`);
    } else {
      onToast("error", "复制失败", "浏览器不允许自动复制，请选中用户 ID 手动复制");
    }
  }

  const profileRows: FieldRow[] = [];
  if (realName) {
    profileRows.push({ label: "真实姓名", value: realName });
  }
  profileRows.push(
    {
      label: "用户 ID",
      mono: true,
      value: (
        <span className="user-field-id">
          <span>#{user.id}</span>
          <Button
            variant="ghost"
            size="icon-sm"
            className="user-id-copy"
            aria-label={`复制用户 ID ${user.id}`}
            onClick={() => void handleCopyId()}
          >
            <Copy />
          </Button>
        </span>
      ),
    },
    { label: "注册时间", value: formatBeijingTime(user.created_at), mono: true },
    { label: "资料更新时间", value: formatBeijingTime(user.updated_at), mono: true },
  );

  const channelRows: FieldRow[] = user.client_channel
    ? [
        {
          label: "首次渠道",
          value: <Badge variant="secondary">{channelLabel(user.client_channel.first)}</Badge>,
        },
        {
          label: "最近渠道",
          value: <Badge variant="secondary">{channelLabel(user.client_channel.last)}</Badge>,
        },
        {
          label: "最近上报时间",
          value: formatBeijingTime(user.client_channel.last_seen_at),
          mono: true,
        },
      ]
    : [{ label: "客户端渠道", value: "旧版本未上报" }];

  const holdingsRows: FieldRow[] = user.holdings.has_snapshot
    ? [
        { label: "已记笔数", value: `${user.holdings.record_count} 笔`, mono: true },
        { label: "账本数", value: `${user.holdings.ledger_count} 个`, mono: true },
        { label: "同步次数 (revision)", value: String(user.holdings.revision), mono: true },
        { label: "最近同步时间", value: formatBeijingTime(user.holdings.updated_at), mono: true },
      ]
    : [{ label: "云同步状态", value: "尚未云同步" }];

  const activityRows: FieldRow[] = [
    {
      label: "最近活跃时间",
      mono: Boolean(user.last_active_at),
      value: user.last_active_at
        ? `${formatBeijingTime(user.last_active_at)}（${formatRelativeTime(user.last_active_at, now)}）`
        : "暂无活跃记录",
    },
    { label: "当前有效会话数", value: String(user.sessions.active_count), mono: true },
  ];
  if (user.sessions.last_authenticated_at) {
    activityRows.push({
      label: "最近会话认证时间",
      value: formatBeijingTime(user.sessions.last_authenticated_at),
      mono: true,
    });
  }

  return (
    <div className="user-detail-page">
      <div className="user-detail-column">
        <Card>
          <div className="user-card-title">
            <h2 ref={basicTitleRef} tabIndex={-1}>
              基本信息
            </h2>
            <div className="user-card-actions">
              {user.status === "frozen" ? (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={actionsDisabled}
                  onClick={onToggleStatus}
                >
                  解冻账号
                </Button>
              ) : (
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={actionsDisabled}
                  onClick={onToggleStatus}
                >
                  冻结账号
                </Button>
              )}
            </div>
          </div>
          <div className="user-profile">
            <UserAvatar user={user} className="user-avatar-lg" />
            <div className="user-profile-text">
              <p className="user-nickname">{user.nickname.trim() || "—"}</p>
              <Badge variant={STATUS_BADGE_VARIANTS[user.status]}>{statusLabel(user.status)}</Badge>
              {typeBadge ? <Badge variant={typeBadge.variant}>{typeBadge.label}</Badge> : null}
            </div>
          </div>
          <FieldList className="user-field-list" rows={profileRows} />
        </Card>

        <UserProfileCard
          user={user}
          saving={profileSaving}
          disabled={actionsDisabled && !profileSaving}
          serverError={profileServerError}
          formError={profileFormError}
          onSubmit={onSubmitProfile}
        />

        <Card>
          <div className="user-card-title">
            <h2 ref={membershipTitleRef} tabIndex={-1}>
              会员权益
            </h2>
            <div className="user-card-actions">
              {hasActiveGrant(membership) ? (
                <>
                  <Button variant="secondary" disabled={actionsDisabled} onClick={onGrant}>
                    修改赠送
                  </Button>
                  <Button variant="destructive" disabled={actionsDisabled} onClick={onRevoke}>
                    撤销赠送
                  </Button>
                </>
              ) : (
                <Button variant="primary" disabled={actionsDisabled} onClick={onGrant}>
                  赠送会员
                </Button>
              )}
            </div>
          </div>
          <div className="user-membership-headline">
            <p className="user-membership-state">{headline ? headline.title : "无赠送记录"}</p>
            {headline ? <Badge variant={headline.variant}>{headline.label}</Badge> : null}
          </div>
          {membership ? (
            <FieldList className="user-membership-meta" rows={membershipRows(membership, now)} />
          ) : null}
          <p className="user-membership-footnote">Apple 内购会员未接入，付费订阅不在此显示</p>
        </Card>
      </div>

      <div className="user-detail-column">
        <Card>
          <div className="user-card-title">
            <h2>使用深度与渠道</h2>
            <Badge variant={user.holdings.has_snapshot ? "default" : "muted"}>
              {user.holdings.has_snapshot ? `已记 ${user.holdings.record_count} 笔` : "尚未云同步"}
            </Badge>
          </div>

          <div className="user-subsection">
            <h3 className="user-subsection-title">客户端渠道</h3>
            <FieldList className="user-field-list" rows={channelRows} />
          </div>

          <Separator />

          <div className="user-subsection">
            <h3 className="user-subsection-title">记账深度（仅元数据，不含克重与金额）</h3>
            <FieldList className="user-field-list" rows={holdingsRows} />
          </div>

          <Separator />

          <div className="user-subsection">
            <h3 className="user-subsection-title">活跃与登录会话</h3>
            <FieldList className="user-field-list" rows={activityRows} />
          </div>
        </Card>

        <Card>
          <div className="user-card-title">
            <h2>登录方式</h2>
          </div>
          {user.identities.length > 0 ? (
            <ul className="user-identity-list">
              {user.identities.map((identity) => (
                <li key={identity.provider} className="user-identity-row">
                  <span className="user-identity-main">
                    <Badge variant="secondary">{providerLabel(identity.provider)}</Badge>
                    <span className="user-identity-masked">{identity.masked}</span>
                  </span>
                  {identity.linked_email_masked ? (
                    <span className="user-identity-email">
                      关联邮箱 {identity.linked_email_masked}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="user-card-empty">暂无登录方式</p>
          )}
        </Card>

        <Card>
          <div className="user-card-title">
            <h2>最近反馈</h2>
            <Badge variant={user.feedback_count > 0 ? "secondary" : "muted"}>
              共 {user.feedback_count} 条
            </Badge>
          </div>
          {user.recent_feedbacks.length > 0 ? (
            <ul className="user-timeline-list">
              {user.recent_feedbacks.map((feedback) => {
                const statusMeta = feedbackStatusMeta(feedback.status);
                return (
                  <li key={feedback.id} className="user-timeline-item">
                    <div className="user-timeline-head">
                      <span className="user-timeline-badges">
                        <Badge variant="secondary">{feedbackCategoryLabel(feedback.category)}</Badge>
                        <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                      </span>
                      <span className="user-timeline-time">
                        {formatBeijingTime(feedback.created_at)}
                      </span>
                    </div>
                    <p className="user-timeline-body">{feedback.content_preview || "（无摘要）"}</p>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="user-card-empty">暂无用户反馈</p>
          )}
        </Card>

        <Card>
          <div className="user-card-title">
            <h2>后台操作记录</h2>
            <Badge variant="muted">最近 {user.operation_logs.length} 条</Badge>
          </div>
          {user.operation_logs.length > 0 ? (
            <ul className="user-timeline-list">
              {user.operation_logs.map((log) => (
                <li key={log.id} className="user-timeline-item">
                  <div className="user-timeline-head">
                    <span className="user-timeline-badges">
                      <Badge variant="secondary">{operationActionLabel(log.action)}</Badge>
                      <span className="user-timeline-actor">{log.admin_username || "系统"}</span>
                    </span>
                    <span className="user-timeline-time">{formatBeijingTime(log.created_at)}</span>
                  </div>
                  {log.note.trim() ? (
                    <p className="user-timeline-body">{log.note}</p>
                  ) : (
                    <p className="user-timeline-empty-note">无备注</p>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="user-card-empty">暂无后台操作记录</p>
          )}
        </Card>
      </div>
    </div>
  );
}

function FieldList({ className, rows }: { className: string; rows: FieldRow[] }) {
  return (
    <dl className={className}>
      {rows.map((row) => (
        <Fragment key={row.label}>
          <dt>{row.label}</dt>
          <dd className={row.mono ? "user-field-mono" : undefined}>{row.value}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

function SkeletonTitle() {
  return <Skeleton className="user-skeleton-line user-skeleton-line-title" />;
}

function SkeletonFields({ count }: { count: number }) {
  return (
    <dl className="user-field-list">
      {Array.from({ length: count }, (_, index) => (
        <Fragment key={index}>
          <dt>
            <Skeleton className="user-skeleton-line user-skeleton-line-label" />
          </dt>
          <dd>
            <Skeleton className="user-skeleton-line user-skeleton-line-value" />
          </dd>
        </Fragment>
      ))}
    </dl>
  );
}

function DetailSkeleton() {
  return (
    <div className="user-detail-page" role="status" aria-label="正在加载用户详情">
      <div className="user-detail-column" aria-hidden="true">
        <Card>
          <SkeletonTitle />
          <div className="user-profile">
            <Skeleton className="user-avatar-lg" />
            <div className="user-profile-text">
              <Skeleton className="user-skeleton-line user-skeleton-line-name" />
              <Skeleton className="user-skeleton-line user-skeleton-line-badge" />
            </div>
          </div>
          <SkeletonFields count={4} />
        </Card>
        <Card>
          <SkeletonTitle />
          <SkeletonFields count={3} />
        </Card>
        <Card>
          <SkeletonTitle />
          <div className="user-membership-headline">
            <Skeleton className="user-skeleton-line user-skeleton-line-name" />
            <Skeleton className="user-skeleton-line user-skeleton-line-badge" />
          </div>
          <SkeletonFields count={3} />
        </Card>
      </div>
      <div className="user-detail-column" aria-hidden="true">
        <Card>
          <SkeletonTitle />
          <SkeletonFields count={5} />
        </Card>
        <Card>
          <SkeletonTitle />
          <ul className="user-identity-list">
            {[0, 1].map((index) => (
              <li key={index} className="user-identity-row">
                <Skeleton className="user-skeleton-line user-skeleton-line-identity" />
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <SkeletonTitle />
          <SkeletonFields count={2} />
        </Card>
      </div>
    </div>
  );
}
