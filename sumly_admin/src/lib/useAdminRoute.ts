import { useMemo, useSyncExternalStore } from "react";

import { parseAdminRoute, type AdminRoute } from "./routes.ts";

const SERVER_SNAPSHOT = "";
const SERVER_ROUTE: AdminRoute = { name: "users" };

export interface NavigateOptions {
  // 为真时不压栈，而是替换当前这条历史记录，例如把地址栏里越界的页码换成末页。
  replace?: boolean;
}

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
 * 从整段地址里取出查询串（含开头的 ?），没有查询串时是空串。
 * 与 location.search 的取法一致：查询串从第一个 ? 开始、到 # 之前结束，片段里的 ? 不算；
 * 地址以单独一个 ? 结尾时 location.search 是空串，这里也一样。
 */
export function searchOf(location: string): string {
  const search = /^[^?#]*(\?[^#]*)?/.exec(location)?.[1] ?? "";
  return search === "?" ? "" : search;
}

/**
 * 项目没有路由库：pushState 本身不会通知任何人，所以压栈后手动派发 popstate，
 * 让 useAdminRoute 的订阅者重新读取路径。目标与当前地址完全相同时不压栈，
 * 否则重复点当前菜单项会让后退多按几次却看不到变化。
 * state 跟着这条历史记录保存（刷新后仍在），页面用它判断「是从哪一页进来的」。
 * options.replace 为真时改用 replaceState 替换当前这条记录，其余行为不变。
 */
export function navigate(path: string, state: unknown = null, options?: NavigateOptions): void {
  if (path === currentLocation()) return;
  if (options?.replace) {
    window.history.replaceState(state, "", path);
  } else {
    window.history.pushState(state, "", path);
  }
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export function useAdminRoute(): { route: AdminRoute; search: string; navigate: typeof navigate } {
  const location = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  // 路径不变时保持同一个 route 对象，依赖 route 关闭抽屉之类的 effect 才不会每次渲染都触发；
  // 查询串变化不改变 route。
  const pathname = location.split(/[?#]/, 1)[0];
  const route = useMemo(() => (pathname ? parseAdminRoute(pathname) : SERVER_ROUTE), [pathname]);
  // 查询串也从这份快照里取：页面不要在渲染期间自己去读 window.location。
  return { route, search: searchOf(location), navigate };
}
