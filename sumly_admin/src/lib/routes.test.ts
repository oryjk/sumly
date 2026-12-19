import assert from "node:assert/strict";
import test from "node:test";

import { macroPath, parseAdminRoute, userPath, usersPath } from "./routes.ts";

const BASE = "/sumly/admin/";

test("list route covers root, users and unknown paths", () => {
  for (const path of ["/sumly/admin/", "/sumly/admin", "/sumly/admin/users", "/sumly/admin/users/abc", "/sumly/admin/nope"]) {
    assert.deepEqual(parseAdminRoute(path, BASE), { name: "users" }, path);
  }
});

test("detail route requires a positive integer id", () => {
  assert.deepEqual(parseAdminRoute("/sumly/admin/users/12", BASE), { name: "user", id: 12 });
  assert.deepEqual(parseAdminRoute("/sumly/admin/users/12/", BASE), { name: "user", id: 12 });
  assert.deepEqual(parseAdminRoute("/sumly/admin/users/0", BASE), { name: "users" });
  assert.deepEqual(parseAdminRoute("/sumly/admin/users/12/extra", BASE), { name: "users" });
});

test("macro route matches /macro and rejects unknown nested paths", () => {
  assert.deepEqual(parseAdminRoute("/sumly/admin/macro", BASE), { name: "macro" });
  assert.deepEqual(parseAdminRoute("/sumly/admin/macro/", BASE), { name: "macro" });
  assert.deepEqual(parseAdminRoute("/sumly/admin/macro/extra", BASE), { name: "users" });
});

test("root base is supported for a different deployment prefix", () => {
  assert.deepEqual(parseAdminRoute("/users/3", "/"), { name: "user", id: 3 });
  assert.deepEqual(parseAdminRoute("/macro", "/"), { name: "macro" });
  assert.deepEqual(parseAdminRoute("/", "/"), { name: "users" });
});

test("path builders keep the admin base", () => {
  assert.equal(usersPath(BASE), "/sumly/admin/users");
  assert.equal(userPath(12, BASE), "/sumly/admin/users/12");
  assert.equal(macroPath(BASE), "/sumly/admin/macro");
});
