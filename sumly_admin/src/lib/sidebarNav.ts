import { Users, type LucideIcon } from "lucide-react";

import { usersPath, type AdminRoute } from "./routes.ts";

export type NavItem = { key: "users"; label: string; icon: LucideIcon; path: string };

export const navItems: readonly NavItem[] = [
  { key: "users", label: "用户管理", icon: Users, path: usersPath() },
];

export function activeNavKey(route: AdminRoute): "users" | null {
  return route.name === "users" || route.name === "user" ? "users" : null;
}

export function pageTitle(route: AdminRoute): string {
  return route.name === "user" ? "用户详情" : "用户管理";
}
