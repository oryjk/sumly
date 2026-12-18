import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { ArrowLeft, KeyRound, Loader2, LogOut, Menu } from "lucide-react";

import { Button } from "@/components/ui/button";
import { activeNavKey } from "@/lib/sidebarNav";
import type { AdminRoute } from "@/lib/routes";

import { AppSidebar } from "./AppSidebar";

interface AdminShellProps {
  title: string;
  accountLabel: string;
  route: AdminRoute;
  onNavigate: (path: string) => void;
  onChangePassword: () => void;
  onLogout: () => void;
  // 正在退出登录：为真时「退出登录」按钮禁用并显示转圈图标。
  busy?: boolean;
  // 有值时在菜单按钮之后显示返回按钮，例如从用户详情回到列表。
  onBack?: () => void;
  // 「修改密码」按钮的 ref：改密对话框关闭后把焦点还给这个按钮。
  changePasswordButtonRef?: Ref<HTMLButtonElement>;
  children: ReactNode;
}

export function AdminShell({
  title,
  accountLabel,
  route,
  onNavigate,
  onChangePassword,
  onLogout,
  busy = false,
  onBack,
  changePasswordButtonRef,
  children,
}: AdminShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const firstMenuButtonRef = useRef<HTMLButtonElement>(null);
  const focusMovedIntoSidebarRef = useRef(false);

  // 页面标识。用户列表有两个地址（/sumly/admin/ 与 /sumly/admin/users），对用户是同一页：
  // 直接拿 route 做依赖的话，从根地址进入后第一次筛选或翻页也会被当成换了页面。
  const pageKey = route.name === "user" ? `user:${route.id}` : route.name;

  // 换页面（点菜单、浏览器前进后退）后收起手机抽屉，并回到页面顶部：
  // 单页应用切换页面时不会自己重置滚动位置，否则从列表中部进入详情时详情不在顶部。
  useEffect(() => {
    setSidebarOpen(false);
    window.scrollTo(0, 0);
  }, [pageKey]);

  // 抽屉打开时在 body 上做标记并监听 Escape，关闭或卸载时移除标记。
  // 滚动锁本身写在 shell.css 里，只在手机断点内认这个标记，所以跨到桌面宽度后自动失效。
  useEffect(() => {
    if (!sidebarOpen) {
      return;
    }
    document.body.setAttribute("data-admin-sidebar-open", "true");

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setSidebarOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.removeAttribute("data-admin-sidebar-open");
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [sidebarOpen]);

  // 抽屉打开时把焦点移进抽屉，关闭时还给菜单按钮。
  // 菜单按钮只在手机布局下渲染（桌面是 display: none，没有布局盒子），所以桌面不做焦点管理；
  // 首次挂载时抽屉本来就没打开，不需要还焦点。
  useEffect(() => {
    const menuButton = menuButtonRef.current;
    const menuButtonRendered = Boolean(menuButton && menuButton.getClientRects().length > 0);

    if (sidebarOpen) {
      if (!menuButtonRendered) {
        return;
      }
      focusMovedIntoSidebarRef.current = true;
      firstMenuButtonRef.current?.focus({ preventScroll: true });
      return;
    }

    if (focusMovedIntoSidebarRef.current && menuButtonRendered) {
      menuButton?.focus({ preventScroll: true });
    }
    focusMovedIntoSidebarRef.current = false;
  }, [sidebarOpen]);

  // 点当前已选中的菜单项时路径不变、route 不会更新，所以点击本身也要收起抽屉。
  function handleNavigate(path: string) {
    setSidebarOpen(false);
    onNavigate(path);
  }

  return (
    <div className="admin-shell" data-sidebar-open={sidebarOpen}>
      <AppSidebar
        activeKey={activeNavKey(route)}
        onNavigate={handleNavigate}
        firstItemRef={firstMenuButtonRef}
      />
      <div
        className="sidebar-mobile-backdrop"
        aria-hidden="true"
        onClick={() => setSidebarOpen(false)}
      />
      <div className="admin-main">
        <header className="admin-topbar">
          <Button
            ref={menuButtonRef}
            variant="ghost"
            size="icon-sm"
            className="admin-menu-button"
            aria-label="打开菜单"
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen(true)}
          >
            <Menu />
          </Button>
          {onBack ? (
            <Button
              variant="ghost"
              size="icon-sm"
              className="admin-back-button"
              aria-label="返回用户列表"
              onClick={onBack}
            >
              <ArrowLeft />
            </Button>
          ) : null}
          <h1 className="admin-page-title">{title}</h1>
          <span className="admin-topbar-account" title={`当前登录账号：${accountLabel}`}>
            {accountLabel}
          </span>
          <div className="admin-topbar-actions">
            <Button
              ref={changePasswordButtonRef}
              variant="ghost"
              size="icon"
              aria-label="修改密码"
              onClick={onChangePassword}
            >
              <KeyRound />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="退出登录"
              onClick={onLogout}
              disabled={busy}
            >
              {busy ? <Loader2 className="icon-spin" /> : <LogOut />}
            </Button>
          </div>
        </header>
        <main className="admin-content">{children}</main>
      </div>
    </div>
  );
}
