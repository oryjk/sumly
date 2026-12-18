# Sumly（记金）项目总览上下文

> 本文件为 `sumly` 单仓库（Monorepo）的单一精炼上下文快照与索引，面向日常研发、发布交接与新会话快速对齐。各端编码规范见对应子目录 `AGENTS.md`，全局分支/发布/公共指标边界与兼容清理见根目录 [`AGENTS.md`](../AGENTS.md) 与 [`docs/compatibility.md`](./compatibility.md)。

---

## 1. 仓库结构与各端联动

- **仓库形态**：单仓库 Monorepo（仅根目录存在 `.git`），默认开发与推送主干为 `main`（`origin` = `git@github.com:oryjk/sumly.git`）。
- **跨端契约与计算边界**：
  - 所有客户端统一对接 `sumly_go` 提供的 `/api/v1/app/*`（信封 `{ code, message, data }`），接口契约以 [`sumly_go/docs/openapi.yaml`](../sumly_go/docs/openapi.yaml) 与 [`sumly_go/docs/holdings-cloud.md`](../sumly_go/docs/holdings-cloud.md) 为准。
  - **管理台接口**：`sumly_admin` 对接 `sumly_go` 的 `/api/v1/admin/*`（同一信封）；用户列表、详情、会员赠送与撤销四个接口登记在 OpenAPI 的 `Admin Users` 标签下，赠送规则见 [`sumly_go/docs/membership-grants.md`](../sumly_go/docs/membership-grants.md)。
  - **公共指标后端统一**：行情、人民币盘口、沪伦价差、日线技术指标（MA/BOLL/MACD/RSI/KDJ）、宏观全景顺风分位、贵金属动量、长期宏观正交五支柱与美债分档均由 `sumly_go` 统一计算，iOS 主应用与小组件消费同一契约，缺数明确占位不补算。
  - **数据库与部署**：`sumly_go` 独占共享 PostgreSQL 的 `sumly` schema；生产部署于 `peiqian`（`/data/sumly/current`，公网基址 `https://oryjk.cn/sumly`，管理台 `/sumly/admin/`，隐私页 `/sumly/privacy`）。
  - **外部联动（禅观免登）**：`sumly_go` 校验实时原生会话后向禅观后端申请 60s 一次性票据，客户端在独立 WebView 兑换 `HttpOnly` Cookie，数据按 `sumly:<user_id>` 隔离。
  - 产品交互与视觉基准以 `sumly_ios`（`GoldTheme.swift` 深炭黑+金金融风、红涨绿跌、三方合并云同步）为准。

| 子目录 | 技术栈 | 核心职责 | 端规范入口 |
|---|---|---|---|
| `sumly_go/` | Go 1.26.5 + Gin + pgx + sqlc + goose（六边形架构） | 行情/技术指标、黄金温度与 47 项宏观指标（PIT 架构）、原生/微信认证与账号赠送权益（`internal/membership`）、持仓云同步 CAS、远程配置、埋点与订阅消息；管理端提供用户列表/详情与会员赠送/撤销接口（`/api/v1/admin/users`，写操作记入 `admin_operation_logs`） | [`sumly_go/AGENTS.md`](../sumly_go/AGENTS.md) |
| `sumly_ios/` | SwiftUI + Swift 6 + SwiftData + Swift Charts + WidgetKit + StoreKit 2 + XcodeGen（iOS 17+） | 旗舰原生端（主 App `com.oryjk.sumly` + 小组件 `com.oryjk.sumly.widget`），6 语本地化（1,965 键）与 Xcode Cloud 自动归档分发 | [`sumly_ios/AGENTS.md`](../sumly_ios/AGENTS.md) |
| `sumly_admin/` | React 19 + TypeScript 5.8 + Vite 6 + Tailwind CSS 4 | 运营管理台：管理员登录、用户管理与会员赠送；后续迁移远程配置与反馈（一期设计见 `docs/superpowers/specs/2026-12-19-admin-console-rebuild-users-design.md`） | [`sumly_admin/AGENTS.md`](../sumly_admin/AGENTS.md) |
| `sumly_mini/` | uni-app + Vue 3 + TypeScript + Vite + `@wot-ui/ui` + Bun | 微信小程序 / H5 跨端，对齐核心行情、记账、真实保本拆解、持仓云同步与订阅消息 | [`sumly_mini/AGENTS.md`](../sumly_mini/AGENTS.md) |
| `sumly_android/` | Kotlin + Jetpack Compose + Material 3 + Retrofit/OkHttp（API 26+） | Android 原生端（`com.oryjk.sumly`），对接 Go 后端契约 | [`sumly_android/AGENTS.md`](../sumly_android/AGENTS.md) |
| `articles/` | Markdown + 离线 Base64 HTML | 公众号「何止编程」《记金》系列宣发稿（第 01 篇定稿，02–06 篇待写）；local233 Nginx 预览 `http://172.16.60.233/sumly/articles/` | [`articles/专辑说明.md`](../articles/专辑说明.md) |

---

## 2. 核心能力与各端当前版本/上线状态

### 已落地核心能力

- **行情与日线技术分析**：国内 Au99.99 / 国际伦敦金双口径、服务端统一人民币盘口与沪伦价差、历史走势可选日线指标（MA/BOLL、MACD/RSI/KDJ）及本机趋势线/水平线画线编辑。
- **3 秒记账、攒金盒与云同步**：克重/纯度/工费/杂费分摊与回收盈亏拆解、多账本、情景模拟、攒金盒与陪伴日历海报；游客独立 SwiftData 存储 + Apple/+86 短信/邮箱原生登录 + 云端 CAS 三方合并同步。
- **会员变现与账号赠送权益**：StoreKit 2（年卡 3 天试用、月卡、早鸟终身买断）与 5 项 Pro 门禁（遵守 Guideline 5.1.1(v)）；支持数据库级独立永久/限时账号赠送权益（[`sumly_go/docs/membership-grants.md`](../sumly_go/docs/membership-grants.md)），登录/前台刷新/退出自动合并与刷新。
- **黄金温度计与宏观看板（PIT 升级版）**：短期五维温度（COT 周五发布日 PIT 过滤 + 上海金溢价 3 日平滑）；长期宏观正交五支柱（债务/GDP 15%、财政负担 20%、央行净购金 TTM 25%、美元外储占比 15%、10Y 实际利率 MA60 25%，含降级/陈旧标记）；宏观全景五板块方向对齐黄金顺风分位 + 贵金属动量 + 跨资产比较；全 47 项指标分频变化与小样本保护，IMF COFER 已接通新版 SDMX 实时源。

### 各端当前版本与上线状态

| 端 | 当前版本 / 提交 | 状态说明 | 追踪文档 |
|---|---|---|---|
| `sumly_ios` | 线上在售 **`1.0.7`**；App Store 待审 **`1.0.9 (79)`**；TestFlight 最新 **`1.0.10 (84)`**（源码 `a7e9e5d` / 云端归档提交 `436a6c4`） | **`1.0.10 (84)`** 首次通过 **Xcode Cloud**（`Sumly / Default` Run `#84`）完成云端自动签名归档并分发至 TestFlight 内部「测试」组（Build ID `dc4fdba0-1586-488e-9b8c-4dfb563ad915`，`VALID / IN_BETA_TESTING`）。全量验证通过（6 语 1,965 键、Swift Package 35/35、iPhone 17 串行 455/455） | [`sumly_ios/docs/testflight-1.0.10-84.md`](../sumly_ios/docs/testflight-1.0.10-84.md)<br>[`sumly_ios/docs/app-store-release-1.0.9-76.md`](../sumly_ios/docs/app-store-release-1.0.9-76.md) |
| `sumly_go` | 生产运行 **`03da805`** 组合（`/data/sumly/releases/20261218-03da805`，迁移已至 **`00018`**） | 已完成迁移 `00017`（账号赠送权益）与 `00018`（宏观 PIT 元数据），47/47 宏观同步与新版 IMF SDMX 实盘打通。注：商业化远程开关提交 `85813d0`（`appconfig`/`analytics`）仍保留在主干待随 `1.0.9` / `sumly_admin` 一并上线；管理台一期的后端改动（迁移 `00019` 建 `admin_operation_logs`、`internal/membership` 模块、`/api/v1/admin/users` 接口）同样只在主干，尚未上线 | [`sumly_go/AGENTS.md`](../sumly_go/AGENTS.md)<br>[`docs/compatibility.md`](./compatibility.md) |
| `sumly_admin` | `1.0.0`（一期重建已在 `main`，未发布） | 一期（管理员登录、用户列表与详情、会员赠送/修改/撤销）已在主干实现，尚未上线。功能开关、审计日志查看、扩展配置、用户反馈四个页面已随旧后台删除，待按新架构逐个重做 | [`sumly_admin/AGENTS.md`](../sumly_admin/AGENTS.md) |
| `sumly_mini` | `0.1.0` | 核心协议与功能已对齐，待替换真实小程序 AppID 并真机验收 | [`docs/mini-app-parity-verification.md`](./mini-app-parity-verification.md) |
| `sumly_android` | `0.1.0`（`versionCode 1`） | 已对齐 iOS `1.0.4 (54)`，待追平 `1.0.5`–`1.0.10` 新能力、确定正式签名与 Android 8.0 真机实测 | [`sumly_android/AGENTS.md`](../sumly_android/AGENTS.md) |

---

## 3. 常用命令与长期架构踩坑点

```bash
# sumly_go（Go 1.26.5；迁移用 ./cmd/dbmigrate）
cd sumly_go && make generate && gofmt -w . && go test ./... && go vet ./... && go build -o /tmp/sumly-go-api ./cmd/api

# sumly_ios（XcodeGen 管理工程，Sumly.xcodeproj 与共享 Sumly.xcscheme 须随改随入库供 Xcode Cloud 使用）
cd sumly_ios && python3 scripts/verify_i18n.py && make generate && make build && swift test
xcodebuild -project Sumly.xcodeproj -scheme Sumly -destination 'platform=iOS Simulator,name=iPhone 17' -parallel-testing-enabled NO test

# sumly_admin / sumly_mini / sumly_android
cd sumly_admin && npm test && npm run typecheck && npm run build
cd sumly_mini && bun run type-check && bun run build:mp-weixin && bun run build:h5
cd sumly_android && ./gradlew :app:testDebugUnitTest :app:lintDebug :app:assembleDebug
```

### 长期生效踩坑点

1. **iOS 发布首选 Xcode Cloud**：`main` 上 iOS 代码变更自动触发 `Sumly / Default` 归档，推送后先查 GitHub check-runs 与 Apple `ciBuildRuns` 避免重复触发；云端失败不得自行切回本机打包；**云端归档后仍须核实内部「测试」组是否实际包含新构建**（`VALID / IN_BETA_TESTING`）。本地仅在用户明确要求时走 `PATH="/usr/bin:$PATH" make upload`。
2. **iOS 18.0 泛型栈溢出与 26.5 模拟器单测竞态**：单一 `View.body` 勿叠加 20+ 层修饰器，应拆分独立 `struct ...: View`；全量模拟器测试统一加 `-parallel-testing-enabled NO` 串行执行；改文案必跑 `python3 sumly_ios/scripts/verify_i18n.py`（0 missing/fmt_err/cjk_leak）。
3. **Go 数据库与生产打包陷阱**：独占 `sumly` schema；PG 集成测试仅用显式 `TEST_DATABASE_URL`；macOS 打包迁移脚本须加 `COPYFILE_DISABLE=1 tar ...` 防 `._*` 导致 `goose` 失败；`peiqian` 的 `/data/sumly/.env` 含未加引号的 `&`，执行 `./dbmigrate` 时勿直接 shell `source`，应按 systemd `EnvironmentFile` 字面键值加载。
4. **宏观数据 PIT 与兼容红线**：低频与 CFTC COT 数据必须按官方发布日（`release_date` / `availability.go`）参与历史回算，严禁按 `obs_date` 引入未来函数；准备 `1.0.11` 时须复查 [`docs/compatibility.md`](./compatibility.md) 中的兼容退出项。
5. **`sumly_mini` 跨端精度与编译红线**：云端 `revision` 保持 `holdingWire.ts` 词法解析与 `BigInt` 舍入；运行时 Vue 组件禁止经 barrel 二次导出；模板禁止 TS 类型断言与直接调 `uni.*`。

---

## 4. 近期活跃待办

- [ ] **推进 App Store 正式提审**：在 App Store Connect 网页端确认内购/订阅与 ICP 项后提审（或决定直接以 `1.0.10` 合入提审）。
- [ ] **管理台一期上线与商业化开关上线**：`sumly_admin` 一期（登录与用户管理）已在主干实现，待验收后连同 `85813d0`（`appconfig`/`analytics`）部署生产，上线前先执行迁移 `00019`；之后按新架构逐个重做功能开关、审计日志、扩展配置、用户反馈四个页面。
- [ ] **准备 `1.0.11` 兼容清理复查**：核对 [`docs/compatibility.md`](./compatibility.md) 中旧版宏观协议与客户端兜底退出条件。
- [ ] **多端跟进与内容宣发**：完成 `sumly_mini` 真实 AppID 替换与真机验收、`sumly_android` 追平 `1.0.5`–`1.0.10` 新能力，以及公众号《记金》系列第 01 篇发布与 02–06 篇推进。
