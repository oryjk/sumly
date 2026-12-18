# 记金后台一期前端：新壳子与用户管理 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 按“左侧菜单、右侧内容、手机优先”的布局重建管理台前端，一期只包含登录流程与用户管理（列表、详情、会员赠送与撤销）。

**Architecture:** 参照 betalpha-admin 的三层结构：Token 层（`styles/tokens.css` 与 `foundation.css`）→ 组件层（`components/ui`，radix 无头组件）→ 页面层（语义化类名引用 token）。壳子由 `layout/AdminShell` 与 `AppSidebar` 组成，路由是轻量的 pathname 解析，不引入路由库。纯逻辑放在 `lib/` 与 `features/users/` 的 `.ts` 文件中，用 Node 内置测试运行器测试。

**Tech Stack:** React 19、Vite 6、TypeScript 5.8、Tailwind CSS 4、新增 `radix-ui`、`@radix-ui/react-slot`、`class-variance-authority`、`clsx`、`tailwind-merge`、`lucide-react`（已有）。

**Spec:** `docs/superpowers/specs/2026-12-19-admin-console-rebuild-users-design.md`（第 4、5、6 节是页面与架构的权威定义）。

**依赖:** 后端计划 `2026-12-19-admin-users-backend.md` 完成后才能联调。Task 1 到 3 不依赖后端；Task 4 到 6 需要本地后端在 `http://127.0.0.1:18090` 运行。

## Global Constraints

- 在现有 `main` 检出目录工作，不新建分支。本计划只改 `sumly_admin/**` 以及 `docs/context.md`；不改 `sumly_go/**`。
- 不连接生产后端做任何写操作。开发服务器当前代理到生产（`VITE_API_TARGET=https://oryjk.cn/sumly`），执行前先停掉它；联调一律用 `VITE_API_TARGET=http://127.0.0.1:18090 npm run dev`。生产后端没有本计划的接口，连上也只会得到 404。
- 提交只用 `git add <明确路径>`，不要 `git add -A`：仓库根目录有与本计划无关的未提交改动（`sumly_go/.env.example`、`.codex-attachments/`、`sumly_ios/scripts/__pycache__/`），必须保持原样。
- 每个任务结束做一次本地提交，不推送。提交信息格式 `feat(admin): <内容>`、`refactor(admin): <内容>`、`test(admin): <内容>` 或 `docs(admin): <内容>`。
- 不新增下列之外的前端包：`radix-ui`、`@radix-ui/react-slot`、`class-variance-authority`、`clsx`、`tailwind-merge`。`components/ui` 之外的代码不写 Tailwind 工具类。
- 不出现渐变（CSS 渐变函数与 Tailwind 渐变工具类都不行），色值与像素只写在两个 token 文件里。
- 纯逻辑 `.ts` 文件与测试文件不得使用枚举、参数属性等需要转换的 TypeScript 语法（Node 的类型剥离模式不支持），测试只导入 `.ts` 文件，导入路径带 `.ts` 扩展名，不导入 `.tsx`。
- 每个任务的验证命令（在 `sumly_admin` 目录）：`npm test`、`npm run typecheck`、`npm run build`。

## 共同契约（所有任务遵守）

### 目录结构

```text
sumly_admin/
  index.html
  package.json                 scripts 增加 "test"
  vite.config.ts               增加 @ 别名
  tsconfig.app.json            增加 paths
  src/
    main.tsx                   改为导入 ./styles.css
    App.tsx                    壳层编排：会话恢复与校验、路由、页面切换、全局提示
    styles.css                 唯一样式入口
    styles/
      tokens.css               @theme inline
      foundation.css           :root token、reset、按 data-slot 的控件外观
      shell.css                侧边栏、顶栏、内容区、断点
      users.css                用户管理页面
    lib/
      utils.ts                 cn()
      routes.ts                pathname 解析与路径生成（有测试）
      sidebarNav.ts            菜单数据与标题（有测试）
      format.ts                日期与文本格式化（有测试）
      password.ts              密码强度与校验（从 utils/password.ts 移入，逻辑不变）
      apiClient.ts             请求、超时、错误归一（从 api/client.ts 移入）
      authSession.ts           会话存取（从 utils/storage.ts 移入）
      useAdminRoute.ts         路由订阅与导航 hook
    api/
      auth.ts                  登录、校验会话、改密、退出
      adminUsers.ts            用户列表、详情、赠送、撤销
    components/
      ui/                      共享组件，唯一允许使用 Tailwind 工具类的目录
      auth/                    LoginPage、ForceChangePasswordView、ChangePasswordDialog
    layout/                    AdminShell、AppSidebar
    features/users/            UserListPage、UserDetailPage、MembershipGrantSheet、MembershipRevokeDialog、userListModel.ts
```

### 后端接口（与后端计划的共同契约一致）

均位于 `<apiBase>` 之下（默认 `/sumly/api/v1`），请求头 `Authorization: Bearer <token>`，响应信封 `{ code, message, data }`。

| 方法与路径 | 说明 |
| --- | --- |
| `GET /admin/users?member=&status=&provider=&q=&limit=&offset=` | 列表。`member` 为 `all`、`granted`、`none`；`status` 为 `all`、`active`、`frozen`；`provider` 为 `all`、`apple`、`phone`、`email`、`wechat`、`google`；`q` 最长 64 字；`limit` 默认 20，最大 100 |
| `GET /admin/users/:id` | 详情 |
| `PUT /admin/users/:id/membership-grant` | 请求体 `{ expires_at: string \| null, reason: string }`，`expires_at` 为 null 表示永久 |
| `POST /admin/users/:id/membership-grant/revoke` | 请求体 `{ reason: string }` |

错误：401 未登录；403 且 code 为 40301 需先改密；404 用户不存在；409 没有有效赠送可撤销；422 校验失败，`message` 可直接展示。

### 路由

| 路径 | 页面 |
| --- | --- |
| `/sumly/admin/` | 用户列表 |
| `/sumly/admin/users`（可带查询参数 `member`、`status`、`provider`、`q`、`page`） | 用户列表，筛选条件放在查询参数里，刷新和返回都能恢复 |
| `/sumly/admin/users/:id` | 用户详情 |

未登录显示登录页，首次登录未改密显示强制改密页，这两种状态不参与路由。

### 断点

小于 768px 为手机布局，768px 及以上为桌面布局。手机：菜单为抽屉，内容单列，控件高度 44px，输入框 16px。桌面：菜单固定左侧，用户详情两栏，控件高度 36px，输入框 14px。

---

### Task 1: 基础层——依赖、别名、测试脚本与纯逻辑模块

**Files:**
- Modify: `sumly_admin/package.json`、`sumly_admin/vite.config.ts`、`sumly_admin/tsconfig.app.json`
- Create: `sumly_admin/src/lib/utils.ts`、`routes.ts`、`routes.test.ts`、`sidebarNav.ts`、`sidebarNav.test.ts`、`format.ts`、`format.test.ts`、`password.ts`、`apiClient.ts`、`authSession.ts`
- Create: `sumly_admin/src/api/auth.ts`、`adminUsers.ts`

**Consumes:** 现有 `src/api/client.ts`、`src/utils/storage.ts`、`src/utils/format.ts`、`src/utils/password.ts` 的逻辑。
**Produces:** 下方列出的全部导出。旧文件本任务不删除（旧 `App.tsx` 还在引用），Task 3 统一删除。

- [ ] **Step 1: 安装依赖并配置脚本与别名**

```bash
cd sumly_admin
npm install radix-ui@^1.6.2 @radix-ui/react-slot@^1.3.0 class-variance-authority@^0.7.1 clsx@^2.1.1 tailwind-merge@^3.6.0
```

`package.json` 的 `scripts` 增加：`"test": "node --experimental-strip-types --test \"src/**/*.test.ts\""`。

`vite.config.ts` 顶部增加 `import path from 'node:path';`，在 `preview` 之后增加：

```ts
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
```

`tsconfig.app.json` 的 `compilerOptions` 增加：`"baseUrl": "."` 与 `"paths": { "@/*": ["./src/*"] }`。

- [ ] **Step 2: 写失败的路由与导航测试**

`src/lib/routes.test.ts`：

```ts
import assert from "node:assert/strict";
import test from "node:test";

import { parseAdminRoute, userPath, usersPath } from "./routes.ts";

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

test("root base is supported for a different deployment prefix", () => {
  assert.deepEqual(parseAdminRoute("/users/3", "/"), { name: "user", id: 3 });
  assert.deepEqual(parseAdminRoute("/", "/"), { name: "users" });
});

test("path builders keep the admin base", () => {
  assert.equal(usersPath(BASE), "/sumly/admin/users");
  assert.equal(userPath(12, BASE), "/sumly/admin/users/12");
});
```

`src/lib/sidebarNav.test.ts`：

```ts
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
```

`src/lib/format.test.ts`：

```ts
import assert from "node:assert/strict";
import test from "node:test";

import { formatBeijingTime, formatDate, remainingDays } from "./format.ts";

test("times are rendered in Beijing time", () => {
  assert.equal(formatBeijingTime("2026-11-02T08:12:33Z"), "2026-11-02 16:12:33");
  assert.equal(formatBeijingTime(null), "—");
  assert.equal(formatDate("2026-11-02T16:12:33Z"), "2026-11-03");
});

test("remaining days round up and clamp at zero", () => {
  const now = Date.parse("2026-12-19T00:00:00Z");
  assert.equal(remainingDays("2026-12-19T01:00:00Z", now), 1);
  assert.equal(remainingDays("2026-12-20T00:00:00Z", now), 1);
  assert.equal(remainingDays("2026-12-21T00:00:00Z", now), 2);
  assert.equal(remainingDays("2026-12-18T00:00:00Z", now), 0);
  assert.equal(remainingDays(null, now), null);
});
```

- [ ] **Step 3: 运行确认失败**

Run: `npm test`
Expected: 失败，提示找不到 `./routes.ts` 等模块。

- [ ] **Step 4: 实现路由与菜单模型**

`src/lib/routes.ts`：

```ts
const DEFAULT_BASE = "/sumly/admin/";

function normalizeBasePath(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "/") return "/";
  return `/${trimmed.replace(/^\/+|\/+$/g, "")}/`;
}

export function adminBasePath(): string {
  return normalizeBasePath(import.meta.env?.BASE_URL ?? DEFAULT_BASE);
}

export type AdminRoute = { name: "users" } | { name: "user"; id: number };

export function parseAdminRoute(pathname: string, base: string = adminBasePath()): AdminRoute {
  let rest: string;
  if (base === "/") {
    rest = pathname.replace(/^\/+/, "");
  } else if (pathname === base || pathname === base.slice(0, -1)) {
    rest = "";
  } else if (pathname.startsWith(base)) {
    rest = pathname.slice(base.length);
  } else {
    rest = "";
  }
  const segments = rest.split("/").map((segment) => segment.trim()).filter(Boolean);
  if (segments[0] === "users") {
    if (segments.length === 2 && /^\d+$/.test(segments[1])) {
      const id = Number(segments[1]);
      if (Number.isSafeInteger(id) && id > 0) return { name: "user", id };
    }
    return { name: "users" };
  }
  return { name: "users" };
}

export function usersPath(base: string = adminBasePath()): string {
  return `${base}users`;
}

export function userPath(id: number | string, base: string = adminBasePath()): string {
  return `${base}users/${encodeURIComponent(String(id))}`;
}
```

`src/lib/sidebarNav.ts`：

```ts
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
```

- [ ] **Step 5: 迁移纯逻辑模块**

| 新文件 | 来源与改动 |
| --- | --- |
| `src/lib/utils.ts` | 新写，内容为 `cn()`：`import { type ClassValue, clsx } from 'clsx'; import { twMerge } from 'tailwind-merge'; export function cn(...classes: ClassValue[]) { return twMerge(clsx(classes)); }` |
| `src/lib/format.ts` | 从 `src/utils/format.ts` 移入 `formatBeijingTime`、`formatRelativeTime`、`getUtf8ByteLength`；删除 `AuditChangeBadge` 与 `buildAuditChangeBadges`；新增 `formatDate(iso)`（北京时间 `YYYY-MM-DD`，空值返回 `—`）与 `remainingDays(iso, now = Date.now())`（不足一天按一天向上取整，已过期返回 0，空值返回 null） |
| `src/lib/password.ts` | 从 `src/utils/password.ts` 原样移入 |
| `src/lib/authSession.ts` | 从 `src/utils/storage.ts` 原样移入，并把文件内对 `./types/...` 的引用去掉（它没有） |
| `src/lib/apiClient.ts` | 从 `src/api/client.ts` 移入 `AdminApiError` 与 `adminRequest`；`AdminApiError` 增加 `readonly isNotFound = status === 404` 与 `readonly isConflict = status === 409`；移除所有反馈相关函数；保留 `MUST_CHANGE_PASSWORD_ERROR_CODE` |
| `src/api/auth.ts` | 从 `src/api/client.ts` 移入 `loginAdmin`、`verifyAdminSession`、`changeAdminPassword`、`logoutAdmin` 及其类型（`AuthLoginPayload` 等从 `src/types/config.ts` 移入本文件）；`AdminSession` 从 `../lib/authSession` 导入 |

`src/api/*.ts` 与 `src/lib/*.ts` 之间的导入一律用相对路径（例如 `../lib/apiClient`），不用 `@` 别名：这些文件会被 Node 测试直接加载，而 Node 不解析别名。`@` 别名只在 `.tsx` 组件里使用。

`src/api/adminUsers.ts`（新写）：

```ts
import { adminRequest } from '../lib/apiClient';

export type MembershipState = 'permanent' | 'timed' | 'expired' | 'revoked';
export type Provider = 'apple' | 'phone' | 'email' | 'wechat' | 'google';

export interface AdminMembership {
  source: 'grant';
  state: MembershipState;
  granted_at: string;
  expires_at: string | null;
  revoked_at: string | null;
  reason: string;
}

export interface AdminUserSummary {
  id: number;
  nickname: string;
  avatar_url: string | null;
  status: 'active' | 'frozen';
  created_at: string;
  providers: Provider[];
  contact_masked: string;
  membership: AdminMembership | null;
}

export interface AdminUserIdentity {
  provider: Provider;
  masked: string;
  linked_email_masked: string | null;
}

export interface AdminUserDetail {
  id: number;
  nickname: string;
  avatar_url: string | null;
  real_name: string | null;
  status: 'active' | 'frozen';
  created_at: string;
  updated_at: string;
  identities: AdminUserIdentity[];
  membership: AdminMembership | null;
  sessions: { active_count: number; last_authenticated_at: string | null };
}

export interface AdminUserListQuery {
  member?: 'all' | 'granted' | 'none';
  status?: 'all' | 'active' | 'frozen';
  provider?: 'all' | Provider;
  q?: string;
  limit?: number;
  offset?: number;
}

export interface AdminUserListResponse {
  items: AdminUserSummary[];
  total: number;
  summary: { total_users: number; granted_members: number; granted_timed: number };
  limit: number;
  offset: number;
}

export interface SetMembershipGrantPayload {
  expires_at: string | null;
  reason: string;
}

export async function fetchAdminUsers(apiBase: string, token: string, query: AdminUserListQuery): Promise<AdminUserListResponse> {
  const params = new URLSearchParams();
  params.set('member', query.member ?? 'all');
  params.set('status', query.status ?? 'all');
  params.set('provider', query.provider ?? 'all');
  params.set('q', (query.q ?? '').trim());
  params.set('limit', String(query.limit ?? 20));
  params.set('offset', String(query.offset ?? 0));
  const data = await adminRequest<AdminUserListResponse>(apiBase, token, `/admin/users?${params.toString()}`, { method: 'GET' });
  return {
    items: Array.isArray(data?.items) ? data.items : [],
    total: typeof data?.total === 'number' ? data.total : 0,
    summary: data?.summary ?? { total_users: 0, granted_members: 0, granted_timed: 0 },
    limit: data?.limit ?? 20,
    offset: data?.offset ?? 0,
  };
}

export async function fetchAdminUser(apiBase: string, token: string, id: number): Promise<AdminUserDetail> {
  return adminRequest<AdminUserDetail>(apiBase, token, `/admin/users/${encodeURIComponent(String(id))}`, { method: 'GET' });
}

export async function setMembershipGrant(
  apiBase: string,
  token: string,
  id: number,
  payload: SetMembershipGrantPayload,
): Promise<AdminMembership> {
  return adminRequest<AdminMembership>(apiBase, token, `/admin/users/${encodeURIComponent(String(id))}/membership-grant`, {
    method: 'PUT',
    body: JSON.stringify({ expires_at: payload.expires_at, reason: payload.reason }),
  });
}

export async function revokeMembershipGrant(
  apiBase: string,
  token: string,
  id: number,
  payload: { reason: string },
): Promise<AdminMembership> {
  return adminRequest<AdminMembership>(apiBase, token, `/admin/users/${encodeURIComponent(String(id))}/membership-grant/revoke`, {
    method: 'POST',
    body: JSON.stringify({ reason: payload.reason }),
  });
}
```

- [ ] **Step 6: 运行测试与类型检查**

Run: `npm test && npm run typecheck`
Expected: 测试全部 PASS；typecheck 无错误（旧的 `App.tsx` 与旧文件仍然存在，必须继续通过）。

- [ ] **Step 7: 提交**

```bash
git add sumly_admin/package.json sumly_admin/package-lock.json sumly_admin/vite.config.ts sumly_admin/tsconfig.app.json sumly_admin/src/lib sumly_admin/src/api/auth.ts sumly_admin/src/api/adminUsers.ts
git commit -m "feat(admin): 建立前端基础层——别名、测试脚本、路由、菜单模型与接口封装"
```

注意 `sumly_admin/src/api/client.ts` 是旧文件，这里只提交新文件 `auth.ts` 与 `adminUsers.ts`。

---

### Task 2: Token 层与共享组件

**Files:**
- Create: `sumly_admin/src/styles.css`、`src/styles/tokens.css`、`src/styles/foundation.css`
- Create: `sumly_admin/src/components/ui/` 下的 `button.tsx`、`badge.tsx`、`skeleton.tsx`、`toast.tsx`、`form-field.tsx`、`empty-state.tsx`，以及从参考项目移植的 `card.tsx`、`input.tsx`、`textarea.tsx`、`label.tsx`、`select.tsx`、`dialog.tsx`、`alert-dialog.tsx`、`separator.tsx`

**Consumes:** Task 1 的 `cn()` 与 `@` 别名。
**Produces:** 下方列出的组件导出。本任务不改 `main.tsx`，新样式入口在 Task 3 接入。

- [ ] **Step 1: 取回参考组件到空目录并检查**

```bash
mkdir -p /tmp/betalpha-ui-ref && cd /tmp/betalpha-ui-ref && rm -f ./*.tsx
ssh local233 'cd ~/projects/betalpha-admin/admin-frontend/src/components/ui && tar cf - card.tsx input.tsx textarea.tsx label.tsx select.tsx dialog.tsx alert-dialog.tsx separator.tsx' | tar xf -
wc -l ./*.tsx
```

Expected: 7 个文件，合计约 450 行。逐个打开确认只含 React、radix、lucide 与 `cn` 的引用，没有网络请求或环境变量。

- [ ] **Step 2: 移植并规范化**

把 `/tmp/betalpha-ui-ref/*.tsx` 复制到 `sumly_admin/src/components/ui/`，然后统一修改：

1. 把 `from "../../lib/utils"` 改为 `from "@/lib/utils"`。
2. `input.tsx` 与 `textarea.tsx` 的 `className` 中删除 `focus-visible:ring-[3px] focus-visible:ring-ring/50`、`dark:bg-input/30`、`dark:aria-invalid:ring-destructive/40`、`aria-invalid:ring-destructive/20`、`shadow-xs`（聚焦与校验外观由 `foundation.css` 的 `[data-slot="input"]` 规则负责）。
3. `dialog.tsx` 与 `alert-dialog.tsx` 里按钮变体与尺寸的取值按新 Button 映射替换：`variant: "outline"` 改为 `"secondary"`，`variant: "default"` 改为 `"primary"`；出现 `icon-lg` 等新 Button 没有的尺寸时改为 `icon`。
4. 文件内其余内容保持不变。

- [ ] **Step 3: 写 Token 层**

`src/styles.css`：

```css
@import "tailwindcss";
@import "./styles/tokens.css";
@import "./styles/foundation.css";
@import "./styles/shell.css";
@import "./styles/users.css";
```

`shell.css` 与 `users.css` 在后续任务创建；本任务先各建一个只含一行注释的空文件（`/* 由 Task 3 填充 */`、`/* 由 Task 4 填充 */`），保证入口可用。

`src/styles/tokens.css`：

```css
@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-popover: var(--popover);
  --color-popover-foreground: var(--popover-foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-primary-solid: var(--primary-solid);
  --color-primary-solid-hover: var(--primary-solid-hover);
  --color-primary-soft: var(--primary-soft);
  --color-primary-soft-strong: var(--primary-soft-strong);
  --color-secondary: var(--secondary);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-muted: var(--muted-bg);
  --color-muted-foreground: var(--muted);
  --color-accent: var(--accent);
  --color-accent-foreground: var(--accent-foreground);
  --color-destructive: var(--destructive);
  --color-destructive-foreground: var(--destructive-foreground);
  --color-success: var(--success);
  --color-warning: var(--warning);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);
  --color-sidebar: var(--sidebar);
  --color-sidebar-foreground: var(--sidebar-foreground);
  --color-sidebar-accent: var(--sidebar-accent);
  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);
  --color-sidebar-border: var(--sidebar-border);
  --radius-xs: var(--radius-control);
  --radius-sm: var(--radius-control);
  --radius-md: var(--radius-control);
  --radius-lg: var(--radius-panel);
  --radius-xl: var(--radius-overlay);
  --text-xs: var(--font-size-xs);
  --text-sm: var(--font-size-base);
  --text-base: var(--font-size-lg);
  --text-lg: var(--font-size-xl);
  --text-xl: var(--font-size-2xl);
  --font-sans: var(--font-family-sans);
  --font-mono: var(--font-family-mono);
}
```

`src/styles/foundation.css`：

```css
:root {
  color-scheme: dark;

  /* 控件与布局尺寸：手机默认值 */
  --control-height: 44px;
  --control-height-lg: 48px;
  --control-icon-size: 18px;
  --control-icon-size-sm: 16px;
  --button-font-weight: 600;
  --button-disabled-opacity: 0.5;
  --font-size-input: 16px;
  --shell-header-height: 56px;
  --shell-gutter: 12px;
  --page-content-padding: 12px;
  --page-section-gap: 12px;
  --sidebar-width: 248px;
  --sidebar-menu-row-height: 44px;
  --content-max-width: 1280px;
  --avatar-size: 40px;
  --avatar-size-lg: 64px;
  --motion-sidebar-duration: 220ms;
  --motion-sidebar-easing: ease-out;

  /* 字体 */
  --font-family-sans: "PingFang SC", "SF Pro Text", -apple-system, BlinkMacSystemFont, "Helvetica Neue", "Microsoft YaHei", sans-serif;
  --font-family-mono: "SF Mono", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  --font-size-xs: 12px;
  --font-size-base: 14px;
  --font-size-lg: 16px;
  --font-size-xl: 20px;
  --font-size-2xl: 24px;
  --leading-none: 1;
  --leading-tight: 1.25;
  --leading-normal: 1.5;
  --leading-relaxed: 1.65;

  /* 间距 */
  --space-px: 1px;
  --space-0-5: 2px;
  --space-1: 4px;
  --space-1-5: 6px;
  --space-2: 8px;
  --space-2-5: 10px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --space-6: 24px;
  --space-8: 32px;

  /* 圆角 */
  --radius-control: 8px;
  --radius-panel: 12px;
  --radius-overlay: 14px;
  --radius-full: 999px;

  /* 阴影 */
  --shadow-hairline: 0 1px 2px rgba(0, 0, 0, 0.3);
  --shadow-raised: 0 8px 24px rgba(0, 0, 0, 0.45);
  --shadow-overlay: 0 -8px 28px rgba(0, 0, 0, 0.5);
  --shadow-focus: 0 0 0 3px rgba(242, 197, 18, 0.22);

  /* 颜色：记金深炭黑与金，全部纯色 */
  --background: #141416;
  --foreground: #f5f2eb;
  --muted: #a39c90;
  --muted-bg: #262421;
  --border: #2e2c28;
  --border-subtle: rgba(255, 255, 255, 0.08);
  --border-strong: rgba(255, 255, 255, 0.16);
  --input: #3a3835;
  --card: #1b1a18;
  --card-foreground: #f5f2eb;
  --popover: #1e1d1b;
  --popover-foreground: #f5f2eb;
  --primary: #f2c512;
  --primary-hover: #ffd84d;
  --primary-solid: #f2c512;
  --primary-solid-hover: #ffd84d;
  --primary-foreground: #141416;
  --primary-soft: #2a2410;
  --primary-soft-strong: #3a3014;
  --secondary: #262421;
  --secondary-foreground: #e5dfd3;
  --accent: #2a2410;
  --accent-foreground: #ffe066;
  --destructive: #ff5d5d;
  --destructive-hover: #ff7b7b;
  --destructive-foreground: #141416;
  --destructive-bg: #2a1616;
  --destructive-border: #5a2a2a;
  --success: #3dd68c;
  --success-bg: #12231a;
  --success-border: #1f4a35;
  --warning: #e5a50a;
  --warning-bg: #2a2210;
  --warning-border: #4d3d12;
  --ring: #f2c512;
  --surface-canvas: #141416;
  --surface-sidebar: #1a1917;
  --surface-panel: #1b1a18;
  --surface-panel-raised: #262421;
  --surface-inset: #0f0f10;
  --surface-hover: #262421;
  --surface-active: #2a2410;
  --surface-sidebar-active: #2a2410;
  --overlay-backdrop: rgba(0, 0, 0, 0.64);
  --sidebar: var(--surface-sidebar);
  --sidebar-foreground: #c5beb2;
  --sidebar-primary: #f2c512;
  --sidebar-primary-foreground: #141416;
  --sidebar-accent: #262421;
  --sidebar-accent-foreground: #f5f2eb;
  --sidebar-border: var(--border-subtle);
  --sidebar-ring: #f2c512;
}

@media (min-width: 768px) {
  :root {
    --control-height: 36px;
    --font-size-input: 14px;
    --shell-header-height: 60px;
    --shell-gutter: 16px;
    --page-content-padding: 16px;
    --page-section-gap: 16px;
    --sidebar-menu-row-height: 40px;
  }
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

html {
  -webkit-text-size-adjust: 100%;
}

body {
  margin: 0;
  background: var(--surface-canvas);
  color: var(--foreground);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  line-height: var(--leading-normal);
}

button,
input,
select,
textarea {
  font: inherit;
}

::selection {
  background: var(--primary-solid);
  color: var(--primary-foreground);
}

/* 弹层 */
[data-slot="dialog-content"],
[data-slot="alert-dialog-content"],
[data-slot="popover-content"] {
  border: var(--space-px) solid var(--border-strong);
  border-radius: var(--radius-overlay);
  background: var(--surface-panel-raised);
  color: var(--foreground);
  box-shadow: var(--shadow-raised);
}

[data-slot="dialog-overlay"],
[data-slot="alert-dialog-overlay"] {
  background: var(--overlay-backdrop);
}

/* 输入 */
[data-slot="input"],
[data-slot="textarea"],
[data-slot="select-trigger"] {
  border: var(--space-px) solid var(--input);
  border-radius: var(--radius-control);
  background: var(--surface-inset);
  color: var(--foreground);
  font-size: var(--font-size-input);
  box-shadow: none;
}

[data-slot="input"],
[data-slot="select-trigger"] {
  height: var(--control-height);
}

[data-slot="textarea"] {
  min-height: calc(var(--control-height) * 2);
}

[data-slot="input"]:focus-visible,
[data-slot="textarea"]:focus-visible,
[data-slot="select-trigger"]:focus-visible {
  border-color: var(--ring);
  box-shadow: var(--shadow-focus);
}

[data-slot="input"][aria-invalid="true"],
[data-slot="textarea"][aria-invalid="true"] {
  border-color: var(--destructive);
}

/* 按钮外观是全局的：业务类只负责排列，不改颜色、字号与尺寸 */
[data-slot="button"][data-variant] {
  --button-bg: var(--surface-panel);
  --button-fg: var(--foreground);
  --button-border: var(--border-strong);
  --button-hover-bg: var(--surface-hover);
  --button-hover-border: var(--foreground);
  --button-active-bg: var(--surface-active);
  height: var(--control-height);
  gap: var(--space-2);
  padding: 0 var(--space-4);
  border: var(--space-px) solid var(--button-border);
  border-radius: var(--radius-control);
  background: var(--button-bg);
  color: var(--button-fg);
  font-family: inherit;
  font-size: var(--font-size-base);
  font-weight: var(--button-font-weight);
  line-height: var(--leading-none);
  text-decoration: none;
  box-shadow: none;
  outline: none;
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease;
}

[data-slot="button"][data-variant="primary"] {
  --button-bg: var(--primary-solid);
  --button-fg: var(--primary-foreground);
  --button-border: transparent;
  --button-hover-bg: var(--primary-solid-hover);
  --button-hover-border: transparent;
  --button-active-bg: var(--primary-solid-hover);
}

[data-slot="button"][data-variant="secondary"] {
  --button-bg: var(--secondary);
  --button-fg: var(--secondary-foreground);
  --button-border: var(--border-subtle);
  --button-hover-bg: var(--surface-hover);
}

[data-slot="button"][data-variant="destructive"] {
  --button-bg: var(--destructive);
  --button-fg: var(--destructive-foreground);
  --button-border: transparent;
  --button-hover-bg: var(--destructive-hover);
  --button-hover-border: transparent;
  --button-active-bg: var(--destructive-hover);
}

[data-slot="button"][data-variant="ghost"] {
  --button-bg: transparent;
  --button-fg: var(--foreground);
  --button-border: transparent;
  --button-hover-bg: var(--surface-hover);
  --button-hover-border: transparent;
}

[data-slot="button"][data-variant]:not(:disabled):hover {
  background: var(--button-hover-bg);
  border-color: var(--button-hover-border);
}

[data-slot="button"][data-variant]:not(:disabled):active {
  background: var(--button-active-bg);
}

[data-slot="button"][data-variant]:focus-visible {
  outline: var(--space-0-5) solid var(--ring);
  outline-offset: var(--space-0-5);
}

[data-slot="button"][data-variant]:disabled {
  cursor: not-allowed;
  opacity: var(--button-disabled-opacity);
}

[data-slot="button"][data-size="sm"] {
  height: calc(var(--control-height) - var(--space-2));
  padding: 0 var(--space-3);
  font-size: var(--font-size-xs);
}

[data-slot="button"][data-size="lg"] {
  height: var(--control-height-lg);
  padding: 0 var(--space-6);
  font-size: var(--font-size-lg);
}

[data-slot="button"][data-size="icon"] {
  width: var(--control-height);
  padding: 0;
}

[data-slot="button"][data-size="icon-sm"] {
  width: calc(var(--control-height) - var(--space-2));
  padding: 0;
}

[data-slot="button"] svg {
  width: var(--control-icon-size);
  height: var(--control-icon-size);
}

[data-slot="button"][data-size="icon-sm"] svg {
  width: var(--control-icon-size-sm);
  height: var(--control-icon-size-sm);
}

/* 徽标 */
[data-slot="badge"] {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1-5);
  height: var(--space-6);
  padding: 0 var(--space-2-5);
  border: var(--space-px) solid transparent;
  border-radius: var(--radius-full);
  font-size: var(--font-size-xs);
  font-weight: 600;
  line-height: var(--leading-none);
  white-space: nowrap;
}

[data-slot="badge"][data-variant="default"] {
  background: var(--primary-soft);
  color: var(--primary);
  border-color: var(--primary-soft-strong);
}

[data-slot="badge"][data-variant="secondary"] {
  background: var(--secondary);
  color: var(--secondary-foreground);
  border-color: var(--border-subtle);
}

[data-slot="badge"][data-variant="muted"] {
  background: transparent;
  color: var(--muted);
  border-color: var(--border-strong);
}

[data-slot="badge"][data-variant="destructive"] {
  background: var(--destructive-bg);
  color: var(--destructive);
  border-color: var(--destructive-border);
}

[data-slot="badge"][data-variant="success"] {
  background: var(--success-bg);
  color: var(--success);
  border-color: var(--success-border);
}

/* 卡片、分隔线、骨架屏 */
[data-slot="card"] {
  gap: var(--space-4);
  padding: var(--space-4);
  background: var(--surface-panel);
  border: var(--space-px) solid var(--border-subtle);
  border-radius: var(--radius-panel);
  box-shadow: var(--shadow-hairline);
}

[data-slot="separator"] {
  background: var(--border-strong);
}

[data-slot="skeleton"] {
  background: var(--surface-panel-raised);
  border-radius: var(--radius-control);
  animation: skeleton-pulse 1.4s ease-in-out infinite;
}

@keyframes skeleton-pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.55;
  }
}

/* 表单字段、空状态、提示 */
[data-slot="form-field"] {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

[data-slot="form-error"] {
  font-size: var(--font-size-xs);
  color: var(--destructive);
}

[data-slot="form-hint"] {
  font-size: var(--font-size-xs);
  color: var(--muted);
}

[data-slot="empty-state"] {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-8) var(--space-4);
  text-align: center;
}

[data-slot="toast-stack"] {
  position: fixed;
  right: var(--space-3);
  bottom: calc(var(--space-3) + env(safe-area-inset-bottom));
  left: var(--space-3);
  z-index: 60;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  pointer-events: none;
}

@media (min-width: 768px) {
  [data-slot="toast-stack"] {
    right: var(--space-6);
    bottom: var(--space-6);
    left: auto;
    width: var(--sidebar-width);
  }
}

[data-slot="toast"] {
  display: flex;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border: var(--space-px) solid var(--border-strong);
  border-left-width: var(--space-1);
  border-radius: var(--radius-control);
  background: var(--surface-panel-raised);
  color: var(--foreground);
  box-shadow: var(--shadow-raised);
  pointer-events: auto;
  animation: toast-in 220ms ease-out;
}

[data-slot="toast"][data-type="success"] {
  border-left-color: var(--success);
}

[data-slot="toast"][data-type="error"] {
  border-left-color: var(--destructive);
}

[data-slot="toast"][data-type="info"] {
  border-left-color: var(--primary);
}

@keyframes toast-in {
  from {
    opacity: 0;
    transform: translateY(var(--space-2));
  }
}
```

- [ ] **Step 4: 写共享组件**

`button.tsx`（不移植参考实现，直接用下面这份，变体与 `foundation.css` 对应）：

```tsx
import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva("inline-flex items-center justify-center whitespace-nowrap [&_svg]:pointer-events-none [&_svg]:shrink-0", {
  variants: {
    variant: { primary: "", secondary: "", destructive: "", ghost: "" },
    size: { default: "", sm: "", lg: "", icon: "", "icon-sm": "" },
  },
  defaultVariants: { variant: "secondary", size: "default" },
});

export type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean };

function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      {...props}
      data-slot="button"
      data-variant={variant ?? "secondary"}
      data-size={size ?? "default"}
      className={cn(buttonVariants({ variant, size, className }))}
    />
  );
}

export { Button, buttonVariants };
```

`badge.tsx`：

```tsx
import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const badgeVariants = cva("", {
  variants: { variant: { default: "", secondary: "", muted: "", destructive: "", success: "" } },
  defaultVariants: { variant: "default" },
});

export type BadgeProps = React.ComponentProps<"span"> & VariantProps<typeof badgeVariants> & { asChild?: boolean };

function Badge({ className, variant, asChild = false, ...props }: BadgeProps) {
  const Comp = asChild ? Slot : "span";
  return <Comp data-slot="badge" data-variant={variant ?? "default"} className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
```

其余新组件：

| 文件 | 导出与结构 |
| --- | --- |
| `skeleton.tsx` | `Skeleton`：`<div data-slot="skeleton" className={cn(className)} />`，接受 `React.ComponentProps<"div">` |
| `form-field.tsx` | `FormField`：`<div data-slot="form-field">` 内依次渲染 `Label`（`htmlFor`）、children、错误或提示。props：`label: string; htmlFor: string; error?: string; hint?: string; children: React.ReactNode`。错误渲染为 `<p data-slot="form-error" role="alert">`，提示渲染为 `<p data-slot="form-hint">` |
| `empty-state.tsx` | `EmptyState`：`<div data-slot="empty-state">`，props：`icon?: React.ReactNode; title: string; description?: string; action?: React.ReactNode` |
| `toast.tsx` | `ToastType = "success" \| "error" \| "info"`；`ToastItem = { id: number; type: ToastType; title: string; description?: string }`；`ToastStack({ toasts, onDismiss }: { toasts: ToastItem[]; onDismiss: (id: number) => void })` 渲染 `<div data-slot="toast-stack">`，每条为 `<div data-slot="toast" data-type={type} role="status">`，含标题、描述和一个 `aria-label="关闭提示"` 的 `Button variant="ghost" size="icon-sm"` |

- [ ] **Step 5: 类型检查与构建**

Run: `npm run typecheck && npm run build`
Expected: 均通过。`main.tsx` 仍导入 `./index.css`，构建产物暂时不含新样式，这是预期。

- [ ] **Step 6: 提交**

```bash
git add sumly_admin/src/styles.css sumly_admin/src/styles sumly_admin/src/components/ui
git commit -m "feat(admin): 建立 Token 层与共享组件库"
```

---

### Task 3: 壳子、登录流程与切换

**Files:**
- Create: `sumly_admin/src/layout/AdminShell.tsx`、`AppSidebar.tsx`
- Create: `sumly_admin/src/components/auth/LoginPage.tsx`、`ForceChangePasswordView.tsx`、`ChangePasswordDialog.tsx`
- Create: `sumly_admin/src/lib/useAdminRoute.ts`、`src/styleRules.test.ts`
- Create: `sumly_admin/src/styles/shell.css`
- Modify: `sumly_admin/src/App.tsx`（整体重写）、`src/main.tsx`、`index.html`
- Delete: 下方 Step 6 列出的旧文件

**Consumes:** Task 1 的路由、会话、接口模块；Task 2 的组件与样式。
**Produces:** `App`（默认导出）、`AdminShell`、`AppSidebar`、`useAdminRoute`、`navigate`。

- [ ] **Step 1: 写失败的样式规则测试**

`src/styleRules.test.ts`：

```ts
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const ROOT = "src";
const TOKEN_FILES = new Set(["styles/tokens.css", "styles/foundation.css"]);
const UI_PREFIX = "components/ui/";

async function walk(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const rel = path.posix.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(rel)));
    else files.push(rel);
  }
  return files;
}

async function sourceFiles(): Promise<string[]> {
  const files = (await walk(ROOT)).filter(
    (file) => /\.(css|ts|tsx)$/.test(file) && !file.endsWith(".test.ts"),
  );
  return files.sort();
}

const COLOR_LITERAL = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(/;
const GRADIENT =
  /\b(?:linear|radial|conic)-gradient\(|\bbg-(?:gradient-to|linear-to|radial-to|conic-to)-/;
const UTILITY_IN_CLASS_NAME =
  /className="[^"]*\b(?:flex|grid|hidden|inline-flex|items-\S+|justify-\S+|gap-\S+|p[xytblr]?-\S+|m[xytblr]?-\S+|w-\S+|h-\S+|text-(?:xs|sm|base|lg|xl|center|left|right|muted-foreground|foreground|primary|destructive)\b|bg-\S+|border(?:-\S+)?|rounded(?:-\S+)?|shadow(?:-\S+)?)(?=[\s"])/;

test("color literals live only in token files", async () => {
  for (const file of await sourceFiles()) {
    if (TOKEN_FILES.has(file.slice(ROOT.length + 1))) continue;
    assert.doesNotMatch(await readFile(file, "utf8"), COLOR_LITERAL, file);
  }
});

test("no gradients anywhere", async () => {
  for (const file of await sourceFiles()) {
    assert.doesNotMatch(await readFile(file, "utf8"), GRADIENT, file);
  }
});

test("arbitrary color and pixel values are never used", async () => {
  for (const file of await sourceFiles()) {
    assert.doesNotMatch(await readFile(file, "utf8"), /-\[(?:#|[0-9.]+px\b)/, file);
  }
});

test("structural arbitrary values stay inside ui components", async () => {
  for (const file of await sourceFiles()) {
    if (file.endsWith(".css") || file.startsWith(`${ROOT}/${UI_PREFIX}`)) continue;
    assert.doesNotMatch(await readFile(file, "utf8"), /-\[/, file);
  }
});

test("page code uses semantic class names instead of tailwind utilities", async () => {
  for (const file of await sourceFiles()) {
    if (!file.endsWith(".tsx") || file.startsWith(`${ROOT}/${UI_PREFIX}`)) continue;
    assert.doesNotMatch(await readFile(file, "utf8"), UTILITY_IN_CLASS_NAME, file);
  }
});

test("non-token stylesheets use tokens instead of px literals", async () => {
  for (const file of await sourceFiles()) {
    if (!file.endsWith(".css") || TOKEN_FILES.has(file.slice(ROOT.length + 1))) continue;
    const lines = (await readFile(file, "utf8")).split("\n");
    lines.forEach((line, index) => {
      if (/@media/.test(line)) return;
      assert.doesNotMatch(line, /\b[0-9.]+px\b/, `${file}:${index + 1}`);
    });
  }
});
```

- [ ] **Step 2: 运行确认失败**

Run: `npm test`
Expected: 样式规则的 6 个测试失败（旧组件含大量 `text-[#F5F2EB]` 写法、`index.css` 含渐变与色值），路由等其余测试通过。

- [ ] **Step 3: 写壳子样式**

`src/styles/shell.css`：

```css
.admin-shell {
  min-height: 100dvh;
}

.sidebar {
  position: fixed;
  inset: 0 auto 0 0;
  z-index: 40;
  display: flex;
  flex-direction: column;
  width: var(--sidebar-width);
  padding-top: env(safe-area-inset-top);
  background: var(--surface-sidebar);
  border-right: var(--space-px) solid var(--sidebar-border);
  transform: translateX(-100%);
  transition: transform var(--motion-sidebar-duration) var(--motion-sidebar-easing);
}

.admin-shell[data-sidebar-open="true"] .sidebar {
  transform: translateX(0);
}

.sidebar-mobile-backdrop {
  position: fixed;
  inset: 0;
  z-index: 30;
  background: var(--overlay-backdrop);
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--motion-sidebar-duration) ease;
}

.admin-shell[data-sidebar-open="true"] .sidebar-mobile-backdrop {
  opacity: 1;
  pointer-events: auto;
}

.sidebar-brand {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  height: var(--shell-header-height);
  padding: 0 var(--space-4);
  border-bottom: var(--space-px) solid var(--sidebar-border);
}

.sidebar-brand-mark {
  display: grid;
  place-items: center;
  width: var(--space-8);
  height: var(--space-8);
  color: var(--primary);
  border: var(--space-px) solid var(--primary-soft-strong);
  border-radius: var(--radius-control);
}

.sidebar-brand-title {
  font-size: var(--font-size-lg);
  font-weight: 600;
  color: var(--foreground);
}

.sidebar-nav {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  padding: var(--space-3);
  padding-bottom: calc(var(--space-3) + env(safe-area-inset-bottom));
}

.sidebar-menu-button {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  height: var(--sidebar-menu-row-height);
  padding: 0 var(--space-3);
  border: 0;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--sidebar-foreground);
  font-size: var(--font-size-base);
  font-weight: 500;
  text-align: left;
}

.sidebar-menu-button:hover {
  background: var(--sidebar-accent);
  color: var(--sidebar-accent-foreground);
}

.sidebar-menu-button[aria-current="page"] {
  background: var(--surface-sidebar-active);
  color: var(--accent-foreground);
}

.sidebar-menu-button:focus-visible {
  outline: var(--space-0-5) solid var(--sidebar-ring);
  outline-offset: var(--space-0-5);
}

.admin-main {
  display: flex;
  flex-direction: column;
  min-height: 100dvh;
  padding-top: env(safe-area-inset-top);
}

.admin-topbar {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  height: calc(var(--shell-header-height) + env(safe-area-inset-top));
  padding: env(safe-area-inset-top) var(--shell-gutter) 0;
  background: var(--surface-canvas);
  border-bottom: var(--space-px) solid var(--border-subtle);
}

.admin-page-title {
  flex: 1;
  min-width: 0;
  margin: 0;
  overflow: hidden;
  font-size: var(--font-size-lg);
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.admin-topbar-account {
  display: none;
  max-width: var(--sidebar-width);
  overflow: hidden;
  color: var(--muted);
  font-family: var(--font-family-mono);
  font-size: var(--font-size-xs);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.admin-topbar-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.admin-content {
  flex: 1;
  width: 100%;
  max-width: var(--content-max-width);
  margin: 0 auto;
  padding: var(--page-content-padding);
  padding-bottom: calc(var(--page-content-padding) + env(safe-area-inset-bottom));
}

@media (min-width: 768px) {
  .admin-shell {
    display: grid;
    grid-template-columns: var(--sidebar-width) minmax(0, 1fr);
  }

  .sidebar {
    position: sticky;
    top: 0;
    height: 100dvh;
    transform: none;
  }

  .sidebar-mobile-backdrop,
  .admin-menu-button {
    display: none;
  }

  .admin-topbar {
    height: var(--shell-header-height);
    padding: 0 var(--shell-gutter);
  }

  .admin-main {
    padding-top: 0;
  }

  .admin-topbar-account {
    display: inline;
  }
}
```

把 Task 2 建的 `shell.css` 占位文件替换为以上内容。

- [ ] **Step 4: 写壳子与登录流程组件**

| 文件 | 内容 |
| --- | --- |
| `src/lib/useAdminRoute.ts` | `navigate(path)`：`window.history.pushState(null, "", path)` 后派发 `new PopStateEvent("popstate")`。`useAdminRoute()`：用 `useSyncExternalStore` 订阅 `popstate`，返回 `{ route: parseAdminRoute(window.location.pathname), navigate }`。服务端渲染兜底返回 `{ name: "users" }` |
| `src/layout/AppSidebar.tsx` | props：`activeKey: string \| null; onNavigate: (path: string) => void`。渲染 `.sidebar`（`role="navigation" aria-label="后台菜单"`），内含 `.sidebar-brand`（盾牌图标放在 `.sidebar-brand-mark`，标题「记金管理后台」）与 `.sidebar-nav`，`navItems` 每项渲染为 `<button type="button" className="sidebar-menu-button" aria-current={active ? "page" : undefined}>`，图标用 `item.icon`，点击调用 `onNavigate(item.path)` |
| `src/layout/AdminShell.tsx` | props：`title: string; accountLabel: string; route: AdminRoute; onNavigate; onChangePassword: () => void; onLogout: () => void; children`。状态 `sidebarOpen`。渲染 `.admin-shell`（`data-sidebar-open`），内含 `<AppSidebar>`、`<div className="sidebar-mobile-backdrop" aria-hidden="true" onClick={close}>`、`.admin-main`。`.admin-topbar` 内依次是：`Button variant="ghost" size="icon-sm" className="admin-menu-button" aria-label="打开菜单"`（Menu 图标）、`<h1 className="admin-page-title">`、`<span className="admin-topbar-account">`、`.admin-topbar-actions` 内「修改密码」（KeyRound）与「退出登录」（LogOut）两个 `Button variant="ghost" size="icon"`，带 `aria-label`。`.admin-content` 渲染 children。`route` 变化时关闭抽屉；抽屉打开时 `document.body.style.overflow = "hidden"`，关闭或卸载时恢复为空串；按 Escape 关闭 |
| `src/components/auth/LoginPage.tsx` | 行为照搬现有 `src/components/LoginScreen.tsx`：账号默认 `admin`、密码显隐切换、可折叠的「高级设置 · API 地址」（默认 `/sumly/api/v1`，非默认时显示「恢复默认」）、按状态码区分的错误文案（503、401、其他）、底部说明会话只存 `sessionStorage`。界面改用 `Card`、`FormField` + `Input`、`Button variant="primary" size="lg"`。提交时调用 `loginAdmin`，成功后回调 `onAuthenticated(session)`。页面根元素类名 `login-page`，样式写进 `shell.css` 末尾（单列居中卡片，手机全宽、桌面最大宽度为 `calc(var(--sidebar-width) * 1.8)`） |
| `src/components/auth/ForceChangePasswordView.tsx` | 行为照搬现有同名文件：输入当前密码、新密码、确认密码，用 `password.ts` 的强度与校验函数实时提示，成功后回调 `onPasswordChanged(username)`，可退出登录。界面用共享组件，类名前缀 `force-password-`，样式写进 `shell.css` |
| `src/components/auth/ChangePasswordDialog.tsx` | 行为照搬现有 `src/components/ChangePasswordModal.tsx`，容器改用 `Dialog`（`DialogOpen` 时渲染），成功后回调 `onSuccess(username)` |

动手前先完整读一遍这三个旧文件，确保行为没有遗漏；它们在 Step 6 会被删除。

- [ ] **Step 5: 重写 App、入口与 index.html**

`src/App.tsx` 重写为壳层编排，保留现有逻辑：

- 会话状态机与现有一致：`loadAdminSession()` 有值时先调用 `verifyAdminSession`；401 清本地会话并回登录页；其他校验错误显示「会话恢复失败」与重试、返回登录；成功进入壳子。
- 全局提示沿用现有的 `toasts` 状态（最多 4 条，4200ms 自动消失），改用新的 `ToastStack`。
- `handleUnauthorized`（401）、`handleMustChangePasswordRequired`（403 且 40301）两个处理函数保持现有语义，通过 props 传给页面。
- 已登录且不需要改密时渲染 `<AdminShell>`，children 按路由：本任务先渲染一个占位段落「用户管理页面将在后续任务实现」。
- `ChangePasswordDialog` 的打开状态与成功处理沿用现有逻辑；退出登录先调用 `logoutAdmin` 再清本地会话，失败也照常清理。

`src/main.tsx`：把 `import './index.css'` 改为 `import './styles.css'`。

`index.html`：`viewport` 改为 `width=device-width, initial-scale=1.0, viewport-fit=cover`；`<title>` 改为 `记金管理后台</title>`；去掉 `<html>` 上的 `class="dark"`；`<body>` 的类改为 `bg-background text-foreground antialiased`。

- [ ] **Step 6: 删除旧文件**

```bash
cd sumly_admin
git rm -q src/index.css src/api/client.ts src/types/config.ts src/types/feedback.ts src/utils/storage.ts src/utils/format.ts src/utils/password.ts \
  src/components/AllConfigsPanel.tsx src/components/AppPreviewCard.tsx src/components/AuditLogPanel.tsx \
  src/components/ChangePasswordModal.tsx src/components/FeedbackDetailModal.tsx src/components/FeedbackPanel.tsx \
  src/components/LoginScreen.tsx src/components/PaywallControlCard.tsx src/components/Toast.tsx src/components/ToggleSwitch.tsx
git rm -q src/components/ForceChangePasswordView.tsx
```

确认 `src/types`、`src/utils` 目录已不存在空壳（`git rm` 后残留的空目录要删掉）。新写的 `ForceChangePasswordView.tsx` 在 `src/components/auth/` 下，与被删除的旧文件路径不同。

- [ ] **Step 7: 运行全部检查**

Run: `npm test && npm run typecheck && npm run build`
Expected: 全部通过，样式规则的 6 个测试由失败变为通过。

- [ ] **Step 8: 目视检查登录页**

启动 `VITE_API_TARGET=http://127.0.0.1:18090 npm run dev`，用 browser-use 的 `control-browser` 技能在内置浏览器打开 `http://localhost:5173/sumly/admin/`。本任务不依赖后端，只检查未登录可见的部分；壳子与抽屉在 Task 4 登录后检查。

| 检查 | 期望 |
| --- | --- |
| 390px 视口 | 单列卡片占满宽度，输入框高度 44px、字号 16px，无横向滚动 |
| 1280px 视口 | 卡片水平居中，宽度不超过 `calc(var(--sidebar-width) * 1.8)` |
| 展开「高级设置 · API 地址」 | 显示当前接口前缀与恢复默认入口 |
| 页面任意位置 | 没有渐变，背景为纯色，金色只出现在图标与主按钮上 |

- [ ] **Step 9: 提交**

```bash
git add sumly_admin/index.html sumly_admin/src
git commit -m "feat(admin): 新壳子——左侧菜单、顶栏与登录流程，移除旧页面组件"
```

---

### Task 4: 用户列表页

**Files:**
- Create: `sumly_admin/src/features/users/userListModel.ts`、`userListModel.test.ts`、`UserListPage.tsx`
- Modify: `sumly_admin/src/styles/users.css`、`sumly_admin/src/App.tsx`

**Consumes:** Task 1 的 `fetchAdminUsers`、`format.ts`、`remainingDays`；Task 3 的 `AdminShell`、`useAdminRoute`。
**Produces:** `UserListPage` 与下方 `userListModel.ts` 的导出。

- [ ] **Step 1: 写失败的模型测试**

`userListModel.test.ts`：

```ts
import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_FILTERS,
  PAGE_SIZE,
  filtersToQuery,
  membershipBadge,
  parseListSearchParams,
  toListSearchParams,
  totalPages,
} from "./userListModel.ts";
import type { AdminMembership } from "../../api/adminUsers.ts";

test("filters map to the backend query with paging", () => {
  assert.deepEqual(
    filtersToQuery({ ...DEFAULT_FILTERS, member: "granted", q: "  阿甲  " }, 3),
    { member: "granted", status: "all", provider: "all", q: "阿甲", limit: PAGE_SIZE, offset: 40 },
  );
});

test("search params round trip and invalid values fall back to defaults", () => {
  const parsed = parseListSearchParams("?member=granted&status=frozen&provider=phone&q=138&page=2");
  assert.deepEqual(parsed.filters, { member: "granted", status: "frozen", provider: "phone", q: "138" });
  assert.equal(parsed.page, 2);
  assert.equal(toListSearchParams(parsed.filters, 2), "?member=granted&status=frozen&provider=phone&q=138&page=2");
  const fallback = parseListSearchParams("?member=maybe&page=abc");
  assert.deepEqual(fallback.filters, DEFAULT_FILTERS);
  assert.equal(fallback.page, 1);
});

test("total pages is at least one", () => {
  assert.equal(totalPages(0), 1);
  assert.equal(totalPages(PAGE_SIZE), 1);
  assert.equal(totalPages(PAGE_SIZE + 1), 2);
});

test("membership badges distinguish permanent, timed and no record", () => {
  const now = Date.parse("2026-12-19T00:00:00Z");
  assert.deepEqual(membershipBadge(null, now), { variant: "muted", label: "无会员记录" });
  const permanent: AdminMembership = {
    source: "grant", state: "permanent", granted_at: "2026-12-01T00:00:00Z", expires_at: null, revoked_at: null, reason: "",
  };
  assert.deepEqual(membershipBadge(permanent, now), { variant: "default", label: "赠送·永久" });
  const timed: AdminMembership = { ...permanent, state: "timed", expires_at: "2027-01-18T00:00:00Z" };
  assert.deepEqual(membershipBadge(timed, now), { variant: "default", label: "赠送·限时 · 剩 30 天" });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `npm test`
Expected: `userListModel.test.ts` 失败，提示找不到模块。

- [ ] **Step 3: 实现列表模型**

`src/features/users/userListModel.ts`：类型用 `import type { ... } from "../../api/adminUsers.ts"` 导入（类型导入在运行时会被擦除，不会加载接口模块）。导出：

| 名称 | 定义 |
| --- | --- |
| `MemberFilter`、`StatusFilter`、`ProviderFilter` | `"all" \| "granted" \| "none"`、`"all" \| "active" \| "frozen"`、`"all" \| Provider` |
| `UserListFilters` | `{ member: MemberFilter; status: StatusFilter; provider: ProviderFilter; q: string }` |
| `DEFAULT_FILTERS` | 三项都是 `all`，`q` 为空串 |
| `PAGE_SIZE` | `20` |
| `filtersToQuery(filters, page)` | `AdminUserListQuery`：三项原样，`q` 去空白并截到 64 个字符，`limit` 为 `PAGE_SIZE`，`offset` 为 `(page - 1) * PAGE_SIZE` |
| `parseListSearchParams(search)` | 用 `URLSearchParams` 读取 `member`、`status`、`provider`、`q`、`page`；不在枚举内的值回落为 `all`，`q` 截到 64 个字符，`page` 不是正整数时为 1；返回 `{ filters, page }` |
| `toListSearchParams(filters, page)` | 生成以 `?` 开头的字符串，五个键都输出，`q` 为空时输出空值（`q=`），键顺序固定为 `member`、`status`、`provider`、`q`、`page` |
| `totalPages(total)` | `Math.max(1, Math.ceil(total / PAGE_SIZE))` |
| `membershipBadge(membership, now = Date.now())` | null → `{ variant: "muted", label: "无会员记录" }`；`state === "permanent"` → `{ variant: "default", label: "赠送·永久" }`；其余 → `{ variant: "default", label: "赠送·限时 · 剩 N 天" }`，N 为 `remainingDays(expires_at, now)`，N 为 0 时文案为「赠送·限时 · 今天到期」 |
| `providerLabel(provider)` | apple → `Apple`，phone → `手机号`，email → `邮箱`，wechat → `微信`，google → `Google` |
| `statusLabel(status)` | active → `正常`，frozen → `已冻结` |

- [ ] **Step 4: 运行测试确认通过**

Run: `npm test`
Expected: 全部 PASS。

- [ ] **Step 5: 写页面样式**

把 `src/styles/users.css` 的占位内容替换为本页样式。所有尺寸引用 token，类名语义化：

| 类名 | 作用 |
| --- | --- |
| `.users-page` | 纵向排列，间距 `--page-section-gap` |
| `.users-summary` | 三列网格，间距 `--space-3`；每项 `.users-summary-item` 是卡片面，内含 `.users-summary-label`（次要文字，xs）与 `.users-summary-value`（xl，等宽字体） |
| `.users-toolbar` | 纵向排列，间距 `--space-3` |
| `.users-search` | `Input` 占满一行，右侧内嵌一个提交按钮（`size="icon-sm"`，`aria-label="搜索"`） |
| `.users-filter-row` | 可换行的横向排列，间距 `--space-2`；桌面下与搜索同一行 |
| `.users-chip-group` | 横向排列的三个会员状态按钮，当前项 `aria-pressed="true"`；按钮用 `Button variant="ghost" size="sm"`，`aria-pressed="true"` 时在 `foundation.css` 已有规则的基础上由本类设置背景 `--surface-active`、文字 `--accent-foreground` |
| `.users-filter-select` | 每个占一半宽度的 `Select` 触发器 |
| `.users-note` | 次要文字说明，带 Info 图标，xs |
| `.users-list` | 卡片面容器，圆角 `--radius-panel`，内部分隔线 `--border-subtle` |
| `.users-list-header` | 桌面表头行；手机隐藏 |
| `.users-row` | 整行是一个 `<button>`，文字左对齐，背景透明，hover 为 `--surface-hover`，聚焦有 `--ring` 外框 |
| `.users-cell-user` | 头像加两行文字：`.users-avatar`（`--avatar-size`，圆角 `--radius-control`，无图时显示昵称首字符、背景 `--surface-hover`、文字 `--primary`）、`.users-name`、`.users-contact`（次要文字，xs，等宽） |
| `.users-cell-id` | 等宽字体、次要文字 |
| `.users-cell-membership`、`.users-cell-providers`、`.users-cell-status`、`.users-cell-created` | 桌面各占一列；`providers` 用多个 `Badge variant="secondary"`，状态只在冻结时显示 `Badge variant="destructive"` |
| `.users-pagination` | 两端对齐：上一页、页码信息（等宽）、下一页；按钮在首页或末页时 `disabled` |
| `.users-empty`、`.users-error` | `EmptyState` 外的容器；错误态带「重试」按钮 |

手机（默认）下 `.users-row` 为两行网格：第一行是用户与会员徽标，第二行是登录方式徽标、用户 ID 与注册时间；`.users-list-header`、`.users-cell-status`、`.users-cell-created` 的独立列不显示。桌面（`min-width: 768px`）下 `.users-list-header` 与 `.users-row` 使用同一组五列网格：`minmax(0, 2.4fr) minmax(0, 1.5fr) minmax(0, 1.6fr) minmax(0, 0.8fr) minmax(0, 1fr)`，依次为用户、会员、登录方式、状态、注册时间；用户 ID 显示在用户列的第二行。

- [ ] **Step 6: 写页面组件**

`src/features/users/UserListPage.tsx`，props：

```ts
{
  apiBase: string;
  token: string;
  routeSearch: string;                 // window.location.search
  onNavigate: (path: string) => void;
  onUnauthorized: (message?: string) => void;
  onMustChangePassword: (message?: string) => void;
  onToast: (type: ToastType, title: string, description?: string) => void;
}
```

行为：

1. 用 `parseListSearchParams(routeSearch)` 得到筛选与页码，表单草稿状态与之同步；筛选变化时把页码重置为 1，并调用 `onNavigate(`${usersPath()}${toListSearchParams(...)}`)`。
2. 路由（`routeSearch`）变化时请求 `fetchAdminUsers(apiBase, token, filtersToQuery(filters, page))`；请求带序号，过期响应丢弃。
3. 汇总行显示用户总数、赠送会员数、其中限时赠送数。汇总行下方固定显示说明（`.users-note`）：「内购会员暂未接入，付费订阅的用户在这里显示为无会员记录」。
4. 搜索框回车或点击按钮提交；`q` 超过 64 字时截断。
5. 列表为空时区分「没有符合条件的用户」（有筛选或搜索词）与「还没有用户」；加载中显示 6 个 `Skeleton` 行；出错显示可重试的错误态，按钮重新请求。
6. 点击某行调用 `onNavigate(userPath(user.id))`。
7. 错误处理：`isUnauthorized` → `onUnauthorized`；403 且 40301 → `onMustChangePassword`；其余显示错误态。

`src/App.tsx`：在路由为 `users` 时渲染 `<UserListPage>` 并传入上述 props。

- [ ] **Step 7: 联调与目视检查**

前置：本地后端已按后端计划运行在 `http://127.0.0.1:18090`，并有若干测试用户（至少一个永久赠送、一个限时赠送、一个冻结账号）。后端未就绪时本步骤无法完成，在任务报告中写明“联调未执行”，不要改用生产后端。

用 `control-browser` 技能检查：

| 检查 | 期望 |
| --- | --- |
| 390px 视口进入列表 | 汇总三列；搜索与筛选纵向排列；每行两行布局，无横向滚动；徽标完整可读 |
| 390px 视口点击左上角菜单按钮 | 抽屉从左滑出并有遮罩，菜单只有「用户管理」一项且高亮；点遮罩关闭 |
| 1280px 视口 | 菜单固定在左侧，右侧是内容区，菜单按钮不显示，顶栏显示账号名 |
| 点击「赠送会员」筛选 | URL 变为带 `member=granted`，列表只剩赠送会员 |
| 搜索一个测试用户的手机号 | 能搜到该用户，列表显示脱敏号码 |
| 点击一行 | 进入 `/sumly/admin/users/:id`（详情页由 Task 5 实现，此时显示占位） |
| 浏览器后退 | 回到带筛选条件的列表 |
| 1280px 视口 | 五列表头与行对齐 |

Run: `npm test && npm run typecheck && npm run build`
Expected: 全部通过。

- [ ] **Step 8: 提交**

```bash
git add sumly_admin/src/features/users sumly_admin/src/styles/users.css sumly_admin/src/App.tsx sumly_admin/src/api
git commit -m "feat(admin): 新增用户列表页——汇总、搜索、筛选与分页"
```

---

### Task 5: 用户详情页

**Files:**
- Create: `sumly_admin/src/features/users/UserDetailPage.tsx`
- Modify: `sumly_admin/src/styles/users.css`、`sumly_admin/src/App.tsx`

**Consumes:** `fetchAdminUser`、`formatBeijingTime`、`formatDate`、`remainingDays`、`providerLabel`、`statusLabel`。
**Produces:** `UserDetailPage`。

- [ ] **Step 1: 写页面样式**

追加到 `src/styles/users.css`：

| 类名 | 作用 |
| --- | --- |
| `.user-detail-page` | 纵向排列，间距 `--page-section-gap`；桌面为两列网格 `minmax(0, 5fr) minmax(0, 7fr)`，左栏放基本信息与会员权益，右栏放登录方式与登录会话 |
| `.user-card-title` | 卡片标题（lg、600），右侧可放操作按钮容器 `.user-card-actions` |
| `.user-profile` | 横向排列：`.user-avatar-lg`（`--avatar-size-lg`）、昵称（xl）与状态徽标 |
| `.user-field-list` | `dl` 两列网格 `minmax(0, 1fr) minmax(0, 2fr)`，行间距 `--space-2`；`dt` 次要文字，`dd` 右对齐；数值类用等宽字体 |
| `.user-id-copy` | 用户 ID 旁的 `Button variant="ghost" size="icon-sm"`，`aria-label="复制用户 ID"` |
| `.user-membership-headline` | 状态标题与徽标同一行；`.user-membership-meta` 复用 `.user-field-list` |
| `.user-membership-actions` | 横向可换行，间距 `--space-2`；手机下按钮占满宽度 |
| `.user-membership-footnote` | 次要文字说明，xs |
| `.user-identity-list` | 纵向列表，行之间分隔线；每行左侧提供商徽标与脱敏标识（等宽），右侧关联邮箱 |
| `.user-not-found` | `EmptyState`：标题「用户不存在」，操作为返回列表 |

- [ ] **Step 2: 写页面组件**

`src/features/users/UserDetailPage.tsx`，props：

```ts
{
  apiBase: string;
  token: string;
  userId: number;
  onNavigate: (path: string) => void;
  onUnauthorized: (message?: string) => void;
  onMustChangePassword: (message?: string) => void;
  onToast: (type: ToastType, title: string, description?: string) => void;
}
```

行为：

1. 挂载与 `userId` 变化时请求 `fetchAdminUser`；加载中显示骨架屏。
2. 404 显示「用户不存在」与返回列表按钮；401 与 40301 分别走对应回调；其他错误显示可重试的错误态。
3. 卡片内容按 spec 5.2：基本信息（头像、昵称、真实姓名、可复制的用户 ID、状态、注册时间、资料更新时间）；会员权益（无记录显示「无赠送记录」；有效赠送显示类型、到期时间、剩余天数、赠送时间、原因；已到期或已撤销显示对应时间与原因；固定说明「Apple 内购会员未接入，付费订阅不在此显示」）；登录方式；登录会话（「最近会话认证时间」）。
4. 复制用户 ID 用 `navigator.clipboard.writeText`，成功后提示「已复制」。
5. 顶栏左侧由 `App.tsx` 渲染返回按钮（`ArrowLeft`，`aria-label="返回用户列表"`）。

本任务先渲染会员权益卡片的展示部分，操作按钮在 Task 6 接入。

`src/App.tsx`：路由为 `user` 时渲染 `<UserDetailPage>`；`AdminShell` 增加可选 prop `onBack?: () => void`，有值时在菜单按钮之后渲染返回按钮。

- [ ] **Step 3: 联调与目视检查**

用 `control-browser` 技能检查：

| 检查 | 期望 |
| --- | --- |
| 390px 视口打开一个永久赠送用户的详情 | 四张卡片纵向排列；字段两列对齐；无横向滚动 |
| 打开无赠送记录的用户 | 会员卡片显示「无赠送记录」与内购未接入的说明 |
| 访问不存在的 ID | 显示「用户不存在」与返回按钮 |
| 点击返回按钮 | 回到列表且筛选条件保留 |
| 1280px 视口 | 两栏布局 |

Run: `npm test && npm run typecheck && npm run build`
Expected: 全部通过。

- [ ] **Step 4: 提交**

```bash
git add sumly_admin/src/features/users/UserDetailPage.tsx sumly_admin/src/styles/users.css sumly_admin/src/App.tsx sumly_admin/src/layout
git commit -m "feat(admin): 新增用户详情页"
```

---

### Task 6: 会员赠送、修改与撤销

**Files:**
- Create: `sumly_admin/src/features/users/MembershipGrantSheet.tsx`、`MembershipRevokeDialog.tsx`、`grantForm.ts`、`grantForm.test.ts`
- Modify: `sumly_admin/src/features/users/UserDetailPage.tsx`、`src/styles/users.css`

**Consumes:** `setMembershipGrant`、`revokeMembershipGrant`；`Dialog`、`AlertDialog`、`FormField`、`Input`、`Textarea`、`Button`、`Badge`。
**Produces:** `MembershipGrantSheet`、`MembershipRevokeDialog`、`grantForm.ts` 的导出。

- [ ] **Step 1: 写失败的表单模型测试**

`grantForm.test.ts`：

```ts
import assert from "node:assert/strict";
import test from "node:test";

import { MAX_REASON_LENGTH, buildGrantPayload, validateGrantForm, validateReason } from "./grantForm.ts";

const NOW = Date.parse("2026-12-19T08:00:00Z");

// datetime-local 的值是本地时间，按运行机器的时区生成，测试不依赖时区。
function toLocalInput(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

test("reason is trimmed and bounded", () => {
  assert.equal(validateReason("  活动赠送  "), null);
  assert.equal(validateReason("   "), "请填写原因");
  assert.equal(validateReason("字".repeat(MAX_REASON_LENGTH + 1)), `原因最多 ${MAX_REASON_LENGTH} 个字`);
});

test("permanent grant only needs a reason", () => {
  assert.deepEqual(
    buildGrantPayload({ kind: "permanent", expiresLocal: "", reason: "活动赠送" }, NOW),
    { expires_at: null, reason: "活动赠送" },
  );
});

test("timed grant requires a future local datetime", () => {
  const late = { kind: "timed" as const, expiresLocal: toLocalInput(NOW - 60_000), reason: "活动赠送" };
  assert.deepEqual(validateGrantForm(late, NOW), { expires_at: "到期时间必须晚于当前时间" });
  const ok = { kind: "timed" as const, expiresLocal: toLocalInput(NOW + 30 * 86_400_000), reason: "活动赠送" };
  assert.deepEqual(validateGrantForm(ok, NOW), {});
  const payload = buildGrantPayload(ok, NOW);
  assert.equal(payload.reason, "活动赠送");
  assert.ok(payload.expires_at !== null && Date.parse(payload.expires_at) > NOW);
});

test("empty timed expiry is reported", () => {
  assert.deepEqual(
    validateGrantForm({ kind: "timed", expiresLocal: "", reason: "活动赠送" }, NOW),
    { expires_at: "请选择到期时间" },
  );
});
```

- [ ] **Step 2: 运行确认失败**

Run: `npm test`
Expected: `grantForm.test.ts` 失败，提示找不到模块。

- [ ] **Step 3: 实现表单模型**

`grantForm.ts` 导出：

| 名称 | 定义 |
| --- | --- |
| `MAX_REASON_LENGTH` | `200` |
| `GrantKind` | `"permanent" \| "timed"` |
| `GrantFormValues` | `{ kind: GrantKind; expiresLocal: string; reason: string }`，`expiresLocal` 是 `datetime-local` 输入框的原值 |
| `GrantFormErrors` | `{ reason?: string; expires_at?: string }` |
| `validateReason(reason)` | 去空白后为空返回「请填写原因」；超过 `MAX_REASON_LENGTH` 个字符返回「原因最多 200 个字」；否则返回 null |
| `validateGrantForm(values, now = Date.now())` | 永久：只校验原因；限时：`expiresLocal` 为空返回「请选择到期时间」，`new Date(expiresLocal).getTime()` 不大于 now 返回「到期时间必须晚于当前时间」；原因错误写入 `reason` |
| `buildGrantPayload(values, now = Date.now())` | 先调用 `validateGrantForm`，有错误时抛出 `Error("表单未通过校验")`；永久返回 `{ expires_at: null, reason }`；限时返回 `{ expires_at: new Date(expiresLocal).toISOString(), reason }`，`reason` 为去空白后的值 |

- [ ] **Step 4: 运行测试确认通过**

Run: `npm test`
Expected: 全部 PASS。

- [ ] **Step 5: 写两个弹层与详情页接入**

`MembershipGrantSheet.tsx`，props：`{ open: boolean; onOpenChange: (open: boolean) => void; membership: AdminMembership \| null; saving: boolean; onSubmit: (payload: { expires_at: string \| null; reason: string }) => Promise<boolean>; onToast }`。

- 用 `Dialog`，内容加 `className="users-grant-sheet"`。标题：无有效赠送时「赠送会员」，否则「修改赠送」。
- 表单：类型用两个 `Button variant="secondary" size="sm"`（永久、限时），当前项 `aria-pressed="true"`；限时时显示 `FormField`「到期时间」内的 `<Input type="datetime-local">`；`FormField`「原因」内的 `Textarea`（`maxLength={200}`，行数 3，提示「只填授权原因，不填个人资料」）。每个字段把服务端返回的 422 文案显示在字段下方。
- 有有效赠送时，类型与到期时间用当前值预填；原因留空。
- 底部两个按钮：「取消」（`secondary`）与「确认赠送」或「确认修改」（`primary`，提交中 `disabled` 并显示「提交中…」）。手机上按钮并排各占一半。
- 提交成功后由调用方关闭弹层。

`MembershipRevokeDialog.tsx`，props：`{ open: boolean; onOpenChange; membership: AdminMembership; revoking: boolean; onConfirm: (reason: string) => Promise<boolean>; onToast }`。

- 用 `AlertDialog`，标题「撤销赠送」，说明「撤销后，用户端在下次登录或刷新时失去赠送权益，不会影响用户的 Apple 订阅。」
- 一个 `FormField`「撤销原因」内的 `Textarea`（`maxLength={200}`，必填）。
- 取消为 `secondary`，确认按钮为 `destructive`，文案「确认撤销」，原因为空或提交中时 `disabled`。

样式追加到 `users.css`：底部弹出的规则写在 `@media (max-width: 767px)` 内，作用于 `[data-slot="dialog-content"].users-grant-sheet`：`top: auto; bottom: 0; left: 0; width: 100%; max-width: none; transform: none; border-radius: var(--radius-panel) var(--radius-panel) 0 0; padding-bottom: calc(var(--space-4) + env(safe-area-inset-bottom))`。桌面不覆盖，保持 Dialog 默认的居中定位与最大宽度。另有 `.users-form-grid`（纵向排列，间距 `--space-4`）、`.users-form-kind`（横向排列，间距 `--space-2`，每个按钮 `flex: 1`）、`.users-form-actions`（横向排列，间距 `--space-2`，每个按钮 `flex: 1`；桌面下右对齐、按钮不拉伸）。

`UserDetailPage.tsx` 接入：

- 会员权益卡片的 `.user-card-actions`：没有有效赠送（`membership` 为 null，或状态为 `expired`、`revoked`）时显示「赠送会员」（`primary`）；有效时显示「修改赠送」（`secondary`）与「撤销赠送」（`destructive`）。
- 两个弹层的状态：打开标志、提交中标志。`onSubmit` 调用对应接口；成功后提示「已更新，用户端在下次登录或刷新时生效」并重新请求详情；失败时若为 422 把 `message` 显示在原因字段下，409 提示「当前没有有效赠送」并刷新详情，401 与 40301 走对应回调。

- [ ] **Step 6: 联调与目视检查**

用 `control-browser` 技能在 390px 与 1280px 两个视口检查：

| 检查 | 期望 |
| --- | --- |
| 打开赠送表单（390px） | 从底部弹出，键盘弹出后表单可滚动，原因与确认按钮可达 |
| 原因留空提交 | 按钮禁用或字段下方出现「请填写原因」，不发请求 |
| 选择限时并选过去的日期 | 字段下方出现「到期时间必须晚于当前时间」 |
| 对测试账号提交限时赠送 | 成功提示；卡片变为「赠送·限时」并显示到期时间与剩余天数；审计记录在后端数据库可见 |
| 修改赠送改到期时间 | 赠送时间不变 |
| 撤销 | 确认对话框可滚动；确认后卡片显示「已撤销」 |
| 对已撤销账号再次撤销 | 不出现撤销按钮（只剩「赠送会员」） |

所有写操作只针对本地测试库中的测试账号。

Run: `npm test && npm run typecheck && npm run build`
Expected: 全部通过。

- [ ] **Step 7: 提交**

```bash
git add sumly_admin/src/features/users sumly_admin/src/styles/users.css
git commit -m "feat(admin): 新增会员赠送、修改与撤销"
```

---

### Task 7: 文档与整体验收

**Files:**
- Create: `sumly_admin/AGENTS.md`
- Modify: `sumly_admin/README.md`、`docs/context.md`

- [ ] **Step 1: 写 `sumly_admin/AGENTS.md`**

内容与本计划共同契约一致，供以后开发遵守：三层结构的职责；token 只在两个文件定义、禁止渐变、Tailwind 工具类只在 `components/ui`；共享组件清单与“页面不得手写通用控件”；路由与菜单模型的位置；纯逻辑放 `.ts` 并用 `npm test` 测试；`npm test`、`npm run typecheck`、`npm run build` 三个验证命令；本地联调用 `VITE_API_TARGET`，禁止连生产做写操作；样式规则测试锁住的 6 条规则。

- [ ] **Step 2: 更新 `sumly_admin/README.md`**

改写为：一期范围（登录与用户管理）、页面清单、三层架构说明（指向 `AGENTS.md`）、本地开发与联调命令、构建与部署方式（`dist/` 由后端 `ADMIN_STATIC_DIR` 托管在 `/sumly/admin/`）。删除功能开关、审计日志、扩展配置、反馈等已移除页面的描述，并在末尾注明这些页面将在后续按新架构重做。

- [ ] **Step 3: 更新 `docs/context.md`**

`sumly_admin/` 一行的职责改为「运营管理台：管理员登录、用户管理与会员赠送；后续迁移远程配置与反馈」，规范入口改为 `sumly_admin/AGENTS.md`。

- [ ] **Step 4: 整体验收**

Run: `npm test && npm run typecheck && npm run build`
Expected: 全部通过。

用 `control-browser` 技能在 390px 与 1280px 两个视口完整走一遍并截图：登录页 → 登录 → 抽屉菜单 → 用户列表（汇总、搜索、筛选、翻页）→ 用户详情 → 赠送 → 修改 → 撤销 → 修改密码对话框 → 退出登录。逐项核对 spec 第 1 节的 6 条完成标准，在任务报告中列出每条的核对结果与截图文件名。

- [ ] **Step 5: 提交**

```bash
git add sumly_admin/AGENTS.md sumly_admin/README.md docs/context.md
git commit -m "docs(admin): 记录管理台新架构并更新项目总览"
```

---

## 完成标准

- [ ] 7 个任务全部完成，每个任务都有对应的本地提交。
- [ ] `npm test`、`npm run typecheck`、`npm run build` 通过；样式规则的 6 个测试通过。
- [ ] spec 第 1 节的 6 条完成标准逐条核对并记录；未能执行的联调或目视检查（例如本地后端未就绪）如实标注为未执行。
- [ ] 未推送、未部署、未对生产后端发起写操作。
