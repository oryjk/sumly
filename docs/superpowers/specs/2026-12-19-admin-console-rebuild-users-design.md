# 记金后台管理重建（一期）：新壳子与用户管理

日期：2026-12-19（Asia/Shanghai）
状态：用户已于 2026-12-19 确认设计方向（会员口径、一期范围、操作范围、视觉主题、前端方案），并授权其余设计决策按建议执行；实施计划待编写，尚未开始实现。

## 1. 用户要求与完成标准

用户要求：

- 整个后台管理重新来做。页面布局为左边菜单、右边内容。
- 第一个菜单是用户管理：可以看到用户列表和用户信息，需要区分是否是会员。
- 前端代码架构必须是分层架构；CSS 使用共享 token；组件做到共享。
- 参考 local233 上 `~/projects/betalpha-admin` 的后台管理页面与架构设计。
- 优先面向 H5 设计，用户主要通过手机登录进行管理。
- 视觉沿用记金的深炭黑加金色，不再使用渐变色。

完成标准（逐项验收，不以页面存在或构建成功代替）：

1. 手机浏览器打开后台并登录后，通过左上角按钮可打开抽屉式菜单，菜单内有「用户管理」；进入后看到用户列表，可搜索、筛选、翻页，点击一行进入用户详情。
2. 桌面宽度下菜单固定在左侧，内容区在右侧，功能与手机端一致。
3. 列表和详情都能区分赠送会员（永久或限时，限时显示到期时间），并与无会员记录的用户区分。
4. 在用户详情中可以赠送、修改、撤销会员，操作有确认、有服务端校验，并留下审计记录。
5. 页面、样式、组件中没有渐变，组件和页面样式里没有裸色值与裸像素。
6. 后端与前端全部测试通过，并通过手机与桌面两种视口的实机目视检查。

## 2. 已确认的决策

| 议题 | 决定 | 说明 |
| --- | --- | --- |
| 会员口径 | 一期只统计赠送会员 | 后端只有 `membership_grants` 的数据。Apple 内购的付费会员只在用户手机的 StoreKit 里，后端没有记录。无赠送的用户显示为「无会员记录」，不写成「非会员」。数据结构预留 `source` 字段，内购同步作为后续子项目。 |
| 现有页面 | 一期不迁移 | 功能开关、审计日志、扩展配置、用户反馈四个页面不进入新后台。 |
| 操作范围 | 只做会员赠送与撤销 | 不做冻结账号。 |
| 视觉主题 | 记金深炭黑加金，纯色 | 布局、信息密度、分层与 token 体系参考 betalpha-admin，色板使用记金的，不使用其蓝黑与青绿。 |
| 前端方案 | 方案 A：分层重建 | 保留 React 19、Vite、Tailwind 4，按 betalpha-admin 的分层方式重建，不引入路由库。 |

## 3. 一期范围

包含：

- 新壳子：左侧菜单、顶栏、右侧内容区，手机端菜单收进抽屉。
- 登录、首次登录强制改密、修改密码、退出登录：沿用现有行为，改用共享组件重写界面。
- 用户管理：列表、搜索、筛选、详情、会员赠送、修改赠送、撤销赠送。
- 后端：用户列表与详情的管理接口，会员赠送与撤销的写接口，操作审计表。
- 文档同步：新增 `sumly_admin/AGENTS.md`，更新 `sumly_admin/README.md`、`sumly_go/docs/membership-grants.md`、`sumly_go/AGENTS.md` 中的模块清单、`docs/context.md` 中管理台一行。

不包含：

- 功能开关、审计日志、扩展配置、用户反馈四个页面。
- 冻结账号、内购会员同步、统一的操作日志查看页、展示完整手机号或邮箱。
- 游客：游客没有账号，不在用户表里，不会出现在列表中。

影响：

- 一期上线后，功能开关和用户反馈处理暂时没有入口，直到这些页面按新架构重做。上线前线上仍是旧后台。配置值仍保存在数据库中，客户端读取远程配置的接口不受影响。
- 旧页面组件随一期删除，避免它们在新架构下变成无人维护的死代码。需要参考时从 git 历史提交 `24e716f` 取回。

## 4. 信息架构与布局

菜单是一份数据（`src/lib/sidebarNav.ts`），一期只有一项「用户管理」，作为登录后的默认页。以后增加菜单只改这个文件。

路由使用轻量的 pathname 解析（`src/lib/routes.ts`），去掉部署前缀 `/sumly/admin/` 后匹配：

| 路径 | 页面 |
| --- | --- |
| `/sumly/admin/` | 跳转到用户列表 |
| `/sumly/admin/users` | 用户列表 |
| `/sumly/admin/users/:id` | 用户详情 |

未登录或会话失效时不走路由，直接显示登录页。首次登录未改密时显示强制改密页，与现有行为一致。

布局按视口宽度分两档：

- 小于 768px（手机）：菜单默认隐藏。顶栏左侧是菜单按钮和当前页面标题，右侧是账号菜单（修改密码、退出登录）。点击菜单按钮，侧边栏以抽屉形式从左侧滑出，带遮罩，点击遮罩或菜单项后关闭。内容区单列。
- 768px 及以上：菜单固定在左侧，右侧是内容区。用户详情使用两栏：左栏是基本信息和会员权益，右栏是登录方式和登录会话。

顶栏与底部弹层预留刘海和底部安全区。手机上输入框字号不小于 16px，避免 iOS 聚焦时自动放大页面。

## 5. 页面设计

### 5.1 用户列表

顶部是汇总行，显示用户总数、赠送会员数（当前有效）、其中限时赠送数。汇总为全站数字，不随筛选变化。

工具栏：

- 搜索框：匹配用户 ID、昵称、手机号、邮箱、微信 openid。手机号和邮箱可用完整值搜索，服务端匹配，列表仍只显示脱敏值。
- 会员状态：全部、赠送会员、无会员记录。
- 账号状态：全部、正常、冻结。
- 登录方式：全部、Apple、手机、邮箱、微信、Google。

列表固定按注册时间倒序，每页 20 条，底部是上一页、页码、下一页。

每行展示：头像与昵称、脱敏的联系方式、用户 ID、登录方式徽标、会员徽标、账号状态、注册时间。手机端每行是两行的卡片式布局，不出现横向滚动；桌面端是带表头的表格布局，两者由同一份数据渲染，用样式切换。

会员徽标分三类：「赠送·永久」、「赠送·限时」（显示剩余天数）和灰色的「无会员记录」。列表上方固定一行说明：内购会员暂未接入，付费订阅的用户在这里显示为无会员记录。

### 5.2 用户详情

卡片：

1. 基本信息：头像、昵称、真实姓名（如有）、用户 ID（可复制）、账号状态、注册时间、资料更新时间。
2. 会员权益：当前状态。有效赠送显示类型（永久或限时）、到期时间、剩余天数、赠送时间、赠送原因。已到期或已撤销的赠送显示对应时间和原因。没有记录时显示「无赠送记录」。卡片底部固定说明：Apple 内购会员未接入，付费订阅不在此显示。操作按钮见 5.3。
3. 登录方式：每种身份一行，显示提供商名称和脱敏标识，Apple 或 Google 账号的关联邮箱单独显示。
4. 登录会话：当前有效会话数、最近一次认证时间。会话过期或退出后会被清理，所以这个时间只在仍有有效会话时准确，页面文案写「最近会话认证时间」。

不展示用户持仓。一期不做该用户的反馈记录。

### 5.3 赠送、修改与撤销

入口在会员权益卡片：

- 没有有效赠送时显示「赠送会员」。
- 有有效赠送时显示「修改赠送」和「撤销赠送」。

赠送与修改共用一个底部弹出的表单：

- 类型：永久或限时。
- 限时时填写到期时间，必须晚于当前时间。
- 原因：必填，最多 200 字，只填授权原因，不填个人资料。
- 提交前可在表单内核对全部内容，提交即生效，成功后提示「用户端在下次登录或刷新时生效」并刷新详情。

撤销使用确认对话框，说明撤销后用户端下次刷新即失去赠送权益，且不会影响用户的 Apple 订阅。撤销同样必须填写原因，最多 200 字。

规则与 `sumly_go/docs/membership-grants.md` 一致，按提交时账户的状态分两种：

- 当前有有效赠送：视为修改，只更新到期时间和原因，保留原赠送时间。
- 当前没有有效赠送（无记录、已撤销或已到期）：视为新赠送，赠送时间记为当前时间，并清除撤销时间。

## 6. 前端分层架构

目录：

```text
sumly_admin/src/
  main.tsx                 入口
  App.tsx                  壳层编排：会话恢复与校验、路由解析、页面切换、全局提示
  styles.css               唯一样式入口，按固定顺序导入 styles/
  styles/
    tokens.css             @theme inline，把 Tailwind 的语义色、字号、间距、圆角指向 :root 变量
    foundation.css         :root 设计 token、reset、文档默认样式、按钮层级
    shell.css              侧边栏、顶栏、内容区、响应式断点
    users.css              用户管理页面样式
  lib/
    apiClient.ts           fetch、JSON、超时、错误归一（来自现有 api/client.ts）
    authSession.ts         会话存取（来自现有 utils/storage.ts）
    utils.ts               cn() 等通用工具
    format.ts              日期与剩余天数等纯函数
    password.ts            密码强度与校验（来自现有 utils/password.ts）
    routes.ts              pathname 解析与路径生成
    sidebarNav.ts          侧边栏导航模型
  api/
    auth.ts                登录、校验会话、改密、退出的类型与请求
    adminUsers.ts          用户列表、详情、赠送、撤销的类型与请求
  components/ui/           共享组件，内部使用 Tailwind 工具类
  components/auth/         登录页、强制改密页、修改密码对话框
  layout/                  AdminShell、AppSidebar
  features/users/          用户列表页、用户详情页、赠送表单、撤销对话框、列表模型
```

分层规则：

- Token 层：全部设计变量在 `tokens.css` 与 `foundation.css` 定义，包括颜色、字号、行高、间距、圆角、控件高度、侧边栏宽度、阴影。控件高度手机为 44px、桌面为 36px，登录主操作为 48px。其他文件不得出现色值和像素字面量，需要新档位先加变量。
- 组件层：`components/ui` 是通用控件的唯一来源，基于 radix 无头组件，`className` 用 `cn()` 合并。一期包含 button、badge、card、input、textarea、label、select、dialog、alert-dialog、separator、skeleton、toast、表单字段。页面不得重复手写这些控件。Button、Badge、Input、Dialog 的外观由 `foundation.css` 中按 `data-slot` 的规则统一负责，与参考项目一致。
- 页面层：页面与布局样式写在 `styles/` 对应文件中，使用语义化类名并引用 token。Tailwind 工具类只在 `components/ui` 内部使用，页面代码不堆工具类。
- 禁止渐变：整个 `src/` 不得出现 `linear-gradient`、`radial-gradient`、`conic-gradient` 及 Tailwind 的渐变工具类（`bg-gradient-to-*`、`bg-linear-*` 等）。现有的 `.sumly-backdrop` 光斑和 `.gold-btn`、`.gold-card` 渐变一并移除。
- 新增依赖仅限 `radix-ui`、`@radix-ui/react-slot`、`class-variance-authority`、`clsx`、`tailwind-merge`。需要的 ui 组件从 betalpha-admin 的 new-york 风格实现移植，并改用记金 token。

规则用测试锁住（`src/styleRules.test.ts`，Node 内置测试运行器，脚本为 `npm test`）：色值只允许出现在两个 token 文件；全仓无渐变；颜色和像素不得写成 Tailwind 任意值（如 `bg-[#141416]`、`p-[13px]`、`ring-[3px]`），结构性的任意值（如 `data-[state=open]`、`top-[50%]`、`z-[70]`）只允许出现在 `components/ui`；非 token 样式文件不出现 px 字面量，`@media` 断点行除外。

## 7. 后端设计

### 7.1 模块划分

- `internal/user`：新增管理用例（用户列表、用户详情）与管理路由。列表和详情对 `membership_grants` 只做只读关联，与 `auth` 模块现有的查询方式一致。
- 新增 `internal/membership`：负责赠送会员的领域规则、赠送与撤销用例、管理路由，是 `membership_grants` 写操作的唯一归属。后续内购同步在这个模块内扩展。
- 两个模块的 HTTP 适配器都按现有模式提供 `RegisterAdminRoutes`，由 `internal/bootstrap/router.go` 挂到 `/api/v1/admin`，使用现有的管理员会话中间件；写接口额外经过「必须已改密」中间件。
- SQL 以 pgx 参数化语句写在各模块的 `adapters/postgres` 中，与 feedback、appconfig、analytics 模块的做法一致。用户列表的筛选条件需要动态拼接，用 sqlc 表达不便，两个模块都不引入 sqlc 生成代码。
- 赠送与撤销通过一个事务化的存储端口完成：适配器在一个事务内锁定账户的赠送行，把当前状态交给应用层决定下一状态，再持久化并写入操作记录。业务规则留在领域层，并发安全由行锁保证。

### 7.2 接口

均位于 `/api/v1/admin`，响应使用 `{ code, message, data }` 信封。

| 方法与路径 | 用途 | 入参 | 返回 |
| --- | --- | --- | --- |
| `GET /users` | 用户列表 | `member`（all、granted、none）、`status`（all、active、frozen）、`provider`（all、apple、phone、email、wechat、google）、`q`（最长 64 字）、`limit`（1 到 100，默认 20）、`offset` | `items`、`total`、`summary`（`total_users`、`granted_members`、`granted_timed`）、`limit`、`offset` |
| `GET /users/:id` | 用户详情 | 无 | 用户字段、`identities`、`membership`、`sessions` |
| `PUT /users/:id/membership-grant` | 赠送或修改 | `expires_at`（RFC 3339 或 null，null 表示永久）、`reason` | 更新后的 `membership` |
| `POST /users/:id/membership-grant/revoke` | 撤销 | `reason` | 更新后的 `membership` |

列表项的 `membership` 结构：`source`（一期固定为 `grant`）、`state`（`permanent`、`timed`、`expired`、`revoked`）、`granted_at`、`expires_at`、`revoked_at`、`reason`。列表只在 `state` 为 `permanent` 或 `timed` 时返回该对象，否则为 null；详情始终返回完整对象，无记录时为 null。

列表项还包含 `providers`（登录方式数组）和一个脱敏的 `contact_masked`（优先手机号，其次邮箱）。详情的 `identities` 每项包含 `provider`、`masked`，Apple 与 Google 账号另带 `linked_email_masked`。`sessions` 包含 `active_count` 与 `last_authenticated_at`。

时间字段统一为带时区的 RFC 3339 字符串。

### 7.3 数据与迁移

新增迁移 `00019_admin_operation_logs.sql`：

```sql
CREATE TABLE admin_operation_logs (
    id BIGSERIAL PRIMARY KEY,
    admin_user_id BIGINT NULL REFERENCES admin_users(id) ON DELETE SET NULL,
    admin_username TEXT NOT NULL,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id BIGINT NOT NULL,
    before_json JSONB NULL,
    after_json JSONB NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

建立三个索引：`(target_type, target_id, created_at DESC)`、`(created_at DESC)` 与 `(admin_user_id, created_at DESC)`（按目标对象回溯、按时间浏览、按操作人查历史）。这是通用的管理员操作记录表，后续冻结账号等写操作沿用。一期只写入，不提供查询接口和页面。每次操作写入一行，记录该次操作前后的赠送状态，所以同一账户的多次赠送与撤销都能回溯。

`membership_grants` 表结构不变。有效赠送的判定沿用现有口径：`revoked_at IS NULL` 且 `expires_at` 为空或晚于当前时间。

### 7.4 校验与语义

- 用户不存在返回 404。
- `reason` 去除首尾空白后必填，最多 200 字，否则 422。
- `expires_at` 必须能解析为 RFC 3339 且晚于当前时间，否则 422。
- 撤销时没有有效赠送返回 409。
- 赠送、修改、撤销都在同一个数据库事务内完成状态变更和审计记录写入。
- `action` 取值为 `membership_grant.set` 与 `membership_grant.revoke`，`before_json` 与 `after_json` 记录赠送状态，不含用户资料。

### 7.5 隐私

手机号、邮箱、openid、Apple 与 Google 的用户标识一律由服务端脱敏后返回：手机号保留前 3 位和后 4 位，邮箱保留本地部分首字符和域名，其余标识保留末 4 位。脱敏函数有单元测试。日志不记录这些标识和 `reason`。

### 7.6 契约文档

新增的四个接口写入 `sumly_go/docs/openapi.yaml`，归入 admin 标签。存量管理接口未登记在 OpenAPI 的现状不在本期处理。

## 8. 错误处理

- 401：清除本地会话，提示后回到登录页。
- 403 且业务码为 40301：切到强制改密页。
- 422：在表单字段下方显示服务端返回的提示。
- 404（详情页）：显示「用户不存在」并提供返回列表。
- 409（撤销）：关闭对话框并提示当前没有有效赠送，再刷新详情（与成功路径同序，对话框不等刷新返回才关）。
- 网络错误或超时：页面内显示可重试的错误态，不弹空白页。
- 列表与详情加载中显示骨架屏；列表为空时区分「没有符合条件的用户」与「还没有用户」。

## 9. 测试与验证

后端按 TDD 推进：

- 领域层：赠送状态判定、原因与到期时间校验。
- 应用层：用内存实现的端口测试列表筛选映射、赠送与修改的分支（新赠送、修改有效赠送、撤销后再赠送）、撤销无有效赠送时报错、审计内容正确。
- PostgreSQL 适配层：集成测试覆盖列表筛选与汇总、详情聚合、赠送与撤销的事务与审计行。集成测试只在提供 `TEST_DATABASE_URL` 时运行。
- HTTP 层：未登录 401、未改密 403、参数校验 422、不存在 404、撤销冲突 409、响应结构。
- `internal/bootstrap/router_test.go` 覆盖新路由的注册与鉴权。

前端：

- `npm test`（Node 内置测试运行器）覆盖路由解析与生成、导航模型、列表筛选到查询参数的映射、日期格式化、赠送表单校验、样式规则锁。
- `npm run typecheck` 与 `npm run build` 通过。

目视检查：在 390px 与 1280px 两种视口下检查登录页、用户列表、筛选、用户详情、赠送表单、撤销对话框、抽屉菜单。

联调前提：需要可写入的开发或测试数据库来运行本地后端。在数据库就绪前，先后端后前端各自完成自动化测试；页面联调在本地后端起来后进行。

## 10. 后续子项目

按顺序单独设计，不在本设计范围内：

1. 内购会员同步（iOS 上报 StoreKit 交易，后端验签入库），使后台能区分付费会员。
2. 功能开关、用户反馈、审计日志、扩展配置按新架构逐个重做，并适配手机。
3. 冻结与解冻账号，以及统一的操作日志查看页。
