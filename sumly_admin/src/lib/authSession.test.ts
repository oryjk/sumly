import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import {
  DEFAULT_API_BASE,
  clearAdminSession,
  getSavedApiBase,
  loadAdminSession,
  normalizeApiBase,
  saveAdminSession,
  validateApiBase,
} from "./authSession.ts";

// API 地址决定登录密码与令牌发往哪里：登录页的高级设置可以填任意文字，保存过的值也可能被改过。

test("an empty value falls back to the default base", () => {
  assert.equal(normalizeApiBase(""), DEFAULT_API_BASE);
  assert.equal(normalizeApiBase("   "), DEFAULT_API_BASE);
  // 站点根归一化后是空前缀，同样按默认值处理。
  assert.equal(normalizeApiBase("/"), DEFAULT_API_BASE);
});

test("a site path with a single leading slash is accepted", () => {
  assert.equal(normalizeApiBase("/sumly/api/v1"), "/sumly/api/v1");
  assert.equal(normalizeApiBase("  /sumly/api/v1/  "), "/sumly/api/v1");
  assert.equal(normalizeApiBase("/api/v1///"), "/api/v1");
});

test("http and https addresses are accepted", () => {
  assert.equal(normalizeApiBase("https://admin.example.com"), "https://admin.example.com");
  assert.equal(normalizeApiBase("https://admin.example.com/api/v1/"), "https://admin.example.com/api/v1");
  assert.equal(normalizeApiBase("http://127.0.0.1:18090/api/v1"), "http://127.0.0.1:18090/api/v1");
  assert.equal(normalizeApiBase("HTTPS://Admin.Example.com/API"), "HTTPS://Admin.Example.com/API");
});

test("values that would send credentials to another origin are rejected", () => {
  const rejected = [
    "//admin.example.com/api/v1", // 协议相对地址：另一个源
    "/\\admin.example.com/api/v1", // 反斜杠：URL 解析器把它当成 /
    "/\t/admin.example.com/api/v1", // 制表符与换行在解析前会被去掉，剩下 //
    "/\n/admin.example.com/api/v1",
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "file:///etc/passwd",
    "ftp://admin.example.com/api/v1",
    "ws://admin.example.com/api/v1",
  ];
  for (const value of rejected) {
    assert.equal(normalizeApiBase(value), DEFAULT_API_BASE, JSON.stringify(value));
  }
});

test("values without a leading slash are rejected", () => {
  // 没有开头的 / 就按当前页面所在的目录解析，详情页与列表页会解析到不同的地址。
  for (const value of ["sumly/api/v1", "api/v1", "./api/v1", "../api/v1"]) {
    assert.equal(normalizeApiBase(value), DEFAULT_API_BASE, JSON.stringify(value));
  }
});

test("values with a query, a fragment or whitespace inside are rejected", () => {
  const rejected = [
    "/sumly/api/v1?x=1",
    "/sumly/api/v1#frag",
    "/sumly/api/v1?",
    "https://admin.example.com/api/v1?x=1",
    "https://admin.example.com/api/v1#frag",
    "/sumly api/v1",
    "https://admin.example.com/a b",
  ];
  for (const value of rejected) {
    assert.equal(normalizeApiBase(value), DEFAULT_API_BASE, JSON.stringify(value));
  }
});

test("an absolute address that is not a URL falls back to the default", () => {
  for (const value of ["https://", "http://", "https://[bad", "https://a b", "https:\\admin.example.com"]) {
    assert.equal(normalizeApiBase(value), DEFAULT_API_BASE, JSON.stringify(value));
  }
});

test("validateApiBase treats empty or blank input as the default base", () => {
  assert.deepEqual(validateApiBase(""), { ok: true, value: DEFAULT_API_BASE });
  assert.deepEqual(validateApiBase("   \t "), { ok: true, value: DEFAULT_API_BASE });
});

test("validateApiBase accepts valid site paths and http(s) URLs with trailing slashes stripped", () => {
  assert.deepEqual(validateApiBase("/sumly/api/v1"), { ok: true, value: "/sumly/api/v1" });
  assert.deepEqual(validateApiBase("  /sumly/api/v1/  "), { ok: true, value: "/sumly/api/v1" });
  assert.deepEqual(validateApiBase("/api/v1///"), { ok: true, value: "/api/v1" });
  assert.deepEqual(validateApiBase("https://admin.example.com"), { ok: true, value: "https://admin.example.com" });
  assert.deepEqual(validateApiBase("https://admin.example.com/api/v1/"), {
    ok: true,
    value: "https://admin.example.com/api/v1",
  });
  assert.deepEqual(validateApiBase("http://127.0.0.1:18090/api/v1"), {
    ok: true,
    value: "http://127.0.0.1:18090/api/v1",
  });
});

test("validateApiBase rejects malformed or unsafe values with an explicit error", () => {
  const expectedError = "API 地址格式无效，请填写以 / 开头的站内路径或 http(s):// 地址";
  const rejected = [
    "/",
    "//admin.example.com/api/v1",
    "/sumly//api/v1",
    "/\\admin.example.com/api/v1",
    "/\t/admin.example.com/api/v1",
    "/sumly/api/v1?x=1",
    "/sumly/api/v1#frag",
    "/sumly api/v1",
    "sumly/api/v1",
    "./api/v1",
    "../api/v1",
    "javascript:alert(1)",
    "ftp://admin.example.com/api/v1",
    "https://",
    "http://",
    "https:///",
    "https://[bad",
    "https://admin.example.com/api/v1?x=1",
    "https://admin.example.com/api/v1#frag",
    "https://admin.example.com\\evil",
  ];
  for (const value of rejected) {
    assert.deepEqual(
      validateApiBase(value),
      { ok: false, error: expectedError },
      JSON.stringify(value),
    );
  }
});

// Node 没有 sessionStorage：换成一个只在本进程里生效的假实现。
function installSessionStorage(t: TestContext): Map<string, string> {
  const store = new Map<string, string>();
  Object.assign(globalThis, {
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, String(value)),
      removeItem: (key: string) => void store.delete(key),
    },
  });
  t.after(() => {
    delete (globalThis as { sessionStorage?: unknown }).sessionStorage;
  });
  return store;
}

test("there is no session without a token", (t) => {
  const store = installSessionStorage(t);
  assert.equal(loadAdminSession(), null);
  store.set("sumly_admin_username", "admin");
  store.set("sumly_admin_must_change_password", "false");
  assert.equal(loadAdminSession(), null);
});

test("a saved session holds the token, the username, the password flag and the api base", (t) => {
  const store = installSessionStorage(t);
  saveAdminSession({ token: "t0ken", username: "admin", mustChangePassword: true, apiBase: "/api/v1/" });
  assert.deepEqual(
    loadAdminSession(),
    { token: "t0ken", username: "admin", mustChangePassword: true, apiBase: "/api/v1" },
  );
  assert.deepEqual([...store.keys()].sort(), [
    "sumly_admin_api_base",
    "sumly_admin_must_change_password",
    "sumly_admin_session_token",
    "sumly_admin_username",
  ]);
});

test("clearing the session removes every stored key", (t) => {
  const store = installSessionStorage(t);
  saveAdminSession({ token: "t0ken", username: "admin", mustChangePassword: false, apiBase: "/api/v1" });
  assert.equal(store.size, 4);
  clearAdminSession();
  assert.equal(store.size, 0);
  assert.equal(loadAdminSession(), null);
});

test("a stored api base that is not valid is not used", (t) => {
  const store = installSessionStorage(t);
  store.set("sumly_admin_api_base", "//admin.example.com/api/v1");
  assert.equal(getSavedApiBase(), DEFAULT_API_BASE);
  store.set("sumly_admin_session_token", "t0ken");
  assert.equal(loadAdminSession()?.apiBase, DEFAULT_API_BASE);
});
