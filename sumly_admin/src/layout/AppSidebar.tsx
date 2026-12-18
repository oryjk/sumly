import { ShieldCheck } from "lucide-react";

import { navItems } from "@/lib/sidebarNav";

interface AppSidebarProps {
  activeKey: string | null;
  onNavigate: (path: string) => void;
}

export function AppSidebar({ activeKey, onNavigate }: AppSidebarProps) {
  return (
    <nav className="sidebar" role="navigation" aria-label="后台菜单">
      <div className="sidebar-brand">
        <span className="sidebar-brand-mark" aria-hidden="true">
          <ShieldCheck />
        </span>
        <span className="sidebar-brand-title">记金管理后台</span>
      </div>
      <div className="sidebar-nav">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = item.key === activeKey;
          return (
            <button
              key={item.key}
              type="button"
              className="sidebar-menu-button"
              aria-current={active ? "page" : undefined}
              onClick={() => onNavigate(item.path)}
            >
              <Icon />
              <span className="sidebar-menu-label">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
