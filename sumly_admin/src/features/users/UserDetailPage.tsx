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
  type AdminMembership,
  type AdminUserDetail,
  type MembershipState,
  type SetMembershipGrantPayload,
} from "@/api/adminUsers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import type { ToastType } from "@/components/ui/toast";
import { AdminApiError } from "@/lib/apiClient";
import { formatBeijingTime, remainingDays } from "@/lib/format";
import { usersPath } from "@/lib/routes";
import { MembershipGrantSheet } from "./MembershipGrantSheet";
import { MembershipRevokeDialog } from "./MembershipRevokeDialog";
import { hasActiveGrant } from "./grantForm";
import { providerLabel, statusLabel } from "./userListModel";

export interface UserDetailPageProps {
  apiBase: string;
  token: string;
  userId: number;
  onNavigate: (path: string) => void;
  onUnauthorized: (message?: string) => void;
  onMustChangePassword: (message?: string) => void;
  /** 复制用户 ID 与赠送、撤销操作的结果提示；加载方面的错误都在页面内展示。 */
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
  // 与列表页的徽标一致：到期当天不写成「剩 0 天」。
  if (days === 0) {
    return "今天到期";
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

// 赠送、修改、撤销成功后的提示共用同一句。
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

  // 页面是否仍然挂载。赠送与撤销的请求由弹层触发，页面卸载后（例如提交中退出登录）仍可能返回，
  // 之后不再调用交给 App 的回调、不再设置状态。开发模式的 StrictMode 会挂载→清理→再挂载，
  // 所以在 effect 里置位、清理时复位。
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // 赠送、修改、撤销的状态放在这一层：详情刷新时页面内容可以整个换掉，弹层不受影响。
  const [grantOpen, setGrantOpen] = useState(false);
  const [revokeOpen, setRevokeOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [revoking, setRevoking] = useState(false);
  // 写接口返回 422 时的文案，交给弹层显示在字段下方。
  const [serverError, setServerError] = useState<string | undefined>(undefined);
  // 没有字段可挂的失败（网络错误、服务端异常）的说明，交给弹层显示在操作按钮上方。
  const [formError, setFormError] = useState<string | undefined>(undefined);
  // 两个弹层关闭后把焦点还到会员权益卡片的标题。不能用操作按钮：成功后它会被替换或禁用，
  // 聚焦一个即将消失的元素等于没有归还。
  const membershipTitleRef = useRef<HTMLHeadingElement | null>(null);

  // 请求详情并写入 state。每次请求一个序号：userId 变化或再次请求后，先发出的请求才返回时序号已经过期，直接丢弃。
  // showLoading 为 false 时不清空当前内容，用于写操作之后的刷新。
  // 它不会 reject：失败时按加载失败、未找到或会话问题各自处理。
  const requestDetail = useCallback(
    (showLoading: boolean): Promise<void> => {
      const seq = requestSeq.current + 1;
      requestSeq.current = seq;
      if (showLoading) {
        setDetail({ status: "loading" });
      }

      return fetchAdminUser(apiBase, token, userId)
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
          // 只有服务端明确回了「不存在」的信封（code 与 HTTP 状态同为 404）才算用户不存在。
          // 接口前缀配错、被静态托管或代理接住时返回的 404 没有信封（code 为空），按可重试的加载失败处理。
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
    void requestDetail(true);
    return () => {
      // 依赖变化或卸载后，这次请求的响应一律丢弃：晚到的 401 不能再把已经退出登录的用户拉回登录页。
      requestSeq.current += 1;
    };
  }, [requestDetail, retryCount]);

  // 401 与 40301 不在页面内提示：交给 App 清会话或切到强制改密页。返回 true 表示已经交出去。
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

  // 两类错误文案都不跨次保留：重新打开与关闭弹层时清空，再次提交时也清空。
  function clearDialogErrors() {
    setServerError(undefined);
    setFormError(undefined);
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

  function openGrantSheet() {
    clearDialogErrors();
    setGrantOpen(true);
  }

  function openRevokeDialog() {
    clearDialogErrors();
    setRevokeOpen(true);
  }

  // 赠送与修改共用。成功时先关弹层、在同一次更新里弹提示，再去刷新详情：提示条出现时弹层已经不在了，
  // 手机上不会先出现在顶部、等弹层关闭再跳回底部。
  // 提交中标志保持到详情刷新完成，在 finally 里复位（刷新失败也不例外）：这期间卡片上的按钮禁用，
  // 不会拿旧的赠送记录再次打开弹层（弹层在提交中也不允许关闭）。
  // 每个 await 之后都先看页面是否仍然挂载：卸载后（例如提交中退出登录）返回的请求不再提示、
  // 不再交给 App、不再设置状态。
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
        // 没有字段可挂的失败：弹层保持打开，在弹层内说明原因，提示条只是补充。
        reportFormFailure("提交失败", error);
      }
      return false;
    } finally {
      if (mountedRef.current) {
        setSaving(false);
      }
    }
  }

  // 网络错误、服务端异常这类失败：文案同时显示在弹层内与提示条里。
  function reportFormFailure(title: string, error: unknown) {
    const message = error instanceof AdminApiError ? error.message : "请稍后重试";
    setFormError(message);
    onToast("error", title, message);
  }

  // 撤销同样在每个 await 之后先看页面是否仍然挂载，卸载后返回的请求不再提示、不再改状态。
  async function handleConfirmRevoke(reason: string): Promise<boolean> {
    setRevoking(true);
    clearDialogErrors();
    try {
      await revokeMembershipGrant(apiBase, token, userId, { reason });
      if (!mountedRef.current) {
        return true;
      }
      // 成功时与赠送一样：先关对话框、在同一次更新里弹提示，再刷新详情。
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
        // 赠送状态已经变了（例如刚刚到期，或在别处被撤销）：提示后关掉对话框并刷新详情。
        onToast("error", "当前没有有效赠送", "撤销未执行");
        await requestDetail(false);
        if (mountedRef.current) {
          setRevokeOpen(false);
        }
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

  // 状态里的 userId 与当前的不同时（userId 刚变化、上面的 effect 还没执行），成功、未找到、加载失败
  // 都已经过期：不显示上一个用户的任何内容，先按加载中处理。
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

  return (
    <>
      <UserDetail
        user={detail.data}
        onToast={onToast}
        onGrant={openGrantSheet}
        onRevoke={openRevokeDialog}
        actionsDisabled={saving || revoking}
        membershipTitleRef={membershipTitleRef}
      />
      <MembershipGrantSheet
        open={grantOpen}
        onOpenChange={handleGrantOpenChange}
        membership={detail.data.membership}
        saving={saving}
        onSubmit={handleSubmitGrant}
        onToast={onToast}
        serverError={serverError}
        formError={formError}
        returnFocusTo={membershipTitleRef}
      />
      <MembershipRevokeDialog
        open={revokeOpen}
        onOpenChange={handleRevokeOpenChange}
        revoking={revoking}
        onConfirm={handleConfirmRevoke}
        onToast={onToast}
        serverError={serverError}
        formError={formError}
        returnFocusTo={membershipTitleRef}
      />
    </>
  );
}

function UserDetail({
  user,
  onToast,
  onGrant,
  onRevoke,
  actionsDisabled,
  membershipTitleRef,
}: {
  user: AdminUserDetail;
  onToast: UserDetailPageProps["onToast"];
  onGrant: () => void;
  onRevoke: () => void;
  // 有请求在进行（含其后的详情刷新）时禁用，避免拿旧的赠送记录再次打开弹层。
  actionsDisabled: boolean;
  // 会员权益卡片的标题：弹层关闭后焦点还到这里。
  membershipTitleRef: RefObject<HTMLHeadingElement | null>;
}) {
  // 剩余天数按渲染时的当前时间算，与列表页一致。
  const now = Date.now();
  const membership = user.membership;
  const headline = membership ? MEMBERSHIP_HEADLINES[membership.state] : null;
  const realName = user.real_name?.trim();

  async function handleCopyId() {
    // 复制的是纯数字：粘贴到搜索框或接口里都能直接用，界面上的 # 只是显示用的前缀。
    const id = String(user.id);
    if (await copyText(id)) {
      onToast("success", "已复制", `用户 ID：${id}`);
    } else {
      onToast("error", "复制失败", "请长按用户 ID 手动复制");
    }
  }

  // 真实姓名只在填过时显示；没有值的时间同样不出对应的行。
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

  const sessionRows: FieldRow[] = [
    { label: "当前有效会话数", value: String(user.sessions.active_count), mono: true },
  ];
  if (user.sessions.last_authenticated_at) {
    sessionRows.push({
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
            <h2>基本信息</h2>
          </div>
          <div className="user-profile">
            {/* 头像地址变化时重新挂载，「加载失败」的回退状态才会清掉。 */}
            <UserAvatar key={user.avatar_url ?? "none"} user={user} />
            <div className="user-profile-text">
              <p className="user-nickname">{user.nickname.trim() || "—"}</p>
              <Badge variant={STATUS_BADGE_VARIANTS[user.status]}>{statusLabel(user.status)}</Badge>
            </div>
          </div>
          <FieldList className="user-field-list" rows={profileRows} />
        </Card>

        <Card>
          <div className="user-card-title">
            {/* tabIndex={-1}：可以用脚本把焦点移到标题上，但不进 Tab 键的顺序。 */}
            <h2 ref={membershipTitleRef} tabIndex={-1}>会员权益</h2>
            {/* 有有效赠送时可以修改或撤销；没有记录、已到期、已撤销时只有「赠送会员」，提交后视为新的赠送。 */}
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
          {membership ? <FieldList className="user-membership-meta" rows={membershipRows(membership, now)} /> : null}
          <p className="user-membership-footnote">Apple 内购会员未接入，付费订阅不在此显示</p>
        </Card>
      </div>

      <div className="user-detail-column">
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
                    <span className="user-identity-email">关联邮箱 {identity.linked_email_masked}</span>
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
            <h2>登录会话</h2>
          </div>
          <FieldList className="user-field-list" rows={sessionRows} />
        </Card>
      </div>
    </div>
  );
}

function UserAvatar({ user }: { user: AdminUserDetail }) {
  // 头像地址加载失败（外链不可达或已下线）时退回昵称首字符，不留破图。
  const [failed, setFailed] = useState(false);
  const initial = Array.from(user.nickname.trim())[0] ?? "";

  if (user.avatar_url && !failed) {
    return (
      <img
        className="users-avatar user-avatar-lg"
        src={user.avatar_url}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    <span className="users-avatar users-avatar-fallback user-avatar-lg" aria-hidden="true">
      {initial}
    </span>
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
