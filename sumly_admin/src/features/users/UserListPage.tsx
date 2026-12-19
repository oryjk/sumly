import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Info,
  RefreshCw,
  RotateCcw,
  Search,
  SearchX,
  Users,
} from "lucide-react";

import {
  fetchAdminUsers,
  type AdminUserListResponse,
  type AdminUserSummary,
  type ChannelFilter,
  type HoldingsFilter,
  type Provider,
  type UserListSort,
  type UserTypeFilter,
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
import { AdminApiError } from "@/lib/apiClient";
import { formatBeijingTime, formatDate, formatRelativeTime } from "@/lib/format";
import { userPath, usersPath } from "@/lib/routes";
import { UserAvatar } from "./UserAvatar";
import {
  DEFAULT_FILTERS,
  buildSummaryCards,
  channelFilterLabel,
  channelLabel,
  emptyListKind,
  fallbackPage,
  filtersToQuery,
  hasActiveFilters,
  holdingsFilterLabel,
  holdingsSummaryText,
  isRealUserScope,
  membershipBadge,
  parseListSearchParams,
  providerLabel,
  sortLabel,
  statusLabel,
  submittedQuery,
  toListSearchParams,
  totalPages,
  userTypeBadge,
  type MemberFilter,
  type ProviderFilter,
  type StatusFilter,
  type UserListFilters,
} from "./userListModel";

export interface UserListPageProps {
  apiBase: string;
  token: string;
  /** 查询串（useAdminRoute().search）：筛选与页码放在地址栏里，刷新和返回都能恢复。 */
  routeSearch: string;
  /** 页面跳转入口。replace 为 true 时替换当前这条历史记录而不是压栈，本页只在越界回末页时用。 */
  onNavigate: (path: string, options?: { replace?: boolean }) => void;
  onUnauthorized: (message?: string) => void;
  onMustChangePassword: (message?: string) => void;
}

type UserListState =
  | { status: "loading" }
  | { status: "success"; data: AdminUserListResponse }
  | { status: "error"; message: string };

/** 首次加载还没有上一次的行数，先画这么多行骨架。 */
const SKELETON_ROWS = 6;

/** React 的 CSSProperties 不含自定义属性，这里只声明本页会写入的那一个。 */
type ListStyle = CSSProperties & { "--users-list-min-height"?: string };

const USER_TYPE_CHIPS: ReadonlyArray<{ value: UserTypeFilter; label: string }> = [
  { value: "real", label: "仅真实" },
  { value: "all", label: "全部" },
  { value: "internal", label: "内部" },
  { value: "test", label: "测试" },
];

const MEMBER_CHIPS: ReadonlyArray<{ value: MemberFilter; label: string }> = [
  { value: "all", label: "全部会员" },
  { value: "granted", label: "赠送会员" },
  { value: "none", label: "无会员记录" },
];

const HOLDINGS_OPTIONS: ReadonlyArray<{ value: HoldingsFilter; label: string }> = [
  { value: "all", label: holdingsFilterLabel("all") },
  { value: "yes", label: holdingsFilterLabel("yes") },
  { value: "no", label: holdingsFilterLabel("no") },
];

const CHANNEL_OPTIONS: ReadonlyArray<{ value: ChannelFilter; label: string }> = [
  { value: "all", label: channelFilterLabel("all") },
  { value: "appstore", label: channelFilterLabel("appstore") },
  { value: "testflight", label: channelFilterLabel("testflight") },
  { value: "debug", label: channelFilterLabel("debug") },
  { value: "unknown", label: channelFilterLabel("unknown") },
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

const SORT_OPTIONS: ReadonlyArray<{ value: UserListSort; label: string }> = [
  { value: "created_desc", label: sortLabel("created_desc") },
  { value: "active_desc", label: sortLabel("active_desc") },
  { value: "holdings_desc", label: sortLabel("holdings_desc") },
];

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

  // 汇总是全站快照数字、不随分页变化，所以与列表分开存：翻页和筛选时保留上一次的值，不闪成占位符。
  const [summary, setSummary] = useState<AdminUserListResponse["summary"] | null>(null);
  // 上一次成功响应里的用户总数：加载中和出错时保留，分页条不会随加载态消失、让按钮跳位置。
  const [total, setTotal] = useState<number | null>(null);
  // 上一次加载成功时的行数与列表容器高度：使用组件内 ref 与 state 保存，避免跨实例模块级状态泄漏。
  const [lastRowCount, setLastRowCount] = useState(SKELETON_ROWS);
  const settledListHeightRef = useRef(0);
  const [settledListHeight, setSettledListHeight] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const [list, setList] = useState<UserListState>({ status: "loading" });
  const [retryCount, setRetryCount] = useState(0);
  const requestSeq = useRef(0);

  // onNavigate 经 ref 读取：它是 App 传下来的函数，只决定「往哪跳」，不是重新请求的理由。
  const onNavigateRef = useRef(onNavigate);
  useEffect(() => {
    onNavigateRef.current = onNavigate;
  }, [onNavigate]);

  useEffect(() => {
    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    const controller = new AbortController();
    setList({ status: "loading" });

    fetchAdminUsers(apiBase, token, filtersToQuery(filters, page), { signal: controller.signal })
      .then((data) => {
        if (seq !== requestSeq.current) {
          return;
        }
        setSummary(data.summary);
        setTotal(data.total);
        setLastRowCount(data.items.length);
        setList({ status: "success", data });
        const lastPage = fallbackPage(data.items.length, data.total, page);
        if (lastPage !== null) {
          navigateToList(filters, lastPage, { replace: true });
        }
      })
      .catch((error: unknown) => {
        if (seq !== requestSeq.current) {
          return;
        }
        if (error instanceof AdminApiError && error.isAborted) {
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

    return () => {
      // 依赖变化或卸载时取消在途请求，避免快速切筛选时浪费连接或触发过期状态更新。
      requestSeq.current += 1;
      controller.abort();
    };
  }, [apiBase, token, filters, page, retryCount, onUnauthorized, onMustChangePassword]);

  // 列表显示出来后记下容器高度，窗口尺寸变化、行内折行变化时跟着更新；
  // 下一次加载期间把它当作容器的最小高度，列表不会先塌成骨架再撑开。
  useLayoutEffect(() => {
    const element = listRef.current;
    if (list.status !== "success" || element === null) {
      return;
    }
    const record = () => {
      const height = element.getBoundingClientRect().height;
      settledListHeightRef.current = height;
      setSettledListHeight(height);
    };
    record();
    const observer = new ResizeObserver(record);
    observer.observe(element);
    return () => observer.disconnect();
  }, [list.status]);

  function navigateToList(next: UserListFilters, nextPage: number, options?: { replace?: boolean }) {
    onNavigateRef.current(`${usersPath()}${toListSearchParams(next, nextPage)}`, options);
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = submittedQuery(queryDraft);
    if (q === null) {
      return;
    }
    setQueryDraft(q);
    navigateToList({ ...filters, q }, 1);
  }

  function handleHoldingsChange(value: string) {
    const holdings = HOLDINGS_OPTIONS.find((option) => option.value === value)?.value ?? "all";
    navigateToList({ ...filters, holdings }, 1);
  }

  function handleChannelChange(value: string) {
    const channel = CHANNEL_OPTIONS.find((option) => option.value === value)?.value ?? "all";
    navigateToList({ ...filters, channel }, 1);
  }

  function handleStatusChange(value: string) {
    const status = STATUS_OPTIONS.find((option) => option.value === value)?.value ?? "all";
    navigateToList({ ...filters, status }, 1);
  }

  function handleProviderChange(value: string) {
    const provider = PROVIDER_OPTIONS.find((option) => option.value === value)?.value ?? "all";
    navigateToList({ ...filters, provider }, 1);
  }

  function handleSortChange(value: string) {
    const sort = SORT_OPTIONS.find((option) => option.value === value)?.value ?? "created_desc";
    navigateToList({ ...filters, sort }, 1);
  }

  function handleResetFilters() {
    setQueryDraft("");
    navigateToList(DEFAULT_FILTERS, 1);
  }

  const summaryView = buildSummaryCards(summary, filters.userType);
  const filtersDirty = hasActiveFilters(filters);
  const pages = total === null ? 1 : totalPages(total);
  const now = Date.now();
  const minHeight = settledListHeight || settledListHeightRef.current;
  const listStyle: ListStyle | undefined =
    list.status === "loading" && minHeight > 0
      ? { "--users-list-min-height": `${minHeight}px` }
      : undefined;

  let listBody: ReactNode;
  if (list.status === "loading") {
    listBody = <ListSkeleton rows={lastRowCount > 0 ? lastRowCount : SKELETON_ROWS} />;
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
    const onlyHiddenByRealScope =
      isRealUserScope(filters.userType) &&
      !filtersDirty &&
      list.data.total === 0 &&
      list.data.summary.internal_test_users > 0;
    const noMatch =
      emptyListKind(list.data.total, filters, list.data.summary.total_users) === "noMatch";
    listBody = (
      <div className="users-empty">
        <EmptyState
          icon={
            <span className="users-state-icon" aria-hidden="true">
              {noMatch ? <SearchX /> : <Users />}
            </span>
          }
          title={
            onlyHiddenByRealScope
              ? "当前暂无真实用户"
              : noMatch
                ? "没有符合条件的用户"
                : "还没有用户"
          }
          description={
            onlyHiddenByRealScope
              ? `系统内有 ${list.data.summary.internal_test_users} 个内部或测试账号，可切换到全部账号查看`
              : noMatch
                ? "换个关键词或筛选条件试试"
                : undefined
          }
          action={
            onlyHiddenByRealScope ? (
              <Button
                variant="secondary"
                onClick={() => navigateToList({ ...filters, userType: "all" }, 1)}
              >
                查看全部账号
              </Button>
            ) : filtersDirty ? (
              <Button variant="secondary" onClick={handleResetFilters}>
                <RotateCcw />
                重置筛选
              </Button>
            ) : undefined
          }
        />
      </div>
    );
  } else {
    listBody = list.data.items.map((user) => (
      <UserRow
        key={user.id}
        user={user}
        now={now}
        onOpen={() => onNavigateRef.current(userPath(user.id))}
      />
    ));
  }

  return (
    <div className="users-page">
      <dl className="users-summary" aria-label={summaryView.scopeLabel}>
        {summaryView.cards.map((card) => (
          <Card key={card.id} className="users-summary-item">
            <dt className="users-summary-label">{card.label}</dt>
            <dd className="users-summary-value">{card.value}</dd>
            <dd className="users-summary-subtext">{card.subtext}</dd>
          </Card>
        ))}
      </dl>

      <p className="users-note">
        <Info aria-hidden="true" />
        <span>{summaryView.scopeHint}</span>
      </p>

      <div className="users-toolbar">
        <div className="users-toolbar-primary">
          <div className="users-scope-group" role="group" aria-label="用户归属">
            {USER_TYPE_CHIPS.map((chip) => {
              const pressed =
                chip.value === "real"
                  ? isRealUserScope(filters.userType)
                  : filters.userType === chip.value;
              return (
                <Button
                  key={chip.value}
                  type="button"
                  variant="secondary"
                  size="sm"
                  aria-pressed={pressed}
                  onClick={() => navigateToList({ ...filters, userType: chip.value }, 1)}
                >
                  {chip.label}
                </Button>
              );
            })}
          </div>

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
              placeholder="搜索用户 ID、昵称、手机号、邮箱或备注"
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
        </div>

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
            <Select value={filters.holdings} onValueChange={handleHoldingsChange}>
              <SelectTrigger className="users-filter-select" aria-label="记账状态">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                {HOLDINGS_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={filters.channel} onValueChange={handleChannelChange}>
              <SelectTrigger className="users-filter-select" aria-label="客户端渠道">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                {CHANNEL_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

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

            <Select value={filters.sort} onValueChange={handleSortChange}>
              <SelectTrigger className="users-filter-select" aria-label="排序方式">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                {SORT_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {filtersDirty ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="users-filter-reset"
                onClick={handleResetFilters}
              >
                <RotateCcw />
                重置
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      <div className="users-list" ref={listRef} style={listStyle}>
        {/* 表头与行共用同一组列，类名也共用，两边的列才始终对齐。 */}
        <div className="users-list-header" aria-hidden="true">
          <span className="users-cell-user">用户</span>
          <span className="users-cell-activity">记账与活跃</span>
          <span className="users-cell-membership">会员</span>
          <span className="users-cell-providers">登录方式</span>
          <span className="users-cell-status">状态</span>
          <span className="users-cell-created">注册时间</span>
        </div>
        {listBody}
      </div>

      {/* 加载中和出错时保留分页条但禁用：翻页时按钮留在原位，不会随加载态消失再出现。 */}
      {total !== null && total > 0 ? (
        <div className="users-pagination">
          <Button
            variant="secondary"
            disabled={list.status !== "success" || page <= 1}
            onClick={() => navigateToList(filters, page - 1)}
          >
            <ChevronLeft />
            上一页
          </Button>
          <span className="users-page-info">
            第 {page} / {pages} 页 · 共 {total} 条
          </span>
          <Button
            variant="secondary"
            disabled={list.status !== "success" || page >= pages}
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

function UserRow({ user, now, onOpen }: { user: AdminUserSummary; now: number; onOpen: () => void }) {
  const badge = membershipBadge(user.membership, now);
  const typeBadge = userTypeBadge(user.user_type, user.user_type_source);
  const adminNote = user.admin_note.trim();

  return (
    <button type="button" className="users-row" onClick={onOpen}>
      <span className="users-cell-user">
        <UserAvatar user={user} />
        <span className="users-user-text">
          <span className="users-name-row">
            <span className="users-name">{user.nickname.trim() || "—"}</span>
            {typeBadge ? (
              <Badge variant={typeBadge.variant} className="users-inline-badge">
                {typeBadge.label}
              </Badge>
            ) : null}
          </span>
          <span className="users-user-meta">
            <span className="users-contact">{user.contact_masked || "—"}</span>
            <span className="users-cell-id users-cell-id-wide">#{user.id}</span>
          </span>
          {adminNote ? (
            <span className="users-admin-note" title={adminNote}>
              {adminNote}
            </span>
          ) : null}
        </span>
      </span>

      <span className="users-cell-activity">
        <span className="users-activity-main">
          <span
            className={
              user.holdings.record_count > 0 ? "users-holdings-active" : "users-holdings-empty"
            }
          >
            {holdingsSummaryText(user.holdings.record_count)}
          </span>
          {user.client_channel ? (
            <Badge variant="secondary" className="users-inline-badge">
              {channelLabel(user.client_channel)}
            </Badge>
          ) : null}
          {user.feedback_count > 0 ? (
            <Badge variant="muted" className="users-inline-badge">
              反馈 {user.feedback_count}
            </Badge>
          ) : null}
        </span>
        <span
          className="users-activity-sub"
          title={user.last_active_at ? formatBeijingTime(user.last_active_at) : undefined}
        >
          {user.last_active_at
            ? `活跃 · ${formatRelativeTime(user.last_active_at, now)}`
            : "暂无活跃记录"}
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

      {user.status === "frozen" ? (
        <span className="users-cell-status">
          <Badge variant="destructive">{statusLabel("frozen")}</Badge>
        </span>
      ) : null}

      <span className="users-cell-created">
        <span className="users-cell-id users-cell-id-compact">#{user.id}</span>
        {formatDate(user.created_at)}
      </span>
    </button>
  );
}

/** 加载中的骨架：行数与上一次加载的行数相同，列表高度不会先缩成几行。 */
function ListSkeleton({ rows }: { rows: number }) {
  return (
    <div className="users-skeleton" role="status" aria-label="正在加载用户列表">
      {Array.from({ length: rows }, (_, index) => (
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
