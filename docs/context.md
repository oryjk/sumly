# Sumly（记金）项目总览上下文

> 本文件为 `sumly` 单仓库（Monorepo）的单一精炼上下文快照与索引，面向日常研发、发布交接与新会话快速对齐。各端编码规范见对应子目录 `AGENTS.md`，全局分支/发布/公共指标边界、前后端实测约束与兼容清理见根目录 [`AGENTS.md`](../AGENTS.md) 与 [`docs/compatibility.md`](./compatibility.md)。

---

## 1. 仓库结构与各端联动

- **仓库形态**：单仓库 Monorepo（仅根目录存在 `.git`），默认开发与推送主干为 `main`（`origin` = `git@github.com:oryjk/sumly.git`）；已接入 GitHub Actions CI（[`.github/workflows/ci.yml`](../.github/workflows/ci.yml)：Go + PG 16 集成测试、Admin 测试构建、macOS iOS i18n 校验）。
- **跨端契约与计算边界**：
  - 所有客户端统一对接 `sumly_go` 提供的 `/api/v1/app/*`（信封 `{ code, message, data }`），接口契约以 [`sumly_go/docs/openapi.yaml`](../sumly_go/docs/openapi.yaml)（由 `openapi_test.go` 自动校验 `router.Routes()` 全路由覆盖）与 [`sumly_go/docs/holdings-cloud.md`](../sumly_go/docs/holdings-cloud.md) 为准。
  - **管理台接口**：`sumly_admin` 对接 `sumly_go` 的 `/api/v1/admin/*`（同一信封，写操作全链路 fail-closed 强校验已改密并同事务记入 `admin_operation_logs`）；会员赠送规则见 [`sumly_go/docs/membership-grants.md`](../sumly_go/docs/membership-grants.md)。
  - **公共指标后端统一**：行情、人民币盘口（`quote.display`）、沪伦价差、日线技术指标（MA/BOLL/MACD/RSI/KDJ）、宏观全景顺风分位、贵金属动量、长期宏观正交五支柱与美债分档均由 `sumly_go` 统一计算，iOS 主应用与小组件消费同一契约，缺数明确占位不补算。
  - **数据库与部署**：`sumly_go` 生产独占共享 PostgreSQL 的 `sumly` schema，部署于 `peiqian`（`/data/sumly/current`，关闭 `ADMIN_STATIC_DIR`）；公网经 `jd` 仅暴露 `https://oryjk.cn/sumly` 下的 App 接口与隐私页（`/sumly/privacy`），`/sumly/admin` 与 `/sumly/api/v1/admin` 在公网返回 `404`。**运营管理台 `sumly_admin` 不对外暴露，仅部署于内网 `local233`**（入口 `http://172.16.60.233/sumly/admin/`，静态产物位于 `~/.local/share/betalpha-admin-downloads/sumly/admin/`，`/sumly/api/v1/admin/` 经 `sumly-peiqian-api-tunnel.service` 本地 `18190` 端口转发至 `peiqian` 生产后端与生产数据库）。**测试与本地联调库**统一使用 `local233`（`172.16.60.233:5432`）的 `registration-system-go-postgres` 中独立数据库 `sumly_test`（严禁在本机安装/启动 PostgreSQL）。
  - **外部联动（禅观免登）**：`sumly_go` 校验实时原生会话后向禅观后端申请 60s 一次性票据，客户端在独立 WebView 兑换 `HttpOnly` Cookie，数据按 `sumly:<user_id>` 隔离。
  - 产品交互与视觉基准以 `sumly_ios`（`GoldTheme.swift` 深炭黑+金金融风、红涨绿跌、三方合并云同步）为准。

| 子目录 | 技术栈 | 核心职责 | 端规范入口 |
|---|---|---|---|
| `sumly_go/` | Go 1.26.5 + Gin + pgx + sqlc + goose（六边形架构） | 双源容灾行情（新浪主/集金号+Yahoo FX 实时备、集金号主/东财分时备、5% 跳变护栏、飞书冷却告警、可配 COMEX 连续合约 `GC=F`）、黄金温度与 47 项宏观指标（PIT 架构）、原生/微信认证、客观客户端渠道记录（`X-App-Channel`）、账号赠送权益、持仓云同步 CAS、远程配置、IP 限流、埋点与订阅消息；管理端提供用户管理、会员赠送、行情健康总览（`/admin/data/market-status`）、宏观元数据/立即同步（`/admin/macro/sync-now`）与手工维护接口 | [`sumly_go/AGENTS.md`](../sumly_go/AGENTS.md) |
| `sumly_ios/` | SwiftUI + Swift 6 + SwiftData + Swift Charts + WidgetKit + StoreKit 2 + XcodeGen（iOS 17+） | 旗舰原生端（主 App `com.oryjk.sumly` + 小组件 `com.oryjk.sumly.widget`），6 语本地化（1,965 键，`L10n` 线程安全缓存）、统一 `AuthSession.performAuthorized` 401 重试、`quote.display` 盘口收口、`X-App-Channel` 构建渠道上报与 Xcode Cloud 自动归档分发 | [`sumly_ios/AGENTS.md`](../sumly_ios/AGENTS.md) |
| `sumly_admin/` | React 19 + TypeScript 5.8 + Vite 6 + Tailwind CSS 4 | 运营管理台：管理员登录（含 `apiBase` 显式校验防静默回退生产）、用户管理（真实口径 4 指标卡/分类备注/记账深度/渠道/冻结解冻/会员赠送）与「数据管理」模块（`/data`，默认异常优先总览 + 行情数据 + 47 项宏观中文/滞后看板 + 手工维护 + 立即同步宏观）；`apiClient` 支持 `AbortSignal` 透传 | [`sumly_admin/AGENTS.md`](../sumly_admin/AGENTS.md) |
| `sumly_mini/` | uni-app + Vue 3 + TypeScript + Vite + `@wot-ui/ui` + Bun | **已停止开发（冻结）**；历史微信小程序 / H5 跨端源码保留参考 | [`sumly_mini/AGENTS.md`](../sumly_mini/AGENTS.md) |
| `sumly_android/` | Kotlin + Jetpack Compose + Material 3 + Retrofit/OkHttp（API 26+） | **已停止开发（冻结）**；历史 Android 原生端源码保留参考 | [`sumly_android/AGENTS.md`](../sumly_android/AGENTS.md) |
| `articles/` | Markdown + 离线 Base64 HTML | 公众号「何止编程」《记金》系列宣发稿（第 01 篇定稿，02–06 篇待写）；local233 Nginx 预览 `http://172.16.60.233/sumly/articles/` | [`articles/专辑说明.md`](../articles/专辑说明.md) |

---

## 2. 核心能力与各端当前版本/上线状态

### 已落地核心能力

- **高可用行情与日线技术分析**：国内 Au99.99 / 国际伦敦金双口径、双源自动切换与跳变护栏、服务端统一 `quote.display` 人民币盘口与沪伦价差、历史走势可选日线指标（MA/BOLL、MACD/RSI/KDJ）及本机画线编辑。
- **3 秒记账、攒金盒与云同步**：克重/纯度/工费/杂费分摊与回收盈亏拆解、多账本、情景模拟、攒金盒与陪伴日历海报；游客独立 SwiftData 存储 + Apple/+86 短信/邮箱原生登录 + 云端 CAS 三方合并同步（读路径无锁、写路径 `FOR UPDATE`）。
- **会员变现与账号赠送权益**：StoreKit 2（年卡 3 天试用、月卡、早鸟终身买断）与 5 项 Pro 门禁（遵守 Guideline 5.1.1(v)）；支持数据库级独立永久/限时账号赠送权益，登录/前台刷新/退出自动合并。
- **黄金温度计与宏观看板（PIT 升级版）**：短期五维温度 + 长期宏观正交五支柱 + 宏观全景五板块 + 全 47 项指标健康监控与央行净购金后台免发版维护。

### 各端当前版本与上线状态

| 端 | 当前版本 / 提交 | 状态说明 | 追踪文档 |
|---|---|---|---|
| `sumly_ios` | 线上在售 **`1.0.9 (79)`**；App Store 待重提 **`1.0.10 (88)`**（`PREPARE_FOR_SUBMISSION`，已换绑 `main` `e4922f2` / Build ID `955a0419-4f11-4841-8a3b-8ae0aebd6684`，补齐 6 语 EULA 链接）；TestFlight 内部「测试」组最新 **`1.0.10 (88)`**（`VALID / IN_BETA_TESTING`） | 已包含「黄金课堂」搜索学习中心（12 篇科普卡、关键字搜索、热搜与 5 分类；首页独立卡片入口零遮挡）、P0 图表问号科普联动（CFTC COT 去对数栏 + 沪伦价差/技术指标/10Y 实际利率动态举例）、`X-App-Channel` 上报与 P0/P1 修复（6 语 2,186 键、Swift Package 39/39、iPhone 17 串行 468/468 全绿） | [`sumly_ios/docs/app-store-release-1.0.10-84.md`](../sumly_ios/docs/app-store-release-1.0.10-84.md)<br>[`sumly_ios/docs/testflight-1.0.10-84.md`](../sumly_ios/docs/testflight-1.0.10-84.md) |
| `sumly_go` | 生产运行 **`68a14d4`**（`/data/sumly/releases/20261219-68a14d4`，迁移已至 `00020`） | 已上线 CFTC COT 周度变化/折合公吨/3年历史分位拥挤度 `summary`、商业化开关、`admin_operation_logs`（`00019`）、`admin_user_profiles` + `user_client_channels`（`00020`）、用户运营接口、双源容灾+飞书告警、管理端行情健康与宏观维护、P0 安全加固及 OpenAPI 全路由守卫；已关闭 `ADMIN_STATIC_DIR`，`jd` 公网网关已阻断 `/sumly/admin` 与 `/sumly/api/v1/admin` | [`sumly_go/AGENTS.md`](../sumly_go/AGENTS.md)<br>[`docs/compatibility.md`](./compatibility.md) |
| `sumly_admin` | `1.0.0`（已部署 **`65587be`** 至内网 `local233`） | 仅内网运行于 `http://172.16.60.233/sumly/admin/`（经 `18190` 隧道对接 `peiqian` 生产后端与生产库）；已完成登录、用户管理升级与「数据管理」模块（`/data`，默认异常优先总览 + 行情 9 链路 + 47 项宏观滞后看板 + 央行净购金维护 + 立即同步宏观，145/145 单测全绿，实盘只读载荷联调通过）；功能开关、审计日志查看、扩展配置、用户反馈待续做 | [`sumly_admin/AGENTS.md`](../sumly_admin/AGENTS.md) |
| `sumly_mini` / `sumly_android` | `0.1.0`（已停止开发） | 已冻结停更，仅保留源码参考；日常迭代与兼容退出不联动 | [`sumly_mini/AGENTS.md`](../sumly_mini/AGENTS.md) / [`sumly_android/AGENTS.md`](../sumly_android/AGENTS.md) |

---

## 3. 常用命令与长期架构踩坑点

```bash
# sumly_go（Go 1.26.5；迁移用 ./cmd/dbmigrate）
cd sumly_go && make generate && gofmt -w . && go test -race ./... && go vet ./... && go build -o /tmp/sumly-go-api ./cmd/api

# sumly_ios（XcodeGen 管理工程，Sumly.xcodeproj 与共享 Sumly.xcscheme 须随改随入库供 Xcode Cloud 使用）
cd sumly_ios && python3 scripts/verify_i18n.py && make generate && make build && swift test
xcodebuild -project Sumly.xcodeproj -scheme Sumly -destination 'platform=iOS Simulator,name=iPhone 17' -parallel-testing-enabled NO test

# sumly_admin
cd sumly_admin && npm test && npm run typecheck && npm run build
```

### 长期生效踩坑点

1. **iOS 发布首选 Xcode Cloud**：`main` 上 iOS 代码变更自动触发 `Sumly / Default` 归档，推送后先查 GitHub check-runs 与 Apple `ciBuildRuns` 避免重复触发；**云端归档后仍须核实内部「测试」组是否实际包含新构建**。全量模拟器测试加 `-parallel-testing-enabled NO`；改文案必跑 `verify_i18n.py`。
2. **Go 数据库与生产配置红线**：生产独占 `sumly` schema；**严禁在本机安装或启动临时 PostgreSQL**，PG 集成测试与本地联调统一使用 `local233`（`172.16.60.233:5432`）上的独立 `sumly_test` 库并通过显式 `TEST_DATABASE_URL` 传入；管理台不对外暴露（`peiqian` 不配置 `ADMIN_STATIC_DIR`，`jd` 公网网关阻断 `/sumly/admin` 与 `/sumly/api/v1/admin`，仅由 `local233` 内网网关托管）；macOS 打包迁移脚本加 `COPYFILE_DISABLE=1 tar ...` 防 `._*`；`peiqian` 的 `/data/sumly/.env` 含未加引号的 `&`，勿直接 shell `source`；`APP_ENV=production`（或缺省）严禁开 `DEV_LOGIN_ENABLED=true`；东财实时 `push2.eastmoney.com` 易 WAF 断连，实时备源走集金号 + Yahoo FX，`push2his.eastmoney.com` 仅用于分时备源，均须列入 `NO_PROXY`。
3. **宏观数据 PIT 与架构红线**：低频与 COT 必须按官方发布日回算；`MacroQuery` / `Reader` 与 `Writer` / `ManualStore` 严格读写分离（受 `architecture_test.go` 双向守护）；新增路由必须同步更新 `docs/openapi.yaml`（受 `openapi_test.go` 守护）。
4. **前后端联动与外部源改动必实测**：涉及跨端契约或外部数据源的改动，汇报前必跑真实外网冒烟 + 后端真实 JSON 喂前端守卫联调，并显式声明未覆盖项。

---

## 4. 近期活跃待办

- [ ] **网页端重新提交 `1.0.10 (88)` 与内购审核 & App Group 拍板**：在 App Store Connect 网页端确认 `1.0.10` 已绑定构建 `88` 并含 6 语 EULA 链接，勾选 3 个内购/订阅与 ICP 项后重新提交审核；后续确认是否开通 App Group（开通则接入 `WidgetSnapshotBridge`，否则清理空桥）。
- [ ] **管理台续做剩余 4 页 & `1.0.11` 兼容复查**：按新架构重做功能开关、审计日志、扩展配置、用户反馈，并复查 [`docs/compatibility.md`](./compatibility.md)。
- [ ] **P2 渐进重构 & 内容宣发**：择机推进 iOS `SumlyHTTPClient`/大文件拆分、Go 拆分 `appconfig` 鉴权与 `temperature.go`、Admin 拆分 `App.tsx`，以及公众号《记金》系列宣发。
