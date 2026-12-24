import { describe, expect, it } from "bun:test";
import { APP_ROUTES, openAddHolding, tabPath, type TabKey } from "../src/stores/navigation";

const TABS: TabKey[] = ["market", "holdings", "calendar", "account"];

describe("底部导航", () => {
  it("四个 Tab 映射到已注册的页面路径", () => {
    expect(TABS.map((t) => tabPath(t))).toEqual([
      "/pages/home/index",
      "/pages/holdings/index",
      "/pages/calendar/index",
      "/pages/user/index",
    ]);
  });

  it("未知 Tab 不返回路径", () => {
    expect(tabPath("unknown" as TabKey)).toBeNull();
  });
});

describe("添加黄金与分包路由入口", () => {
  it("复用同一添加表单路径与分包路由注册表", () => {
    expect(openAddHolding()).toBe("/pages/holdings/edit");
    expect(APP_ROUTES.macroDashboard).toBe("/pages/macro/index");
    expect(APP_ROUTES.knowledgeHub).toBe("/pages/knowledge/index");
    expect(APP_ROUTES.feedbackCenter).toBe("/pages/feedback/index");
    expect(APP_ROUTES.userSettings).toBe("/pages/user/settings");
  });
});
