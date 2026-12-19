import { Database, Users, type LucideIcon } from "lucide-react";

import { macroPath, usersPath, type AdminRoute } from "./routes.ts";

export type NavKey = "users" | "macro";

export type NavItem = { key: NavKey; label: string; icon: LucideIcon; path: string };

export const navItems: readonly NavItem[] = [
  { key: "users", label: "用户管理", icon: Users, path: usersPath() },
  { key: "macro", label: "数据与宏观", icon: Database, path: macroPath() },
];

export function activeNavKey(route: AdminRoute): NavKey | null {
  if (route.name === "users" || route.name === "user") {
    return "users";
  }
  if (route.name === "macro") {
    return "macro";
  }
  return null;
}

export function pageTitle(route: AdminRoute): string {
  if (route.name === "user") {
    return "用户详情";
  }
  if (route.name === "macro") {
    return "数据与宏观";
  }
  return "用户管理";
}
