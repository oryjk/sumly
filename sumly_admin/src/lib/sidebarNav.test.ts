import assert from "node:assert/strict";
import test from "node:test";

import { activeNavKey, navItems, pageTitle } from "./sidebarNav.ts";

test("phase one has a single user management menu item", () => {
  assert.equal(navItems.length, 1);
  assert.equal(navItems[0].key, "users");
  assert.equal(navItems[0].label, "用户管理");
  assert.ok(navItems[0].path.endsWith("/users"));
});

test("list and detail both highlight the users menu", () => {
  assert.equal(activeNavKey({ name: "users" }), "users");
  assert.equal(activeNavKey({ name: "user", id: 3 }), "users");
});

test("page titles follow the route", () => {
  assert.equal(pageTitle({ name: "users" }), "用户管理");
  assert.equal(pageTitle({ name: "user", id: 3 }), "用户详情");
});
