import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AlertCircle, Loader2, RefreshCw } from "lucide-react";

import { logoutAdmin, verifyAdminSession } from "@/api/auth";
import { ChangePasswordDialog } from "@/components/auth/ChangePasswordDialog";
import { ForceChangePasswordView } from "@/components/auth/ForceChangePasswordView";
import { LoginPage } from "@/components/auth/LoginPage";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ToastStack, type ToastItem, type ToastType } from "@/components/ui/toast";
import { UserDetailPage } from "@/features/users/UserDetailPage";
import { UserListPage } from "@/features/users/UserListPage";
import { AdminApiError } from "@/lib/apiClient";
import {
  clearAdminSession,
  loadAdminSession,
  saveAdminSession,
  type AdminSession,
} from "@/lib/authSession";
import { usersPath } from "@/lib/routes";
import { pageTitle } from "@/lib/sidebarNav";
import { useAdminRoute } from "@/lib/useAdminRoute";

import { AdminShell } from "@/layout/AdminShell";

type SessionCheckState = "idle" | "verifying" | "ready" | "error";

const TOAST_LIMIT = 4;
const TOAST_DURATION_MS = 4200;

// 从用户列表进入详情时写在历史记录上的标记，返回按钮据此判断前一条是不是列表页。
const FROM_USERS_LIST = "users-list";

interface SessionCheckCardProps {
  state: "verifying" | "error";
  message: string | null;
  onRetry: () => void;
  onBackToLogin: () => void;
}

function SessionCheckCard({ state, message, onRetry, onBackToLogin }: SessionCheckCardProps) {
  const verifying = state === "verifying";

  return (
    <div className="auth-page session-check-page">
      <div className="auth-panel">
        <Card className="session-check-card">
          <span className="session-check-mark" data-state={state} aria-hidden="true">
            {verifying ? <Loader2 className="icon-spin" /> : <AlertCircle />}
          </span>
          <h1 className="session-check-title">
            {verifying ? "正在验证管理员会话" : "会话恢复失败"}
          </h1>
          <p className="session-check-message">
            {verifying
              ? "正在同步账号权限与密码安全状态，请稍候..."
              : message || "无法连接服务端验证会话状态，请检查网络后重试"}
          </p>
          {verifying ? null : (
            <div className="session-check-actions">
              <Button variant="primary" onClick={onRetry}>
                <RefreshCw />
                重新验证
              </Button>
              <Button variant="secondary" onClick={onBackToLogin}>
                返回登录页
              </Button>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export default function App() {
  // 只在首次渲染时读一次本地会话，决定是先校验还是直接进登录页。
  const [initialSession] = useState(() => loadAdminSession());
  const { route, navigate } = useAdminRoute();

  const [session, setSession] = useState<AdminSession | null>(null);
  const [pendingVerifySession, setPendingVerifySession] = useState<AdminSession | null>(
    initialSession,
  );
  const [sessionCheckState, setSessionCheckState] = useState<SessionCheckState>(
    initialSession ? "verifying" : "idle",
  );
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifyAttempt, setVerifyAttempt] = useState(0);

  const [showChangePasswordDialog, setShowChangePasswordDialog] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  // 改密对话框关闭后把焦点还给顶栏的「修改密码」按钮。
  const changePasswordButtonRef = useRef<HTMLButtonElement>(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeqRef = useRef(1);

  const pushToast = useCallback((type: ToastType, title: string, description?: string) => {
    const id = toastSeqRef.current++;
    setToasts((previous) => [...previous.slice(-(TOAST_LIMIT - 1)), { id, type, title, description }]);
    window.setTimeout(() => {
      setToasts((previous) => previous.filter((item) => item.id !== id));
    }, TOAST_DURATION_MS);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((previous) => previous.filter((item) => item.id !== id));
  }, []);

  const resetLocalSessionState = useCallback(() => {
    clearAdminSession();
    setSession(null);
    setPendingVerifySession(null);
    setSessionCheckState("idle");
    setVerifyError(null);
    setShowChangePasswordDialog(false);
  }, []);

  const handleUnauthorized = useCallback(
    (message?: string) => {
      resetLocalSessionState();
      pushToast("error", "会话已过期，请重新登录", message || "登录凭证已失效或已在其他终端注销");
    },
    [pushToast, resetLocalSessionState],
  );

  const handleMustChangePasswordRequired = useCallback(
    (message?: string) => {
      setShowChangePasswordDialog(false);
      setSession((previous) =>
        previous ? { ...previous, mustChangePassword: true } : previous,
      );
      pushToast(
        "error",
        "请先完成首次修改密码",
        message || "当前账号仍在使用初始密码，设置永久密码后方可进行管理操作",
      );
    },
    [pushToast],
  );

  // 会话状态一旦有值就写入 sessionStorage；清除统一走 resetLocalSessionState。
  useEffect(() => {
    if (session) {
      saveAdminSession(session);
    }
  }, [session]);

  // 刷新页面后用 GET /admin/auth/verify 校验并恢复本地会话。
  useEffect(() => {
    if (!pendingVerifySession || sessionCheckState !== "verifying") {
      return;
    }

    let cancelled = false;
    setVerifyError(null);

    void verifyAdminSession(pendingVerifySession.apiBase, pendingVerifySession.token)
      .then((result) => {
        if (cancelled) {
          return;
        }
        const restored: AdminSession = {
          ...pendingVerifySession,
          username: result.username || pendingVerifySession.username || "admin",
          mustChangePassword: result.must_change_password,
          operator: pendingVerifySession.operator || result.username || "admin",
        };
        setSession(restored);
        setPendingVerifySession(null);
        setSessionCheckState("ready");
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        if (error instanceof AdminApiError && error.isUnauthorized) {
          resetLocalSessionState();
          pushToast("info", "登录会话已失效", error.message || "请使用管理员账号重新登录");
          return;
        }
        const message = error instanceof Error ? error.message : "无法验证当前登录会话";
        setVerifyError(message);
        setSessionCheckState("error");
      });

    return () => {
      cancelled = true;
    };
  }, [pendingVerifySession, sessionCheckState, verifyAttempt, pushToast, resetLocalSessionState]);

  function handleAuthenticated(nextSession: AdminSession) {
    setSession(nextSession);
    setPendingVerifySession(null);
    setSessionCheckState("ready");
    if (nextSession.mustChangePassword) {
      pushToast("info", "首次登录安全提示", "请先设置永久密码后再进入管理后台");
    } else {
      pushToast(
        "success",
        `欢迎回来，${nextSession.username}`,
        `已连接 ${nextSession.apiBase}`,
      );
    }
  }

  // 改密请求返回时会话可能已被清空（401、其他终端注销），所以按「有则更新」处理，不把旧会话写回去。
  function handleForcePasswordChanged(username: string) {
    setSession((previous) => {
      if (!previous) {
        return previous;
      }
      const normalizedUsername = username.trim() || previous.username;
      return {
        ...previous,
        username: normalizedUsername,
        mustChangePassword: false,
        operator: previous.operator.trim() || normalizedUsername,
      };
    });
    pushToast("success", "永久密码设置成功", "密码已更新，正在进入管理后台");
  }

  function handleModalPasswordChanged(username: string) {
    setShowChangePasswordDialog(false);
    setSession((previous) => {
      if (!previous) {
        return previous;
      }
      return {
        ...previous,
        username: username.trim() || previous.username,
        mustChangePassword: false,
      };
    });
    pushToast("success", "管理员密码已更新", "新密码已更新，其他终端会话已自动失效");
  }

  // 先吊销服务端会话，再清本地凭据；远端失败或会话已过期时照常清理。
  async function handleLogout() {
    if (loggingOut) {
      return;
    }
    setLoggingOut(true);
    const active = session ?? pendingVerifySession;
    try {
      if (active) {
        await logoutAdmin(active.apiBase, active.token);
      }
    } catch {
      // 远端退出失败不阻断本地清理。
    } finally {
      resetLocalSessionState();
      setLoggingOut(false);
      pushToast("info", "已安全退出登录", "当前会话与标签页凭据已清除");
    }
  }

  function handleRetryVerify() {
    setSessionCheckState("verifying");
    setVerifyAttempt((previous) => previous + 1);
  }

  // 壳子里的导航都经过这里。从列表页进入详情时给这条历史记录带上标记：
  // 它的前一条就是用户刚才看的列表（含筛选与页码），返回按钮直接后退一步即可，
  // 筛选条件不丢，回到列表后按浏览器后退也不会再进到这个详情。
  // 标记存在历史记录上，详情页刷新后仍然有效。
  function handleNavigate(path: string) {
    // 应用内跳转回到页面顶部：单页应用切换页面或筛选结果时不会自己重置滚动位置。
    // 必须在压栈之后再滚：浏览器在离开一条历史记录时记下当时的滚动位置，
    // 先滚再压栈会把要离开的那一页记成 0，返回时就回不到原来的位置。
    // 目标与当前地址相同时 navigate 不会压栈，这时也不动滚动位置。
    // 浏览器的前进后退不经过这里，由浏览器自己恢复那条历史记录的滚动位置。
    const { pathname, search, hash } = window.location;
    const changesPage = path !== pathname + search + hash;
    if (route.name === "users") {
      navigate(path, { from: FROM_USERS_LIST });
    } else {
      navigate(path);
    }
    if (changesPage) {
      window.scrollTo(0, 0);
    }
  }

  function handleBackToUsers() {
    const state = window.history.state as { from?: unknown } | null;
    if (state?.from === FROM_USERS_LIST) {
      window.history.back();
      return;
    }
    // 直接打开或分享进来的详情：前一条不是列表，回到不带筛选的列表。
    navigate(usersPath());
  }

  // 详情页里唯一的导航是「用户不存在」卡片上的返回列表，目标与顶栏返回按钮一致。
  function handleDetailNavigate(path: string) {
    if (path === usersPath()) {
      handleBackToUsers();
      return;
    }
    navigate(path);
  }

  let content: ReactNode;

  // 1. 刷新后的会话校验：正在验证或恢复失败
  if (sessionCheckState === "verifying" || sessionCheckState === "error") {
    content = (
      <SessionCheckCard
        state={sessionCheckState}
        message={verifyError}
        onRetry={handleRetryVerify}
        onBackToLogin={resetLocalSessionState}
      />
    );
  } else if (!session) {
    // 2. 未登录
    content = <LoginPage onAuthenticated={handleAuthenticated} />;
  } else if (session.mustChangePassword) {
    // 3. 首次登录强制改密
    content = (
      <ForceChangePasswordView
        session={session}
        loggingOut={loggingOut}
        onPasswordChanged={handleForcePasswordChanged}
        onLogout={handleLogout}
      />
    );
  } else {
    // 4. 已登录：壳子 + 当前路由的页面
    content = (
      <>
        <AdminShell
          title={pageTitle(route)}
          accountLabel={session.username}
          route={route}
          onNavigate={handleNavigate}
          // 返回按钮只在用户详情页出现。
          onBack={route.name === "user" ? handleBackToUsers : undefined}
          busy={loggingOut}
          changePasswordButtonRef={changePasswordButtonRef}
          onChangePassword={() => setShowChangePasswordDialog(true)}
          onLogout={() => void handleLogout()}
        >
          {route.name === "users" ? (
            <UserListPage
              apiBase={session.apiBase}
              token={session.token}
              // 查询串在渲染时现读：useAdminRoute 的快照包含查询串，筛选或页码一变 App 就会重渲染。
              routeSearch={window.location.search}
              onNavigate={handleNavigate}
              onUnauthorized={handleUnauthorized}
              onMustChangePassword={handleMustChangePasswordRequired}
              onToast={pushToast}
            />
          ) : (
            // 按用户 ID 重新挂载：从一个详情直接切到另一个详情时，请求状态与写操作都从干净的状态开始。
            <UserDetailPage
              key={route.id}
              apiBase={session.apiBase}
              token={session.token}
              userId={route.id}
              onNavigate={handleDetailNavigate}
              onUnauthorized={handleUnauthorized}
              onMustChangePassword={handleMustChangePasswordRequired}
              onToast={pushToast}
            />
          )}
        </AdminShell>
        <ChangePasswordDialog
          open={showChangePasswordDialog}
          session={session}
          onClose={() => setShowChangePasswordDialog(false)}
          onSuccess={handleModalPasswordChanged}
          returnFocusTo={changePasswordButtonRef}
        />
      </>
    );
  }

  return (
    <>
      {content}
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
