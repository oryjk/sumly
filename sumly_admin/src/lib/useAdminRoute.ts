import { useMemo, useSyncExternalStore } from "react";

import { parseAdminRoute, type AdminRoute } from "./routes.ts";

const SERVER_SNAPSHOT = "";
const SERVER_ROUTE: AdminRoute = { name: "users" };

function subscribe(onChange: () => void): () => void {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}

function currentLocation(): string {
  const { pathname, search, hash } = window.location;
  return pathname + search + hash;
}

// 快照包含查询串：只改筛选条件或页码时路径不变，但页面必须重新渲染。
function getSnapshot(): string {
  return currentLocation();
}

// 服务端没有 window：先用空路径占位，hydration 后再读真实路径。
function getServerSnapshot(): string {
  return SERVER_SNAPSHOT;
}

/**
 * 项目没有路由库：pushState 本身不会通知任何人，所以压栈后手动派发 popstate，
 * 让 useAdminRoute 的订阅者重新读取路径。目标与当前地址完全相同时不压栈，
 * 否则重复点当前菜单项会让后退多按几次却看不到变化。
 * state 跟着这条历史记录保存（刷新后仍在），页面用它判断「是从哪一页进来的」。
 */
export function navigate(path: string, state: unknown = null): void {
  if (path === currentLocation()) return;
  window.history.pushState(state, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export function useAdminRoute(): { route: AdminRoute; navigate: typeof navigate } {
  const location = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  // 路径不变时保持同一个 route 对象，依赖 route 关闭抽屉之类的 effect 才不会每次渲染都触发；
  // 查询串变化不改变 route。
  const pathname = location.split(/[?#]/, 1)[0];
  const route = useMemo(() => (pathname ? parseAdminRoute(pathname) : SERVER_ROUTE), [pathname]);
  return { route, navigate };
}
