import assert from "node:assert/strict";
import test from "node:test";

import { dataPath, macroPath, parseAdminRoute, userPath, usersPath } from "./routes.ts";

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

test("data route matches /data and stays backward compatible with /macro", () => {
  assert.deepEqual(parseAdminRoute("/sumly/admin/data", BASE), { name: "data" });
  assert.deepEqual(parseAdminRoute("/sumly/admin/data/", BASE), { name: "data" });
  assert.deepEqual(parseAdminRoute("/sumly/admin/macro", BASE), { name: "data" });
  assert.deepEqual(parseAdminRoute("/sumly/admin/macro/", BASE), { name: "data" });
  assert.deepEqual(parseAdminRoute("/sumly/admin/data/extra", BASE), { name: "users" });
  assert.deepEqual(parseAdminRoute("/sumly/admin/macro/extra", BASE), { name: "users" });
});

test("root base is supported for a different deployment prefix", () => {
  assert.deepEqual(parseAdminRoute("/users/3", "/"), { name: "user", id: 3 });
  assert.deepEqual(parseAdminRoute("/data", "/"), { name: "data" });
  assert.deepEqual(parseAdminRoute("/macro", "/"), { name: "data" });
  assert.deepEqual(parseAdminRoute("/", "/"), { name: "users" });
});

test("path builders keep the admin base", () => {
  assert.equal(usersPath(BASE), "/sumly/admin/users");
  assert.equal(userPath(12, BASE), "/sumly/admin/users/12");
  assert.equal(dataPath(BASE), "/sumly/admin/data");
  assert.equal(macroPath(BASE), "/sumly/admin/macro");
});
