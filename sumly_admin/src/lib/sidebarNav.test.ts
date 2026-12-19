import assert from "node:assert/strict";
import test from "node:test";

import { activeNavKey, navItems, pageTitle } from "./sidebarNav.ts";

test("sidebar lists user management and macro data menu items", () => {
  assert.equal(navItems.length, 2);
  assert.equal(navItems[0].key, "users");
  assert.equal(navItems[0].label, "用户管理");
  assert.ok(navItems[0].path.endsWith("/users"));
  assert.equal(navItems[1].key, "macro");
  assert.equal(navItems[1].label, "数据与宏观");
  assert.ok(navItems[1].path.endsWith("/macro"));
});

test("list, detail and macro routes highlight their matching menu", () => {
  assert.equal(activeNavKey({ name: "users" }), "users");
  assert.equal(activeNavKey({ name: "user", id: 3 }), "users");
  assert.equal(activeNavKey({ name: "macro" }), "macro");
});

test("page titles follow the route", () => {
  assert.equal(pageTitle({ name: "users" }), "用户管理");
  assert.equal(pageTitle({ name: "user", id: 3 }), "用户详情");
  assert.equal(pageTitle({ name: "macro" }), "数据与宏观");
});
