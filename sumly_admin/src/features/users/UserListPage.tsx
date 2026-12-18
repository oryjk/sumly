import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Info,
  RefreshCw,
  Search,
  SearchX,
  Users,
} from "lucide-react";

import {
  fetchAdminUsers,
  type AdminUserListResponse,
  type AdminUserSummary,
  type Provider,
} from "@/api/adminUsers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import type { ToastType } from "@/components/ui/toast";
import { AdminApiError } from "@/lib/apiClient";
import { formatDate } from "@/lib/format";
import { userPath, usersPath } from "@/lib/routes";
import {
  QUERY_MAX_LENGTH,
  filtersToQuery,
  membershipBadge,
  parseListSearchParams,
  providerLabel,
  statusLabel,
  toListSearchParams,
  totalPages,
  type MemberFilter,
  type ProviderFilter,
  type StatusFilter,
  type UserListFilters,
} from "./userListModel";

export interface UserListPageProps {
  apiBase: string;
  token: string;
  /** window.location.search：筛选与页码放在地址栏里，刷新和返回都能恢复。 */
  routeSearch: string;
  onNavigate: (path: string) => void;
  onUnauthorized: (message?: string) => void;
  onMustChangePassword: (message?: string) => void;
  /**
   * 页面通用的提示入口。本页的错误都在页面内展示，401 与 40301 的提示由 App 的处理函数发出，
   * 所以这里不调用它。
   */
  onToast: (type: ToastType, title: string, description?: string) => void;
}

type UserListState =
  | { status: "loading" }
  | { status: "success"; data: AdminUserListResponse }
  | { status: "error"; message: string };

const SKELETON_ROWS = 6;

const MEMBER_CHIPS: ReadonlyArray<{ value: MemberFilter; label: string }> = [
  { value: "all", label: "全部" },
  { value: "granted", label: "赠送会员" },
  { value: "none", label: "无会员记录" },
];

const STATUS_OPTIONS: ReadonlyArray<{ value: StatusFilter; label: string }> = [
  { value: "all", label: "全部账号状态" },
  { value: "active", label: statusLabel("active") },
  { value: "frozen", label: statusLabel("frozen") },
];

const PROVIDER_ORDER: readonly Provider[] = ["apple", "phone", "email", "wechat", "google"];

const PROVIDER_OPTIONS: ReadonlyArray<{ value: ProviderFilter; label: string }> = [
  { value: "all", label: "全部登录方式" },
  ...PROVIDER_ORDER.map((provider) => ({ value: provider, label: providerLabel(provider) })),
];

function hasActiveFilters(filters: UserListFilters): boolean {
  return (
    filters.member !== "all" ||
    filters.status !== "all" ||
    filters.provider !== "all" ||
    filters.q.trim() !== ""
  );
}

export function UserListPage({
  apiBase,
  token,
  routeSearch,
  onNavigate,
  onUnauthorized,
  onMustChangePassword,
}: UserListPageProps) {
  // 筛选与页码只认地址栏：点筛选、提交搜索、翻页、前进后退都先改地址栏，再由这里读出来。
  const { filters, page } = useMemo(() => parseListSearchParams(routeSearch), [routeSearch]);

  // 搜索框里是草稿，回车或点按钮才提交；地址栏里的 q 变化时再同步回输入框。
  const [queryDraft, setQueryDraft] = useState(filters.q);
  useEffect(() => {
    setQueryDraft(filters.q);
  }, [filters.q]);

  // 汇总是全站数字、不随筛选变化，所以与列表分开存：翻页和筛选时保留上一次的值，不闪成占位符。
  const [summary, setSummary] = useState<AdminUserListResponse["summary"] | null>(null);
  const [list, setList] = useState<UserListState>({ status: "loading" });
  const [retryCount, setRetryCount] = useState(0);
  const requestSeq = useRef(0);

  useEffect(() => {
    // 每次请求一个序号：先发出的请求后返回时序号已经过期，直接丢弃。
    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    setList({ status: "loading" });

    fetchAdminUsers(apiBase, token, filtersToQuery(filters, page))
      .then((data) => {
        if (seq !== requestSeq.current) {
          return;
        }
        setSummary(data.summary);
        setList({ status: "success", data });
      })
      .catch((error: unknown) => {
        if (seq !== requestSeq.current) {
          return;
        }
        if (!(error instanceof AdminApiError)) {
          setList({ status: "error", message: "用户列表加载失败，请稍后重试" });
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
        setList({ status: "error", message: error.message });
      });
  }, [apiBase, token, filters, page, retryCount, onUnauthorized, onMustChangePassword]);

  // 筛选与页码都写进地址栏；目标与当前地址相同时由 App 的 navigate 负责不压栈。
  function navigateToList(next: UserListFilters, nextPage: number) {
    onNavigate(`${usersPath()}${toListSearchParams(next, nextPage)}`);
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = queryDraft.slice(0, QUERY_MAX_LENGTH);
    setQueryDraft(q);
    navigateToList({ ...filters, q }, 1);
  }

  function handleStatusChange(value: string) {
    const status = STATUS_OPTIONS.find((option) => option.value === value)?.value ?? "all";
    navigateToList({ ...filters, status }, 1);
  }

  function handleProviderChange(value: string) {
    const provider = PROVIDER_OPTIONS.find((option) => option.value === value)?.value ?? "all";
    navigateToList({ ...filters, provider }, 1);
  }

  const filtered = hasActiveFilters(filters);
  const pages = list.status === "success" ? totalPages(list.data.total) : 1;
  const now = Date.now();

  let listBody: ReactNode;
  if (list.status === "loading") {
    listBody = <ListSkeleton />;
  } else if (list.status === "error") {
    listBody = (
      <div className="users-error" role="alert">
        <EmptyState
          icon={
            <span className="users-state-icon" aria-hidden="true">
              <AlertCircle />
            </span>
          }
          title="用户列表加载失败"
          description={list.message}
          action={
            <Button variant="secondary" onClick={() => setRetryCount((count) => count + 1)}>
              <RefreshCw />
              重试
            </Button>
          }
        />
      </div>
    );
  } else if (list.data.items.length === 0) {
    // 有筛选或搜索词，或者用户存在只是不在本页，都说「没有符合条件的用户」。
    const noMatch = filtered || list.data.total > 0;
    listBody = (
      <div className="users-empty">
        <EmptyState
          icon={
            <span className="users-state-icon" aria-hidden="true">
              {noMatch ? <SearchX /> : <Users />}
            </span>
          }
          title={noMatch ? "没有符合条件的用户" : "还没有用户"}
          description={noMatch ? "换个关键词或筛选条件试试" : undefined}
        />
      </div>
    );
  } else {
    listBody = list.data.items.map((user) => (
      <UserRow
        key={user.id}
        user={user}
        now={now}
        onOpen={() => onNavigate(userPath(user.id))}
      />
    ));
  }

  return (
    <div className="users-page">
      <dl className="users-summary">
        <Card className="users-summary-item">
          <dt className="users-summary-label">用户总数</dt>
          <dd className="users-summary-value">{summary ? summary.total_users : "—"}</dd>
        </Card>
        <Card className="users-summary-item">
          <dt className="users-summary-label">赠送会员</dt>
          <dd className="users-summary-value">{summary ? summary.granted_members : "—"}</dd>
        </Card>
        <Card className="users-summary-item">
          <dt className="users-summary-label">其中限时赠送</dt>
          <dd className="users-summary-value">{summary ? summary.granted_timed : "—"}</dd>
        </Card>
      </dl>

      <p className="users-note">
        <Info aria-hidden="true" />
        <span>内购会员暂未接入，付费订阅的用户在这里显示为无会员记录</span>
      </p>

      <div className="users-toolbar">
        <form
          className="users-search"
          role="search"
          aria-label="搜索用户"
          onSubmit={handleSearchSubmit}
        >
          <Input
            className="users-search-input"
            type="text"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            placeholder="搜索用户 ID、昵称、手机号或邮箱"
            aria-label="搜索用户"
            value={queryDraft}
            onChange={(event) => setQueryDraft(event.target.value)}
          />
          <Button
            type="submit"
            variant="ghost"
            size="icon-sm"
            className="users-search-submit"
            aria-label="搜索"
          >
            <Search />
          </Button>
        </form>

        <div className="users-filter-row">
          <div className="users-chip-group" role="group" aria-label="会员状态">
            {MEMBER_CHIPS.map((chip) => (
              <Button
                key={chip.value}
                type="button"
                variant="ghost"
                size="sm"
                aria-pressed={filters.member === chip.value}
                onClick={() => navigateToList({ ...filters, member: chip.value }, 1)}
              >
                {chip.label}
              </Button>
            ))}
          </div>

          <div className="users-filter-selects">
            <Select value={filters.status} onValueChange={handleStatusChange}>
              <SelectTrigger className="users-filter-select" aria-label="账号状态">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                {STATUS_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={filters.provider} onValueChange={handleProviderChange}>
              <SelectTrigger className="users-filter-select" aria-label="登录方式">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                {PROVIDER_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <div className="users-list">
        {/* 表头与行共用同一组列，类名也共用，两边的列才始终对齐。 */}
        <div className="users-list-header" aria-hidden="true">
          <span className="users-cell-user">用户</span>
          <span className="users-cell-membership">会员</span>
          <span className="users-cell-providers">登录方式</span>
          <span className="users-cell-status">状态</span>
          <span className="users-cell-created">注册时间</span>
        </div>
        {listBody}
      </div>

      {list.status === "success" && list.data.total > 0 ? (
        <div className="users-pagination">
          <Button
            variant="secondary"
            size="sm"
            disabled={page <= 1}
            onClick={() => navigateToList(filters, page - 1)}
          >
            <ChevronLeft />
            上一页
          </Button>
          <span className="users-page-info">
            第 {page} / {pages} 页
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={page >= pages}
            onClick={() => navigateToList(filters, page + 1)}
          >
            下一页
            <ChevronRight />
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function UserAvatar({ user }: { user: AdminUserSummary }) {
  // 头像地址加载失败（外链不可达或已下线）时退回昵称首字符，不留破图。
  const [failed, setFailed] = useState(false);
  const initial = Array.from(user.nickname.trim())[0] ?? "";

  if (user.avatar_url && !failed) {
    return (
      <img
        className="users-avatar"
        src={user.avatar_url}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    <span className="users-avatar users-avatar-fallback" aria-hidden="true">
      {initial}
    </span>
  );
}

function UserRow({ user, now, onOpen }: { user: AdminUserSummary; now: number; onOpen: () => void }) {
  const badge = membershipBadge(user.membership, now);

  return (
    <button type="button" className="users-row" onClick={onOpen}>
      <span className="users-cell-user">
        {/* 头像地址变化时重新挂载，「加载失败」的回退状态才会清掉。 */}
        <UserAvatar key={user.avatar_url ?? "none"} user={user} />
        <span className="users-user-text">
          <span className="users-name">{user.nickname.trim() || "—"}</span>
          <span className="users-user-meta">
            <span className="users-contact">{user.contact_masked || "—"}</span>
            <span className="users-cell-id users-cell-id-wide">#{user.id}</span>
          </span>
        </span>
      </span>

      <span className="users-cell-membership">
        <Badge variant={badge.variant}>{badge.label}</Badge>
      </span>

      <span className="users-cell-providers">
        {user.providers.map((provider) => (
          <Badge key={provider} variant="secondary">
            {providerLabel(provider)}
          </Badge>
        ))}
      </span>

      <span className="users-cell-status">
        {user.status === "frozen" ? (
          <Badge variant="destructive">{statusLabel("frozen")}</Badge>
        ) : null}
      </span>

      <span className="users-cell-created">
        <span className="users-cell-id users-cell-id-compact">#{user.id}</span>
        {formatDate(user.created_at)}
      </span>
    </button>
  );
}

function ListSkeleton() {
  return (
    <div role="status" aria-label="正在加载用户列表">
      {Array.from({ length: SKELETON_ROWS }, (_, index) => (
        <div key={index} className="users-skeleton-row" aria-hidden="true">
          <Skeleton className="users-skeleton-avatar" />
          <div className="users-skeleton-lines">
            <Skeleton className="users-skeleton-line users-skeleton-line-wide" />
            <Skeleton className="users-skeleton-line" />
          </div>
          <Skeleton className="users-skeleton-badge" />
        </div>
      ))}
    </div>
  );
}
