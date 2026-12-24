# sumly_mini 结构规范（mini-architecture）

本文档定义记金小程序（uni-app + Vue 3 + TypeScript + Vite + @wot-ui/ui）的**现行**结构约定：目录职责、依赖方向、请求层与会话状态、页面拆分模式及验证命令。修改代码前先读仓库根目录与本目录的 `AGENTS.md`；视觉规范见 [`mini-design-system.md`](./mini-design-system.md)。

视觉身份（深色 + 金，基准为 iOS `GoldTheme.swift`）与业务契约由本项目决定；工程架构方法（Pragmatic Layering、请求层解耦、模块级 store、统一发布入口、依赖边界机器检查）与 `football_insight_mini` / `registration_system_mini` 保持一致。

## 目录职责

```text
src/
  api/           # 按业务域封装 sumly_go HTTP 原子调用，不承载页面 UI 状态
  components/    # 跨页面通用组件（Gold* 前缀），只放 API 稳定、真正复用的展示/基础控件
  composables/   # 跨页面复用的组合式逻辑（use*，如 useMiniReviewStatus）
  config/        # 运行时与环境配置（apiBase.ts、构建时生成的 generatedMiniProgramVersion.ts）
  mock/          # VITE_USE_MOCK 开发数据（全有或全无）
  pages/         # 页面（home、holdings、user 等）；页面专属模块放各页面目录内
  static/        # 静态资源
  stores/        # 仅真实的跨页面共享状态（appSession、holdings、holdingsSync、holdingAlerts、market、navigation 等）
  styles/        # 三层 design token（gold-tokens.css，由 App.vue 全局导入；保留 uni.css 兼容）
  types/         # 后端 DTO、视图模型等共享类型
  utils/         # 请求、错误归类、存储、纯计算与领域工具（authForms、holdings/*、market/*、holdingWire、moneyCents 等）
scripts/         # 构建/发布/校验/开发同步脚本（mini-release.mjs 统一入口、边界与产物校验）
tests/           # 核心业务与会话行为单测
```

> 说明：不再使用独立的 `src/domain/` 目录；所有纯计算与领域转换函数统一归位于 `src/utils/`（如 `src/utils/authForms.ts`、`src/utils/holdings/*.ts`、`src/utils/market/*.ts`）。

## 依赖方向与 import 边界

依赖方向由 `scripts/check-import-boundaries.mjs`（TypeScript AST 静态分析）机器强制，由统一发布入口 `scripts/mini-release.mjs` 在 `build` / `upload` 时显式执行：

1. **组件层隔离**：`src/components/**`、`src/pages/**/components/**` 禁止 import `src/api/**` 与 `src/utils/authStorage`；全局组件 `src/components/**` 禁止反向依赖 `src/pages/**`。
2. **页面间不互引**：页面 A（`src/pages/<domainA>/**`）的任何文件禁止 import 页面 B（`src/pages/<domainB>/**`）的任何模块——跨页面共享逻辑放 `src/utils/`，跨页面共享组件进 `src/components/`。
3. **API 层依赖白名单**：`src/api/**` 只能依赖 `src/api/**`、`src/utils/{request,apiError,authStorage,holdingWire}`、`src/config/**`、`src/types/**`。
4. **网络出口收口**：只有 `src/utils/request.ts` 可以直接调用 `uni.request`。

文件身份判定：`src/pages.json` 注册的页面入口（同时展平主包 `pages` 与未来可能新增的 `subPackages`）以及页面目录直属的 `*.vue` 属于页面层，允许依赖 `src/api/**`；`components/` 子目录内的 `.vue` 属于展示组件。页面深层既未注册也不在 `components/` 下的 `.vue` 会直接判违规。

例外必须显式登记在脚本 `ALLOWLIST` 并注明原因与清理计划。回归测试见 `scripts/check-import-boundaries.test.ts` 与 `scripts/fixtures/import-boundaries/`。

## 请求层与会话

- **`src/utils/apiError.ts`**：统一定义 `ApiRequestError`（含 `statusCode`、`networkFailed`、`body`）、`isUnauthorizedError()`、`isNetworkUnavailableError()`，以及断网/超时并发单弹窗归一提示。禁止通过匹配错误文案猜测状态。
- **`src/utils/request.ts`**：纯 HTTP 传输与 Go `{ code, message, data }` 信封解包层。仅从 `src/utils/authStorage.ts` 读取凭据（或使用显式 token / `X-Holding-Notification-Grant`），**不依赖 `sessionBridge`**，不做自动 refresh，不做全局路由跳转，不注册全局 401 回调。
- **`src/stores/appSession.ts`**：会话消费与代际保护唯一权威。
  - **显式登录**：无 token 时保持游客态，启动时不自动登录；手动退出标记阻止静默重登。
  - **代际（generation）防串号**：登录、退出、换号都会自增代际；任何异步回调、401 刷新重试在落地前必须比对代际，过期响应不得复活会话、清掉新凭据或改写其它账户缓存。
  - **401 刷新重试**：由 `appSession` 统一封装（如 `performAuthorized` / `requestAuthorized`），在消费侧完成一次刷新并重试，请求层保持无状态。
- **审核态管理**：`src/api/miniReview.ts` + `src/composables/useMiniReviewStatus.ts` 对接 `sumly_go` 的 `/mini-review/*` 接口；版本号来自构建时生成的 `src/config/generatedMiniProgramVersion.ts`。

## 关键数据与精度约定

- **云端 `revision` 为 int64**：超过 `2^53` 的值无法用 JS `number` 精确表示。`src/utils/holdingWire.ts` 通过结构扫描从原始文本提取词法值，PUT 同样手工拼装 JSON，**禁止改回 `JSON.parse` + `Number()`**。
- **盈亏拆解精确对账**：分项之和必须精确等于总盈亏分。分值以十进制整数字符串保存、运算走 `BigInt`，对累计值取整而非逐项独立舍入（见 `src/utils/holdings/breakdown.ts` 和 `src/utils/moneyCents.ts`）；元→分换算禁止使用 `value * 100`。
- **Mock 全有或全无**：开启 `VITE_USE_MOCK=true` 时，新接口必须同步补充 `src/mock/handlers.ts`；mock 不得谎报成功（订阅消息能力固定报不可用，发送结果不声称已送达）。

## 页面拆分模式（优先结构）

```text
src/pages/<domain>/
  index.vue                 # 页面编排：生命周期、加载状态、导航、事件 wiring、Toast/Confirm
  helpers.ts                # 可选：本页面纯函数与视图模型转换
  use<Domain>Page.ts        # 可选：较重的页面级状态与动作编排 composable
  components/               # 页面局部展示组件（props 输入、emits 输出）
```

职责边界：
- 页面 `index.vue` 只承担编排，不要往大页面堆模板和散落请求。
- 子组件通过 `props` 接收数据、`emits` 发出意图，禁止直接调用业务 API 或直接操作认证存储。
- 单个 `.vue` 文件超过约 **600 行**（由 `scripts/style-token-audit.test.mjs` 守护）应主动评估拆分；超过约 **1000 行**必须按「页面编排 / 局部组件 / helpers」小步拆分。
- 运行时 Vue 组件必须直接从 `.vue` 文件导入，不经 barrel 文件二次导出（避免 mp-weixin 漏掉 `usingComponents`）。

## 验证命令

```bash
cd sumly_mini
bun test                                     # 全量单测 + 脚本/审计单测
bun run type-check                           # vue-tsc 类型检查
bun run check:boundaries                     # AST import 边界检查
MINI_REVIEW_SKIP=1 bun run build:mp-weixin   # 离线 MP 生产构建 + 组件/API 校验
bun run verify:mp-release                    # 只读校验已有构建产物
bun run test:mp-release                      # 发布链路回归测试
bun run test:mp-sync                         # 开发同步脚本回归测试
bun run build:h5                             # H5 构建
```

正式发布链路（Git 门禁、审核版本登记、生产构建、组件注册与 API 地址校验、`miniprogram-ci` 上传）统一走 `scripts/mini-release.mjs`，详见 `AGENTS.md`。
