# Sumly（记金）项目总览上下文

> 本文件为 `sumly` 单仓库（Monorepo）的单一精炼上下文快照与索引，面向日常研发、发布交接与新会话快速对齐。各端编码规范见对应子目录 `AGENTS.md`，全局分支/发布/公共指标边界、前后端实测约束与兼容清理见根目录 [`AGENTS.md`](../AGENTS.md) 与 [`docs/compatibility.md`](./compatibility.md)。

---

## 1. 仓库结构与各端联动

- **仓库形态**：单仓库 Monorepo（仅根目录存在 `.git`），默认开发与推送主干为 `main`（`origin` = `git@github.com:oryjk/sumly.git`）；已接入 GitHub Actions CI（[`.github/workflows/ci.yml`](../.github/workflows/ci.yml)：Go + PG 16 集成测试、Admin 测试构建、Mini-Program 边界/单测/构建、macOS iOS i18n 校验）。
- **跨端契约与计算边界**：
  - 所有客户端统一对接 `sumly_go` 提供的 `/api/v1/app/*`（信封 `{ code, message, data }`），接口契约以 [`sumly_go/docs/openapi.yaml`](../sumly_go/docs/openapi.yaml)（由 `openapi_test.go` 自动校验 `router.Routes()` 全路由覆盖）与 [`sumly_go/docs/holdings-cloud.md`](../sumly_go/docs/holdings-cloud.md) 为准。
  - **管理台接口**：`sumly_admin` 对接 `sumly_go` 的 `/api/v1/admin/*`（同一信封，写操作全链路 fail-closed 强校验已改密并同事务记入 `admin_operation_logs`）；会员赠送规则见 [`sumly_go/docs/membership-grants.md`](../sumly_go/docs/membership-grants.md)。
  - **公共指标后端统一**：行情、人民币盘口（`quote.display`）、沪伦价差、日线技术指标（MA/BOLL/MACD/RSI/KDJ 及近 20 日箱体震荡/单边趋势识别 `regime`）、宏观全景顺风分位、贵金属动量、长期宏观正交五支柱、美债分档与黄金课堂 Markdown 科普内容均由 `sumly_go` 统一提供，iOS 主应用与小组件消费同一契约，缺数明确占位不补算。
  - **数据库与部署**：`sumly_go` 生产独占共享 PostgreSQL 的 `sumly` schema，部署于 `peiqian`（`/data/sumly/current`，关闭 `ADMIN_STATIC_DIR`）；公网经 `jd` 仅暴露 `https://oryjk.cn/sumly` 下的 App 接口与隐私页（`/sumly/privacy`），`/sumly/admin` 与 `/sumly/api/v1/admin` 在公网返回 `404`。**运营管理台 `sumly_admin` 不对外暴露，仅部署于内网 `local233`**（入口 `http://172.16.60.233/sumly/admin/`，静态产物位于 `~/.local/share/betalpha-admin-downloads/sumly/admin/`，`/sumly/api/v1/admin/` 经 `sumly-peiqian-api-tunnel.service` 本地 `18190` 端口转发至 `peiqian` 生产后端与生产数据库）。**测试与本地联调库**统一使用 `local233`（`172.16.60.233:5432`）的 `registration-system-go-postgres` 中独立数据库 `sumly_test`（严禁在本机安装/启动 PostgreSQL）。
  - **外部联动（禅观免登）**：`sumly_go` 校验实时原生会话后向禅观后端申请 60s 一次性票据，客户端在独立 WebView 兑换 `HttpOnly` Cookie，数据按 `sumly:<user_id>` 隔离。
  - 产品交互与视觉基准以 `sumly_ios`（`GoldTheme.swift` 深炭黑+金金融风、红涨绿跌、三方合并云同步）为准。

| 子目录 | 技术栈 | 核心职责 | 端规范入口 |
|---|---|---|---|
| `sumly_go/` | Go 1.26.5 + Gin + pgx + sqlc + goose（六边形架构） | 双源容灾行情（新浪主/集金号+Yahoo FX 实时备、集金号主/东财分时备、5% 跳变护栏、飞书冷却告警、可配 COMEX 连续合约 `GC=F`）、日线技术指标与近 20 日市场走势形态识别（ADX14 + ER20 + 箱体破箱）、黄金课堂 Markdown 内容下发（`/api/v1/app/knowledge/articles`，中/英双语 + ETag/304）、黄金温度与 47 项宏观指标（PIT 架构）、原生/微信认证、客观客户端渠道记录（`X-App-Channel`）、账号赠送权益、持仓云同步 CAS、远程配置、IP 限流、埋点与订阅消息；管理端提供用户管理、会员赠送、行情健康总览（`/admin/data/market-status`）、宏观元数据/立即同步（`/admin/macro/sync-now`）与手工维护接口 | [`sumly_go/AGENTS.md`](../sumly_go/AGENTS.md) |
| `sumly_ios/` | SwiftUI + Swift 6 + SwiftData + Swift Charts + WidgetKit + StoreKit 2 + XcodeGen（iOS 17+） | 旗舰原生端（主 App `com.oryjk.sumly` + 小组件 `com.oryjk.sumly.widget`），6 语界面本地化（2,236 键，`L10n` 线程安全缓存；长篇科普内容收敛为中/英双语）、原生零依赖 Markdown 渲染器（`SumlyMarkdownView`）、全 App 适老化字号（支持 Dynamic Type）、统一 `AuthSession.performAuthorized` 401 重试、`quote.display` 盘口收口、`X-App-Channel` 构建渠道上报与 Xcode Cloud 自动归档分发 | [`sumly_ios/AGENTS.md`](../sumly_ios/AGENTS.md) |
| `sumly_admin/` | React 19 + TypeScript 5.8 + Vite 6 + Tailwind CSS 4 | 运营管理台：管理员登录（含 `apiBase` 显式校验防静默回退生产）、用户管理（真实口径 4 指标卡/分类备注/记账深度/渠道/冻结解冻/会员赠送）与「数据管理」模块（`/data`，默认异常优先总览 + 行情数据 + 47 项宏观中文/滞后看板 + 手工维护 + 立即同步宏观）；`apiClient` 支持 `AbortSignal` 透传 | [`sumly_admin/AGENTS.md`](../sumly_admin/AGENTS.md) |
| `sumly_mini/` | uni-app + Vue 3 + TypeScript + Vite + `@wot-ui/ui` + Bun | 微信小程序 / H5 端：已全面对齐 iOS 1.0.11 核心功能（4-Tab + 3 普通分包 `pages/macro`、`pages/knowledge`、`pages/feedback`、行情盘口/沪伦价差/日线指标与箱体/持仓叠加、黄金温度计与宏观看板/COT、安全 Markdown 黄金课堂、攒金盒/洞察/日历海报、暗黑金名片/赠送权益/`mini-review` 审核态显隐/意见反馈）与 Pragmatic Layering / 三层 Token / AST 边界门禁 | [`sumly_mini/AGENTS.md`](../sumly_mini/AGENTS.md) |
| `sumly_android/` | Kotlin + Jetpack Compose + Material 3 + Retrofit/OkHttp（API 26+） | **已停止开发（冻结）**；历史 Android 原生端源码保留参考 | [`sumly_android/AGENTS.md`](../sumly_android/AGENTS.md) |
| `articles/` | Markdown + 离线 Base64 HTML | 公众号「何止编程」《记金》系列宣发稿（第 01 篇定稿，02–06 篇待写）；local233 Nginx 预览 `http://172.16.60.233/sumly/articles/` | [`articles/专辑说明.md`](../articles/专辑说明.md) |

---

## 2. 核心能力与各端当前版本/上线状态

### 已落地核心能力

- **高可用行情与日线技术分析**：国内 Au99.99 / 国际伦敦金双口径、双源自动切换与跳变护栏、服务端统一 `quote.display` 人民币盘口与沪伦价差、历史走势日线指标（MA/BOLL、MACD/RSI/KDJ）、近 20 日箱体震荡与单边趋势识别（主图箱体虚线带 + KDJ/RSI 语境徽章）、极简箭头极值标注（`←高/低→`）及本机画线编辑。
- **黄金课堂（后端 Markdown + 原生渲染）**：13 篇科普卡片由后端按中/英双语下发 Markdown（无圆圈序号、短段列表排布、ETag/304），iOS 通过零依赖 `SumlyMarkdownView` 渲染并支持离线内置兜底、按语言磁盘缓存与后台静默刷新，图表 `?` 弹窗保留实时金价动态举例与当前分档高亮。
- **3 秒记账、攒金盒与云同步**：克重/纯度/工费/杂费分摊与回收盈亏拆解、多账本、情景模拟、攒金盒与陪伴日历海报；游客独立 SwiftData 存储 + Apple/+86 短信/邮箱原生登录 + 云端 CAS 三方合并同步（读路径无锁、写路径 `FOR UPDATE`）。
- **会员变现与账号赠送权益**：StoreKit 2（年卡 3 天试用、月卡、早鸟终身买断）与 5 项 Pro 门禁（遵守 Guideline 5.1.1(v)）；支持数据库级独立永久/限时账号赠送权益，登录/前台刷新/退出自动合并。
- **黄金温度计与宏观看板（PIT 升级版）**：短期五维温度 + 长期宏观正交五支柱 + 宏观全景五板块 + 全 47 项指标健康监控与央行净购金后台免发版维护。

### 各端当前版本与上线状态

| 端 | 当前版本 / 提交 | 状态说明 | 追踪文档 |
|---|---|---|---|
| `sumly_ios` | 线上在售 **`1.0.11 (97)`**（`READY_FOR_SALE`；3 个内购/订阅全部 `APPROVED`）；App Store 审核中 **`1.0.12 (99)`**（`WAITING_FOR_REVIEW`，`2026-12-26` 提交并全量更换 12 张新黑金商店图，审核单 `50ae4545-00a9-4416-9195-4d82bcbb330d`，绑定 `main` `ba45789` / Build ID `088e7641-d82f-4e32-a2f3-e4588b365f06`）；TestFlight 内部「测试」组同步最新 **`1.0.12 (99)`**（`VALID / IN_BETA_TESTING`） | 已完成精简黑金视觉升级与悬浮双体底栏重构、行情首页默认分时视图、持有/攒金盒/日历/记一笔（默认金条）界面简化与 12 张 iPhone/iPad 新商店图焕新（6 语 2,285 键、Swift Package 39/39、iPhone 17 模拟器 501/501、Xcode Cloud `#99` 全绿） | [`sumly_ios/docs/app-store-release-1.0.12-99.md`](../sumly_ios/docs/app-store-release-1.0.12-99.md)<br>[`sumly_ios/docs/app-store-release-1.0.11-97.md`](../sumly_ios/docs/app-store-release-1.0.11-97.md) |
| `sumly_go` | 生产运行 **`6071c93`**（`/data/sumly/releases/20261220-6071c93`，生产迁移 `00020`；仓库已新增迁移 `00021` `minireview` 待部署） | 已上线近 20 日走势形态识别、黄金课堂 Markdown 下发接口、CFTC COT、商业化开关、`admin_operation_logs`（`00019`）、`admin_user_profiles` + `user_client_channels`（`00020`）、用户运营、双源容灾+飞书告警、管理端行情健康与宏观维护及 OpenAPI 全路由守卫；仓库已补齐 `minireview` 模块（`00021_mini_review.sql` + 6 路由：审核态查询、CI 版本号登记、白名单切换与管理端维护）；已关闭 `ADMIN_STATIC_DIR`，`jd` 公网网关已阻断管理路由 | [`sumly_go/AGENTS.md`](../sumly_go/AGENTS.md)<br>[`docs/compatibility.md`](./compatibility.md) |
| `sumly_admin` | `1.0.0`（已部署 **`65587be`** 至内网 `local233`） | 仅内网运行于 `http://172.16.60.233/sumly/admin/`（经 `18190` 隧道对接 `peiqian` 生产后端与生产库）；已完成登录、用户管理升级与「数据管理」模块（`/data`，默认异常优先总览 + 行情 9 链路 + 47 项宏观滞后看板 + 央行净购金维护 + 立即同步宏观，145/145 单测全绿，实盘只读载荷联调通过）；功能开关、审计日志查看、扩展配置、用户反馈待续做 | [`sumly_admin/AGENTS.md`](../sumly_admin/AGENTS.md) |
| `sumly_mini` | `0.1.0`（核心功能全对齐 iOS 1.0.11） | 已完成行情首页（`quote.display`/沪伦价差/MA·BOLL·MACD·RSI·KDJ/20日箱体/持仓叠加）、宏观看板与 COT 分包、零 DOM Markdown 黄金课堂分包、攒金盒/洞察/独立日历 Tab 含海报、暗黑金账户名片/赠送权益/`mini-review` 审核态显隐与意见反馈分包（`type-check`/AST 边界/`610/610` 单测/`mp-weixin` 主包 1.31 MB + 3 分包 416 KB/`H5` 构建与生产公开 API 联调全绿）；`manifest.json` 仍为占位 `touristappid`，待配真 AppID、部署 `00021` 与微信真机走查 | [`sumly_mini/AGENTS.md`](../sumly_mini/AGENTS.md) |
| `sumly_android` | `0.1.0`（已停止开发） | 已冻结停更，仅保留源码参考；日常迭代与兼容退出不联动 | [`sumly_android/AGENTS.md`](../sumly_android/AGENTS.md) |

---

## 3. 常用命令与长期架构踩坑点

```bash
# sumly_go（Go 1.26.5；迁移用 ./cmd/dbmigrate）
cd sumly_go && make generate && gofmt -w . && go test -race ./... && go vet ./... && go build -o /tmp/sumly-go-api ./cmd/api

# sumly_ios（统一在 ssh macair ~/projects/sumly 执行；XcodeGen 产物随改随入库供 Xcode Cloud 使用）
cd sumly_ios && python3 scripts/verify_i18n.py && /opt/homebrew/bin/xcodegen generate && swift test
xcodebuild -project Sumly.xcodeproj -scheme Sumly -destination 'platform=iOS Simulator,name=iPhone 17' -parallel-testing-enabled NO test
xcodebuild -project Sumly.xcodeproj -scheme Sumly -configuration Cloud -destination 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO build

# sumly_admin
cd sumly_admin && npm test && npm run typecheck && npm run build

# sumly_mini
cd sumly_mini && bun run type-check && bun run check:boundaries && bun test && MINI_REVIEW_SKIP=1 bun run build:mp-weixin && bun run verify:mp-release && bun run build:h5
```

### 长期生效踩坑点

1. **iOS 编译验证、导航与发布红线**：
   - 本地编译/测试统一走 `ssh macair`（Apple Silicon + Xcode 26.6 + 不盒盖休眠，复用单份 `~/projects/sumly`，严禁重复克隆源码，保留未追踪的 `.workbuddy/` 与 `error.log`）；`macdesk` 为老 Xcode 15.2 不兼容 Swift 6。
   - `main` 上 iOS 变更自动触发 Xcode Cloud `Sumly / Default`；推送前除模拟器全量串行单测（`-parallel-testing-enabled NO`）外，必跑 `Cloud` Release 预检（防 ViewBuilder 字符串 `+` 拼接导致 Release 类型检查超时）；云端归档后必核实内部「测试」组是否实际包含新构建。
   - **SwiftUI 导航红线**：多层 push 或弹窗内复用列表一律使用直接目标 `NavigationLink { Destination } label: { ... }`，禁止在 `.navigationDestination(isPresented:)` 推入的子页里混用 `NavigationLink(value:)` + `.navigationDestination(for:)`（会静默触发黄色感叹号占位页）；改动导航/弹窗须走通真实点击链路。
   - **语种与文案策略**：新增长篇科普/专栏内容收敛为 **`zh-Hans` + `en`** 双语（其余语言回退 `en`），正文禁用 `①`/`②` 圆圈序号；改动 UI `L10n` key 必跑 `verify_i18n.py`（避开英文 `%` + 空格 + printf 字母误判）。
2. **Go 数据库与生产配置红线**：生产独占 `sumly` schema；**严禁在本机安装或启动临时 PostgreSQL**，PG 集成测试与本地联调统一使用 `local233`（`172.16.60.233:5432`）上的独立 `sumly_test` 库并通过显式 `TEST_DATABASE_URL` 传入；根 `.gitignore` 忽略 `data/`，新增 `//go:embed data/*` 种子目录必加 `!路径/data/` 白名单；管理台不对外暴露（`peiqian` 不配置 `ADMIN_STATIC_DIR`，`jd` 公网网关阻断 `/sumly/admin` 与 `/sumly/api/v1/admin`，仅由 `local233` 内网网关托管）；macOS 打包迁移脚本加 `COPYFILE_DISABLE=1 tar ...` 防 `._*`；`peiqian` 的 `/data/sumly/.env` 含未加引号的 `&`，勿直接 shell `source`；`APP_ENV=production`（或缺省）严禁开 `DEV_LOGIN_ENABLED=true`；东财实时 `push2.eastmoney.com` 易 WAF 断连，实时备源走集金号 + Yahoo FX，`push2his.eastmoney.com` 仅用于分时备源，均须列入 `NO_PROXY`。
3. **宏观数据 PIT 与架构红线**：低频与 COT 必须按官方发布日回算；`MacroQuery` / `Reader` 与 `Writer` / `ManualStore` 严格读写分离（受 `architecture_test.go` 双向守护）；新增路由必须同步更新 `docs/openapi.yaml`（受 `openapi_test.go` 守护）。
4. **前后端联动与外部源改动必实测**：涉及跨端契约或外部数据源的改动，汇报前必跑真实外网冒烟 + 后端真实 JSON 喂前端守卫联调，并显式声明未覆盖项。

---

## 4. 近期活跃待办

- [ ] **部署 `sumly_go` `00021`（`minireview`）& `sumly_mini` 真机验收上线**：将 `00021` 迁移与新镜像部署至 `peiqian`，替换 `sumly_mini` `manifest.json` 真实 AppID 并完成微信开发者工具/真机走查与提审。
- [ ] **跟进 `1.0.12 (99)` 审核上线 & App Group 拍板**：`1.0.11 (97)` 已正式上架，当前跟进 `1.0.12 (99)` 审核单 `50ae4545-00a9-4416-9195-4d82bcbb330d` 过审；后续确认是否开通 App Group（开通则接入 `WidgetSnapshotBridge`，否则清理空桥）。
- [ ] **管理台续做剩余 4 页 & `1.0.13` 兼容复查**：按新架构重做功能开关、审计日志、扩展配置、用户反馈，并在准备 `1.0.13` 时复查 [`docs/compatibility.md`](./compatibility.md)。
- [ ] **P2 渐进重构 & 内容宣发**：择机推进 iOS `SumlyHTTPClient`/大文件拆分、Go 拆分 `appconfig` 鉴权与 `temperature.go`、Admin 拆分 `App.tsx`，以及公众号《记金》系列宣发。
