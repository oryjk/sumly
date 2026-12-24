# sumly_mini - AGENTS

## 项目定位

记金（sumly）微信小程序 / H5 端，技术栈 `uni-app + Vue 3 + TypeScript + Vite + @wot-ui/ui`，对接 `../sumly_go` 后端（响应 envelope 为 `{ code, message, data }`）。

## 文档入口

- 结构规范（目录职责、依赖方向、请求层与会话、页面拆分模式）：[docs/mini-architecture.md](docs/mini-architecture.md)
- 视觉规范（三层 token、布局责任、Gold 组件契约、弹框滚动锁）：[docs/mini-design-system.md](docs/mini-design-system.md)

## 常用命令

```bash
cd sumly_mini
bun install
bun run dev                                   # 等价于 dev:mp-weixin
bun run dev:mp-weixin                         # 微信开发编译
bun run dev:mp-weixin:sync                    # 自动同步远端 main 并重启微信开发编译
bun run dev:h5                                # H5 开发服务
bun run build:h5                              # H5 生产构建
bun run type-check                            # vue-tsc 类型检查
bun run check:boundaries                      # TypeScript AST import 边界检查
bun test                                      # 全量单测（含脚本与样式审计）
bun run test:mp-release                       # 发布链路回归测试
bun run test:mp-sync                          # 开发同步回归测试
MINI_REVIEW_SKIP=1 bun run build:mp-weixin    # 离线 MP 生产构建 + 组件/API 校验
bun run verify:mp-release                     # 只读校验已有构建产物
bun run mp:preview -- --desc "预览说明"        # 校验并上传已有生产产物为预览二维码
bun run mp:release -- --robot 2 --desc "说明"  # 正式发布：Git 门禁 + 登记版本 + 构建 + 上传
bun run mp:release:dev -- --desc "开发版说明"  # robot=1 日常开发版上传
```

## 审核版本号与微信小程序发布

审核版本号由 `../sumly_go` 的 `mini-review` 登记库统一分配（`mini_review_statuses` 表），**不再手动维护 `manifest.json` 的 `versionName`**。

- **唯一构建/发布入口**：`scripts/mini-release.mjs`（全部子步骤以 Bun + `--no-env-file` 执行，隔离 `.env.local` 污染）：
  1. `scripts/check-import-boundaries.mjs`（AST import 边界检查）
  2. `scripts/sync-manifest-version.mjs`（调用 `POST https://oryjk.cn/sumly/api/v1/app/mini-review/allocate`，解包 Go `{ code: 0, data: { version } }` 信封，同步写回 `src/manifest.json` 与 `src/config/generatedMiniProgramVersion.ts`）
  3. `uni build -p mp-weixin --mode production`（通过临时空目录 `SUMLY_RELEASE_ENV_DIR` 覆盖 Vite `envDir`，仅消费显式 `.env.production`）
  4. `scripts/verify-mp-component-registrations.mjs`（校验 `.wxml` 自定义组件注册及无未解析 `@babel/runtime`）
  5. `scripts/verify-mp-api-base.mjs`（独立 `vm.runInNewContext` 沙箱求值 `dist/build/mp-weixin/config/apiBase.js` 的真实导出 `API_BASE_URL === "https://oryjk.cn/sumly/api/v1/app"` 且 `API_BACKUP_BASE_URLS === []`）
  6. `scripts/mini-ci.mjs`（基于 `miniprogram-ci` 执行 `upload` / `preview`，加载 SDK 前再次校验生产 API 与 Git 门禁；若 `mp-weixin.appid` 仍为占位 `touristappid` 直接阻止上传）
- **正式上传 Git 门禁**：当前分支必须为 `main`、工作区干净、`fetch` 后本地 `HEAD == origin/main`。若新分配版本号改动了 `src/manifest.json` / `src/config/generatedMiniProgramVersion.ts`，`mp:release` 会在构建前停止，须先提交并 push 版本文件后重新执行。
- **登记库唯一权威**：最新版本仍在审核中则复用，已过审则在库内最大版本基础上 `+0.0.1`。指定版本可用 `MINI_PROGRAM_VERSION=x.y.z bun run build:mp-weixin`；纯本地离线构建用 `MINI_REVIEW_SKIP=1 bun run build:mp-weixin`（正式 `mp:release` 强制关闭 skip）。
- **审核态切换**：可通过 `bun scripts/set-review-status.mjs approved|reviewing` 或运营管理台（`sumly_admin`）切换审核状态；微信审核通过后务必标记 `is_reviewing=false`，否则后续构建将一直复用旧版本号。
- **前置配置（不入 Git）**：
  - `.env.ci.local`（参考 `.env.ci.local.example`）：配置 `MINI_REVIEW_API_KEY`。
  - `private.<appid>.key`（或 `MINI_CI_PRIVATE_KEY_PATH`）：微信公众平台代码上传私钥；`src/manifest.json` 的 `mp-weixin.appid` 必须替换为真实小程序 appid 并与 `sumly_go` 的 `WECHAT_APP_ID` 一致。

## 分层设计：pragmatic layering

采用轻量务实分层，**排除**前端 DDD / `src/domain/` 目录与 `uni.*` 二次包装：

```text
Page（src/pages/<domain>/*.vue 编排）
  ├─ composables/                    # 跨页面组合式逻辑（如 useMiniReviewStatus）
  ├─ api/                            # 原子 HTTP 调用（唯一碰后端路由的层）
  ├─ utils/                          # 请求、错误、存储、纯计算与业务模型转换（authForms、holdings/*、market/* 等）
  ├─ stores/                         # 跨页面共享状态（appSession、holdings、market、navigation 等）
  └─ components/                     # props 输入、emits 输出（跨页放 src/components/，页内放 pages/<domain>/components/）
```

### 请求层与会话约定

- **`src/utils/apiError.ts` + `src/utils/request.ts`**：错误统一为 `ApiRequestError`（`statusCode`、`networkFailed`、`body`），用 `isUnauthorizedError()` / `isNetworkUnavailableError()` 判定，禁止按错误文案猜状态；断网/超时并发失败只弹一个提示框。
- **`request.ts` 保持无状态**：不 import `sessionBridge`，不做自动 refresh、不做全局导航、不注册全局 401 回调。
- **登录态与代际保护**：统一由 `src/stores/appSession.ts` 与 `src/utils/authStorage.ts` 读写。登录是显式操作，无 token 保持游客态，手动退出标记阻止静默重登；登录/退出/换号自增代际（generation），任何异步回调与 401 刷新重试落地前必须比对代际。

### 依赖方向（机器强校验）

由 `scripts/check-import-boundaries.mjs` 强制执行：
1. 组件层（`src/components/**`、`src/pages/**/components/**`）禁止 import `src/api/**` 与 `src/utils/authStorage`；全局组件禁止依赖 `src/pages/**`。
2. 页面间禁止互引（跨页共享逻辑放 `src/utils/`，共享组件进 `src/components/`）。
3. `src/api/**` 只能依赖 `src/api/**`、`src/utils/{request,apiError,authStorage,holdingWire}`、`src/config/**`、`src/types/**`。
4. 只有 `src/utils/request.ts` 可以直接调用 `uni.request`。

### 业务与精度红线

- **云端 `revision` 是 int64**：超过 `2^53` 无法用 JS `number` 精确表示。`src/utils/holdingWire.ts` 从原始文本提取词法值并手工拼 PUT JSON，**禁止改回 `JSON.parse` + `Number()`**。
- **盈亏拆解精确对账**：分项之和必须精确等于总盈亏分。分值以十进制整数字符串保存、运算走 `BigInt`，对累计值取整而非逐项独立舍入（见 `src/utils/holdings/breakdown.ts`）；元→分换算禁止用 `value * 100`。
- **Mock 全有或全无**：新接口要么补 `src/mock/handlers.ts`，要么关闭 `VITE_USE_MOCK`；mock 不得谎报订阅消息可用或已送达。
- **底部导航**：底部导航与中央添加入口统一走 `src/stores/navigation.ts`，页面不硬编码跳转路径。
- **H5 开发登录**：「我的」页在 `#ifdef H5` 下提供开发登录（`/auth/dev/login`，需后端 `DEV_LOGIN_ENABLED=true`）；mock 模式下不渲染。
- **后端契约**：修改核心流程前核对 `../sumly_go/docs/openapi.yaml`，不要臆造字段。

## Design Token 规范

`src/styles/gold-tokens.css` 按 `primitive` → `semantic` → `component` 三层组织（由 `App.vue` 全局导入，保留 `src/uni.css` 兼容），覆盖颜色、间距、字号、行高、圆角、边框、阴影、字重八个维度（详见 [docs/mini-design-system.md](docs/mini-design-system.md)）：

- 全站「深色 + 金」主题，基准为 iOS `GoldTheme.swift`；国内涨跌习惯：**红涨（`--gold-up`）绿跌（`--gold-down`）**。
- 新页面与组件的颜色、字号、内边距、`gap`、圆角必须引用 `--gold-*` 语义/组件 token，禁止引用第一层 `--gold-primitive-*`，禁止使用 `[disabled]` 属性选择器。
- `scripts/style-token-audit.test.mjs` 随 `bun test` 自动审计；存量未迁移文件的硬编码数登记在 `LEGACY_OFF_SCALE`，**只许减不许增**。

## 跨端约束与 mp-weixin 样式陷阱

本项目同时编译 H5 和微信小程序，必须保证两端可编译可运行（**H5 显示正常不代表小程序正常**）：

- 统一使用 `uni.*` API，不直接调 `wx.*`；禁止浏览器 DOM / Web Storage API（`document.*`、`window.*`、`localStorage`、`sessionStorage`、`querySelector` 等），避免仅适用于 Web 的 `URL` / `URLSearchParams`。
- `.vue` 模板里不能写 TS 类型断言（`$event as {...}`）或直接调用 `uni.*`，统一提到 `<script setup>`。
- 微信专属能力（`uni.login` 换 code、订阅消息 `requestSubscribeMessage`、`open-type` 等）必须用 `#ifdef MP-WEIXIN` / `#ifndef MP-WEIXIN` 隔离；订阅消息授权只能由用户点击触发，且 `success` 回调必须逐模板检查 accept/reject/ban。
- **运行时 Vue 组件必须直接从 `.vue` 文件导入**（如 `@/components/GoldInput/GoldInput.vue`），禁止经 barrel 文件二次导出，防止 mp-weixin 漏掉 `usingComponents`。
- **mp-weixin 样式隔离陷阱**：
  1. 不要用 `custom-class` + 父级 scoped 样式给子组件根节点做布局，应写在父模板自己的包裹 `view` 上。
  2. flex 行容器里子组件宿主节点会收缩为内容宽，内部 `width: 100%` 撑不满；由父容器用 `flex-direction: column; align-items: stretch` 拉伸。
  3. 不要在自定义组件标签上写 `class` 期望改内部根 view 的背景/边框，应通过组件 prop 控制。

## 小程序弹框滚动锁

弹框、底部 sheet、全屏 mask 打开后需要禁止底层页面滚动时，在真正页面入口使用 `page-meta` 做页面级锁：

```vue
<page-meta :page-style="pageLockStyle" />
```

```ts
const pageScrollLocked = ref(false);
const pageLockStyle = computed(() => (pageScrollLocked.value ? "overflow: hidden;" : ""));
```

子组件不自己写 `page-meta`，通过 `emit` 通知父页面切换锁状态；mask 配合 `@touchmove.stop.prevent`，内容区使用 `@touchmove.stop`。

## 测试与验证

- 不按 TDD 开发纯前端 UI；样式/文案微调以 `bun run type-check`、构建和模拟器/人工验证为准，不机械新增测试。
- 涉及路由、接口调用、权限、数据提交、共享工具函数或关键业务状态变化时，按风险补必要行为测试。
- 提交前至少执行 `bun run type-check`、`bun run check:boundaries` 及本次涉及的 `bun test`；新增页面或组件后执行 `MINI_REVIEW_SKIP=1 bun run build:mp-weixin` 确认编译与组件注册检查通过。
