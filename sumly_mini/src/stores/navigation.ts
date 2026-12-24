/**
 * 全局导航：底部 4-Tab、独立添加入口及各业务子页/普通分包的唯一路径来源。
 * 页面不硬编码跳转地址，避免注册路径与实际跳转不一致。
 */

export type TabKey = "market" | "holdings" | "calendar" | "account";

/** 底部四个主 Tab 对应的已注册页面（对齐 iOS 第 06 版 GoldFloatingTabBar）。 */
const TAB_PATHS: Record<TabKey, string> = {
  market: "/pages/home/index",
  holdings: "/pages/holdings/index",
  calendar: "/pages/calendar/index",
  account: "/pages/user/index",
};

/** 核心高频路由与普通分包路由注册表。 */
export const APP_ROUTES = {
  holdingEdit: "/pages/holdings/edit",
  holdingDetail: "/pages/holdings/detail",
  calculator: "/pages/holdings/calculator",
  macroDashboard: "/pages/macro/index",
  macroDetail: "/pages/macro/detail",
  knowledgeHub: "/pages/knowledge/index",
  knowledgeDetail: "/pages/knowledge/detail",
  feedbackCenter: "/pages/feedback/index",
  userSettings: "/pages/user/settings",
} as const;

/** 取 Tab 对应页面路径；未知 Tab 返回 null，由调用方决定降级行为。 */
export function tabPath(tab: TabKey): string | null {
  return TAB_PATHS[tab] ?? null;
}

/** 打开添加黄金表单，返回目标路径供调用方导航。 */
export function openAddHolding(): string {
  return APP_ROUTES.holdingEdit;
}

/** 切换底部 Tab。使用 reLaunch 避免页面栈里堆积同页实例。 */
export function switchTab(tab: TabKey): void {
  const path = tabPath(tab);
  if (!path) return;
  uni.reLaunch({ url: path });
}

export function navigateToHoldingEdit(id?: string, day?: number): void {
  const url = id
    ? `${APP_ROUTES.holdingEdit}?id=${encodeURIComponent(id)}`
    : day !== undefined
      ? `${APP_ROUTES.holdingEdit}?day=${day}`
      : APP_ROUTES.holdingEdit;
  uni.navigateTo({ url });
}

export function navigateToHoldingDetail(id: string, alerts = false): void {
  uni.navigateTo({ url: `${APP_ROUTES.holdingDetail}?id=${encodeURIComponent(id)}${alerts ? "&alerts=1" : ""}` });
}

export function navigateToCalculator(): void {
  uni.navigateTo({ url: APP_ROUTES.calculator });
}

export function navigateToMacroDashboard(tab?: "temperature" | "treasury" | "panorama"): void {
  const url = tab ? `${APP_ROUTES.macroDashboard}?tab=${encodeURIComponent(tab)}` : APP_ROUTES.macroDashboard;
  uni.navigateTo({ url });
}

export function navigateToMacroDetail(seriesId: string): void {
  uni.navigateTo({ url: `${APP_ROUTES.macroDetail}?series_id=${encodeURIComponent(seriesId)}` });
}

export function navigateToKnowledgeHub(query?: string): void {
  const url = query ? `${APP_ROUTES.knowledgeHub}?q=${encodeURIComponent(query)}` : APP_ROUTES.knowledgeHub;
  uni.navigateTo({ url });
}

export function navigateToKnowledgeDetail(articleId: string): void {
  uni.navigateTo({ url: `${APP_ROUTES.knowledgeDetail}?id=${encodeURIComponent(articleId)}` });
}

export function navigateToFeedbackCenter(): void {
  uni.navigateTo({ url: APP_ROUTES.feedbackCenter });
}

export function navigateToUserSettings(): void {
  uni.navigateTo({ url: APP_ROUTES.userSettings });
}

export type HoldingsPanel = "books" | "alerts" | "vault";

export function openHoldingsPanel(panel: HoldingsPanel): void {
  uni.reLaunch({ url: `${TAB_PATHS.holdings}?panel=${panel}` });
}
