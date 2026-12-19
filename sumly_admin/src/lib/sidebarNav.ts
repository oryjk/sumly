import { Database, Users, type LucideIcon } from "lucide-react";

import { dataPath, usersPath, type AdminRoute } from "./routes.ts";

export type NavKey = "users" | "data";

export type NavItem = { key: NavKey; label: string; icon: LucideIcon; path: string };

export const navItems: readonly NavItem[] = [
  { key: "users", label: "用户管理", icon: Users, path: usersPath() },
  { key: "data", label: "数据管理", icon: Database, path: dataPath() },
];

export function activeNavKey(route: AdminRoute): NavKey | null {
  if (route.name === "users" || route.name === "user") {
    return "users";
  }
  if (route.name === "data") {
    return "data";
  }
  return null;
}

export function pageTitle(route: AdminRoute): string {
  if (route.name === "user") {
    return "用户详情";
  }
  if (route.name === "data") {
    return "数据管理";
  }
  return "用户管理";
}
