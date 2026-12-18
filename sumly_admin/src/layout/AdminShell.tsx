import { useEffect, useState, type ReactNode } from "react";
import { KeyRound, LogOut, Menu } from "lucide-react";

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
  children: ReactNode;
}

export function AdminShell({
  title,
  accountLabel,
  route,
  onNavigate,
  onChangePassword,
  onLogout,
  children,
}: AdminShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // 路由变化（点菜单、浏览器前进后退）后收起手机抽屉。
  useEffect(() => {
    setSidebarOpen(false);
  }, [route]);

  // 抽屉打开时锁住页面滚动并监听 Escape；关闭或卸载时恢复。
  useEffect(() => {
    if (!sidebarOpen) {
      return;
    }
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setSidebarOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [sidebarOpen]);

  // 点当前已选中的菜单项时路径不变、route 不会更新，所以点击本身也要收起抽屉。
  function handleNavigate(path: string) {
    setSidebarOpen(false);
    onNavigate(path);
  }

  return (
    <div className="admin-shell" data-sidebar-open={sidebarOpen}>
      <AppSidebar activeKey={activeNavKey(route)} onNavigate={handleNavigate} />
      <div
        className="sidebar-mobile-backdrop"
        aria-hidden="true"
        onClick={() => setSidebarOpen(false)}
      />
      <div className="admin-main">
        <header className="admin-topbar">
          <Button
            variant="ghost"
            size="icon-sm"
            className="admin-menu-button"
            aria-label="打开菜单"
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen(true)}
          >
            <Menu />
          </Button>
          <h1 className="admin-page-title">{title}</h1>
          <span className="admin-topbar-account" title={`当前登录账号：${accountLabel}`}>
            {accountLabel}
          </span>
          <div className="admin-topbar-actions">
            <Button variant="ghost" size="icon" aria-label="修改密码" onClick={onChangePassword}>
              <KeyRound />
            </Button>
            <Button variant="ghost" size="icon" aria-label="退出登录" onClick={onLogout}>
              <LogOut />
            </Button>
          </div>
        </header>
        <main className="admin-content">{children}</main>
      </div>
    </div>
  );
}
