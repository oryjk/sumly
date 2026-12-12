# Sumly（记金）项目总览上下文

> 本文件为 `sumly` 单仓库（Monorepo）的单一精炼上下文入口，面向日常研发、发布交接与新会话快速对齐。各端详细编码规范见对应子目录 `AGENTS.md`，全局开发分支与推送后发布规则见根目录 [`AGENTS.md`](../AGENTS.md)。

---

## 1. 仓库结构与各端联动

- **仓库形态**：单仓库 Monorepo（仅根目录存在 `.git`，无独立子 `.git` 仓库）
- **Git 远端与分支**：`origin` = `git@github.com:oryjk/-sumly.git`，默认主干与日常开发分支均为 `main`
- **跨端契约与数据隔离**：
  - 所有客户端统一对接 `sumly_go` 提供的 `/api/v1/app/*`（响应信封 `{ code, message, data }`），接口以 [`sumly_go/docs/openapi.yaml`](../sumly_go/docs/openapi.yaml) 与 [`sumly_go/docs/holdings-cloud.md`](../sumly_go/docs/holdings-cloud.md) 为准。
  - 管理台 `sumly_admin` 对接 `sumly_go` 的 `/api/v1/admin/*`（公开远程配置下发至客户端 `/api/v1/app/config`）。
  - `sumly_go` 在共享 PostgreSQL 实例中使用**独立 schema `sumly`**，与同库其他业务隔离；生产环境运行于京东云 `sumly-backend`（公网基址 `https://oryjk.cn/sumly`，API 前缀 `/sumly/api/v1`，管理台 `/sumly/admin/`，隐私页 `/sumly/privacy`）。
  - **外部联动（禅观免登）**：`sumly_go` 校验实时原生会话后，向生产禅观后端（京东云 Nginx → `peiqian :8001`，正式页 `https://match.oryjk.cn/chanlun/`）申请 60 秒一次性票据；客户端在独立 WebView 兑换 `HttpOnly` Cookie，数据按 `sumly:<user_id>` 隔离。
  - 产品交互与视觉基准以 `sumly_ios`（`GoldTheme.swift` 深炭黑+金金融风、红涨绿跌、三方合并云同步）为准，其余客户端向其对齐。

| 子目录（相对根路径） | 技术栈 | 核心职责 | 端规范入口 | 端间联动 |
|---|---|---|---|---|
| `sumly_go/` | Go 1.26.5 + Gin + pgx + sqlc + goose（六边形架构） | 黄金行情采集/读模型、宏观/温度计数据、原生/微信认证、持仓云快照 CAS 同步、远程 Paywall 配置、埋点分析、微信订阅消息通知 | [`sumly_go/AGENTS.md`](../sumly_go/AGENTS.md) | 唯一后端真相源；独占 PostgreSQL `sumly` schema；提供 OpenAPI 契约并经 `ADMIN_STATIC_DIR` 托管 `sumly_admin` |
| `sumly_ios/` | SwiftUI + Swift 6 + SwiftData + Swift Charts + WidgetKit + StoreKit 2 + XcodeGen（iOS 17+） | 旗舰原生端（主 App `com.oryjk.sumly` + 小组件 `com.oryjk.sumly.widget`），涵盖全部核心功能、会员变现与 6 语本地化 | [`sumly_ios/AGENTS.md`](../sumly_ios/AGENTS.md) | 对接 `sumly_go` 行情/认证/持仓/远程配置/埋点/反馈；为其他端产品与视觉基准 |
| `sumly_admin/` | React 19 + TypeScript 5.8 + Vite 6 + Tailwind CSS 4 | 运营管理台：远程配置热切（禅观门禁/宏观/Pro 门禁/新用户引导 Paywall 开关）、App 预览与审计日志 | 无独立 `AGENTS.md`（遵循根目录 [`AGENTS.md`](../AGENTS.md)） | 对接 `sumly_go` 管理接口，实时控制客户端远程开关与行为 |
| `sumly_mini/` | uni-app + Vue 3 + TypeScript + Vite + `@wot-ui/ui` + Bun | 微信小程序 / H5 跨端，对齐核心行情、记账、真实保本/回收拆解、持仓云同步与微信订阅消息 | [`sumly_mini/AGENTS.md`](../sumly_mini/AGENTS.md) | 对接 `sumly_go` 微信登录/H5 开发登录/行情/持仓/订阅消息接口 |
| `sumly_android/` | Kotlin + Jetpack Compose + Material 3 + Retrofit/Gson/OkHttp（API 26+） | Android 原生端（`com.oryjk.sumly`），对齐 iOS 行为与 Go 后端契约 | [`sumly_android/AGENTS.md`](../sumly_android/AGENTS.md) | 对接 `sumly_go` OpenAPI 契约，复用相同行情/估值口径与云同步规则 |
| `articles/` | Markdown + 离线 Base64 HTML | 公众号「何止编程」《记金》系列宣发稿与 X 发文素材（第 01 篇定稿，02–06 篇待写） | [`articles/专辑说明.md`](../articles/专辑说明.md) | 不参与应用构建；在 local233 已只读挂载至本机 Nginx `http://172.16.60.233/sumly/articles/`（`.md` 自动离线渲染预览，`?raw=1` 查看源码） |

---

## 2. 已完成核心功能与当前各端版本/上线状态

### 已完成核心能力

- **双口径金价行情**：国内 Au99.99 与国际伦敦金（XAU）参考报价、多周期 K 线/分时、区间统计、开休盘状态及走势图叠加买入点与黄色保本线。
- **3 秒记账与真实保本/回收盈亏拆解**：支持克重/纯度/工费/杂费录入，自动分摊至有效含金量并拆解金价波动、工费与回收损耗；支持多账本、品牌筛选、部分卖出/赠送处置、买前情景模拟器。
- **攒金盒、陪伴日历与海报**：克重目标与 6 档里程碑、入库纪念卡、按月/按年热力图日历及分享战报海报（会员支持去角标水印）。
- **黄金温度计与宏观看板**：6 大宏观板块、黄金温度历史、美债收益率与 CFTC 持仓 3 年历史分位（纯客观参考，零投资建议）。
- **原生多方式认证与三方合并云同步**：支持游客本地独立 SwiftData 存储、显式导入、Sign in with Apple / +86 短信 / 邮箱密码登录与找回；账户隔离缓存 + 云端 CAS `revision` + 持久化 base 三方合并冲突处理 + 会话代际防串号。
- **商业化变现（StoreKit 2）与零伤害门禁**：支持年卡（含 3 天免费试用）、月卡、早鸟终身买断（Non-Consumable），落地 5 项 Pro 门禁（宏观深度看板、多账本 >1、新增持仓 >5、CSV 导出、海报去水印、多条启用提醒 >1）及新用户引导后首次 Paywall；严格遵守 Guideline 5.1.1(v)（游客免登录可购/可恢复）且老用户既有数据查看/编辑/卖出/关闭提醒永不锁定；配套 5 项 Paywall 漏斗埋点与 2 项远程开关。
- **体验与国际化**：6 语种（`zh-Hans`/`en`/`es`/`fr`/`pt`/`ja`）无重启热切换与 6 国 ASO；原生暗黑金融风桌面/锁屏小组件；全应用深炭黑灰阶去脏渐变视觉主题；应用内意见反馈中心与 App 评分引导。

### 当前各端版本与上线状态

| 端 | 当前版本 / 提交 | 状态说明 | 追踪文档 |
|---|---|---|---|
| `sumly_ios` | 线上在售 **`1.0.7`**；待审 & TestFlight 最新 **`1.0.9 (79)`**（构建源码 `bb15424`，最近发布文档提交 `5ccfe4f`） | **`1.0.9 (79)`**（含 1.0.9 商业化、小组件重做、深炭黑主题、iOS 18.0 SwiftUI 闪退根治修复）已进入 TestFlight 内部「测试」组（`VALID` / `IN_BETA_TESTING`，Build ID `a6a88d66-ece0-4c14-860a-caa93474458b`）。App Store `1.0.9` 版本（`17726968-ace4-41a9-b3dd-787d69b03583`）已通过 JWT API 换绑构建 **`79`**（`PREPARE_FOR_SUBMISSION`）；年卡 175 地区 3 天免费试用及海外 `$19.99`/国区 `¥88` 调价、新建终身买断（国区 `¥128`/美区 `$39.99`）及 6 国新版 ASO 均已就绪，待 ASC 网页端合并内购/订阅一键提审 | [`sumly_ios/docs/app-store-release-1.0.9-76.md`](../sumly_ios/docs/app-store-release-1.0.9-76.md)<br>[`sumly_ios/docs/testflight-1.0.9-79.md`](../sumly_ios/docs/testflight-1.0.9-79.md) |
| `sumly_go` & `sumly_admin` | `main` 已落地提交 `85813d0`（`sumly_admin` 包版本 `1.0.0`） | 已完成 `pro_features_gate_enabled` / `onboarding_paywall_enabled` 远程开关与 5 项 Paywall 漏斗事件白名单，`go test ./...` / `go vet ./...` / `npm run typecheck && npm run build` 全部通过，**待部署上线** | [`sumly_go/AGENTS.md`](../sumly_go/AGENTS.md) |
| `sumly_mini` | `0.1.0` | 核心功能与协议已对齐（行情/记账/拆解/云同步/订阅消息框架），待替换真实小程序 AppID 并做真机验收 | [`docs/mini-app-parity-verification.md`](./mini-app-parity-verification.md) |
| `sumly_android` | `0.1.0`（`versionCode 1`） | 已对齐 iOS `1.0.4 (54)` 核心功能（行情/宏观/独立 SQLite 持仓/小组件/Google 与邮箱登录/CAS 三方合并同步/禅观免登，81 项单测与 Lint 通过），待追平 iOS `1.0.5`–`1.0.9` 新能力、确定正式签名并做 Android 8.0 真机实测 | [`sumly_android/AGENTS.md`](../sumly_android/AGENTS.md)<br>[`sumly_android/README.md`](../sumly_android/README.md) |

---

## 3. 常用本地启动、构建、测试、发布命令与关键踩坑点

### 常用命令速查

```bash
# 1. sumly_go（需 Go 1.26.5；国内代理见 Makefile）
cd sumly_go
make run                                  # 加载 .env 本地启动 API
make migrate-up                           # 执行数据库迁移（go run ./cmd/dbmigrate）
make generate                             # 重新生成 sqlc 代码
gofmt -w . && go test ./... && go vet ./... && go build -o /tmp/sumly-go-api ./cmd/api

# 2. sumly_ios（XcodeGen 管理工程，.xcodeproj 不入库）
cd sumly_ios
python3 scripts/verify_i18n.py            # 6 语种本地化键数/格式/CJK 泄漏校验
make generate && make build               # 生成工程并编译 iPhone 17 模拟器
# 全量单测（推荐串行，避开 iOS 26.5 模拟器并行竞态）
xcodebuild -project Sumly.xcodeproj -scheme Sumly \
  -destination 'platform=iOS Simulator,name=iPhone 17' \
  -parallel-testing-enabled NO test
swift test                                # 仅跑 Auth 核心纯 Swift 单测
# 发布 TestFlight（先确保已 push origin/main！）
PATH="/usr/bin:$PATH" make upload         # 本地签名 IPA + ASC JWT API 上传

# 3. sumly_admin
cd sumly_admin
npm install && npm run dev                # 本地 Vite 开发服
npm run typecheck && npm run build        # 类型校验 + 生产构建

# 4. sumly_mini
cd sumly_mini
bun install
bun run dev:h5 / bun run dev:mp-weixin    # 本地启动 H5 / 微信小程序构建
bun run type-check && bun run build:mp-weixin && bun run build:h5

# 5. sumly_android
cd sumly_android
./gradlew :app:testDebugUnitTest :app:lintDebug :app:assembleDebug
```

### 关键实战踩坑点

1. **iOS 18.0 SwiftUI 超深修饰器链触发启动/渲染栈溢出**：单一 `View.body` 叠加 20+ 层链式 SwiftUI 修饰器会生成超长嵌套泛型符号，在 iOS 18.0 触发 `libswiftCore.dylib` `TypeDecoder::decodeMangledType` 深度递归击穿主线程 1MB 栈保护页（`EXC_BAD_ACCESS / SIGSEGV`）。**规避**：按职责拆分为独立 nominal `struct ...: View` 子视图或 `ViewModifier`，合并连续 `.onChange`/`.sensoryFeedback`，截断泛型嵌套。
2. **iOS 26.5 模拟器并行单测竞态**：默认 `make test` 并行拉起多个 clone 时偶发 SwiftData `@Query` / `UIWindow` 竞态失败。**规避**：全量回归统一加 `-parallel-testing-enabled NO` 串行运行（当前稳定 445/445 PASS）。
3. **iOS 6 语本地化严格对齐**：`LocalizationCoreTests` 强校验 6 份 `Localizable.strings` 键集合完全一致；任何增删改文案后必跑 `python3 sumly_ios/scripts/verify_i18n.py`（须 0 missing / 0 fmt_err / 0 cjk_leak）。
4. **iOS 上传链路与 ASC API 硬限制**：上传前必须先 commit + `git push origin main`；打包上传一律走 `PATH="/usr/bin:$PATH" make upload`（强制使用 `/usr/bin/python3` 以命中内置 `cryptography`，禁用 Xcode Organizer、`destination=upload`、`altool`、Transporter）。此外，Apple 公开 REST API 对**首个非消耗型内购与 App 版本合并提审**及 **ICP 备案核验**存在固有硬限制（`HTTP 409 ENTITY_ERROR.RELATIONSHIP.INVALID`），须在 ASC 网页端完成最终点击提审。
5. **`sumly_go` 数据库隔离与 macOS 打包陷阱**：后端独占 PostgreSQL `sumly` schema；PostgreSQL 集成测试只能使用显式 `TEST_DATABASE_URL`（不得回退 `DATABASE_URL` 或 TRUNCATE 共享表）；日常迁移用 `go run ./cmd/dbmigrate`；在 macOS 打包部署迁移脚本时必须加 `COPYFILE_DISABLE=1 tar ...`，防止 `._*` AppleDouble 隐藏文件导致 `goose` 解析失败。
6. **`sumly_mini` 跨端精度与小程序编译陷阱**：云端 `revision` 为 `int64`，禁止改回 `JSON.parse` + `Number()`（须保留 `holdingWire.ts` 词法扫描与手工拼装 JSON）；盈亏分值必须走整数字符串 + `BigInt` 累计舍入；运行时 Vue 组件必须直接从 `.vue` 导入，禁止经 barrel 文件二次导出（否则 `mp-weixin` 漏掉 `usingComponents` 导致白屏不渲染）；`.vue` 模板中禁止 TS 类型断言与直接调用 `uni.*`。

---

## 4. 待办事项与下一步计划

- [ ] **App Store `1.0.9 (79)` 提审与跟进**：在 App Store Connect 网页端确认 `1.0.9` 版本已绑定构建 `79`、核对勾选年卡/月卡/终身买断内购与 ICP 项后一键点击「提交以供审核」，跟进过审与上线。
- [ ] **生产部署 `sumly_go` 与 `sumly_admin`**：将 `main` 最新代码（含 `pro_features_gate_enabled` / `onboarding_paywall_enabled` 远程开关与 5 项 Paywall 漏斗事件白名单）发布至生产环境，使 1.0.9 远程开关与漏斗数据在线生效。
- [ ] **监控 1.0.9 商业化核心指标**：上线后跟踪 3 天免费试用开启率、试用转年卡留存、早鸟终身买断占比及 5 个 Paywall 触发点漏斗表现，结合远程开关迭代转化策略。
- [ ] **`sumly_mini` 上线准备**：将 `manifest.json` 的占位 `touristappid` 替换为真实微信小程序 AppID（与后端 `WECHAT_APP_ID` 一致），完成真机/UI 验收及微信订阅消息真实模板端到端联调。
- [ ] **`sumly_android` 跟进与发版准备**：补齐 iOS `1.0.5`–`1.0.9` 新增功能（会员体系、多语言等）、确定正式发布签名方案、完成 Android 8.0 真机实测，并为既有仅 Apple 登录的 iOS 老账号补齐跨端绑定入口。
- [ ] **内容宣发推进**：发布 `articles/01-cycle-companion-and-ai-craft/`（本机预览 `http://172.16.60.233/sumly/articles/`），并按规划推进第 02–06 篇。
