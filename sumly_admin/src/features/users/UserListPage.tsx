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
import { AdminApiError } from "@/lib/apiClient";
import { formatDate } from "@/lib/format";
import { userPath, usersPath } from "@/lib/routes";
import { UserAvatar } from "./UserAvatar";
import {
  emptyListKind,
  fallbackPage,
  filtersToQuery,
  membershipBadge,
  parseListSearchParams,
  providerLabel,
  statusLabel,
  submittedQuery,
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

/**
 * 上一次显示完成时列表容器的高度。放在模块级而不是组件状态里：
 * 从详情返回时列表页会重新挂载，首帧就按这个高度占位，浏览器恢复滚动位置才不会被骨架屏的高度截断。
 */
let lastSettledListHeight = 0;

/** React 的 CSSProperties 不含自定义属性，这里只声明本页会写入的那一个。 */
type ListStyle = CSSProperties & { "--users-list-min-height"?: string };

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
  // 上一次成功响应里的用户总数：加载中和出错时保留，分页条不会随加载态消失、让按钮跳位置。
  const [total, setTotal] = useState<number | null>(null);
  // 上一次加载成功时的行数与列表容器高度：再次加载时骨架画同样的行数、容器保持同样的高度，
  // 分页条留在原位，不会随列表塌成骨架再弹回去。
  const [lastRowCount, setLastRowCount] = useState(SKELETON_ROWS);
  const [settledListHeight, setSettledListHeight] = useState(lastSettledListHeight);
  const listRef = useRef<HTMLDivElement>(null);
  const [list, setList] = useState<UserListState>({ status: "loading" });
  const [retryCount, setRetryCount] = useState(0);
  const requestSeq = useRef(0);

  // onNavigate 经 ref 读取：它是 App 传下来的函数，只决定「往哪跳」，不是重新请求的理由。
  // App 一侧已经用 useCallback 让它保持稳定，这里是第二道保险：本页一律读 ref，它就不进下面加载 effect 的
  // 依赖，App 的重渲染不会触发重新请求。
  // 这个 effect 声明在加载 effect 之前：同一次提交里先更新 ref，加载 effect 再读到的是新值。
  const onNavigateRef = useRef(onNavigate);
  useEffect(() => {
    onNavigateRef.current = onNavigate;
  }, [onNavigate]);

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
        setTotal(data.total);
        setLastRowCount(data.items.length);
        setList({ status: "success", data });
        // 页码越界（例如从书签进来，地址里留着已经不存在的页码）时回到末页；末页有数据，不会再来一次。
        // 这里替换当前这条历史记录：越界的那条地址是用户刚打开的，压栈的话按浏览器后退又会被弹回末页。
        const lastPage = fallbackPage(data.items.length, data.total, page);
        if (lastPage !== null) {
          navigateToList(filters, lastPage, { replace: true });
        }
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

    return () => {
      // 依赖变化或卸载后，这次请求的响应一律丢弃：晚到的 401 不能再把已经退出登录的用户拉回登录页。
      requestSeq.current += 1;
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
      lastSettledListHeight = height;
      setSettledListHeight(height);
    };
    record();
    const observer = new ResizeObserver(record);
    observer.observe(element);
    return () => observer.disconnect();
  }, [list.status]);

  // 筛选与页码都写进地址栏；目标与当前地址相同时由 App 的 navigate 负责不压栈。
  // 用户操作（筛选、搜索、翻页）都是压栈，历史里留下每一步，后退能逐个撤销；只有越界回末页是替换。
  function navigateToList(next: UserListFilters, nextPage: number, options?: { replace?: boolean }) {
    onNavigateRef.current(`${usersPath()}${toListSearchParams(next, nextPage)}`, options);
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = submittedQuery(queryDraft);
    // 只有空白的输入：什么都不做。地址不动（哪怕当前不在第 1 页），输入框内容也保留。
    if (q === null) {
      return;
    }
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

  const pages = total === null ? 1 : totalPages(total);
  const now = Date.now();
  // 只在加载期间给容器最小高度；显示成功后不再写入，量到的是内容的自然高度。
  const listStyle: ListStyle | undefined =
    list.status === "loading" && settledListHeight > 0
      ? { "--users-list-min-height": `${settledListHeight}px` }
      : undefined;

  let listBody: ReactNode;
  if (list.status === "loading") {
    // 上一次是空列表时没有行数可参照，回到默认行数。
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
    const noMatch = emptyListKind(list.data.total, filters) === "noMatch";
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
        onOpen={() => onNavigateRef.current(userPath(user.id))}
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

      <div className="users-list" ref={listRef} style={listStyle}>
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
            第 {page} / {pages} 页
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

  return (
    <button type="button" className="users-row" onClick={onOpen}>
      <span className="users-cell-user">
        <UserAvatar user={user} />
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
