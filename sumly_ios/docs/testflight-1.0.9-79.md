# TestFlight 1.0.9（79）内测发布记录

- 日期：2026-12-09（北京时间）。
- 源码分支：`main`，构建原始源码提交 SHA：`bb15424b868de3d9bcace3d85bff546c1447bdd2`（`bb15424`，已于归档与上传前成功推送至 `origin/main`）。
- Bundle ID：`com.oryjk.sumly`（主 App）+ `com.oryjk.sumly.widget`（WidgetKit 扩展），版本：`1.0.9`，构建号：`79`，最低 iOS `17.0`。

## 本次变更摘要

- **根治 iOS 18.0 真机启动闪退（SwiftUI 泛型元数据栈溢出 `EXC_BAD_ACCESS / SIGSEGV`）**，零业务行为变更：
  - 在 `周朋肖的iPhone (10)`（iPhone 13，iOS 18.0）抓包符号化确认 `HoldingsCalendarSheet.body` 因 30+ 层链式 SwiftUI 修饰器触发 `libswiftCore.dylib` `TypeDecoder::decodeMangledType` 深度递归，主线程栈达 277 帧击穿 1MB 栈保护页；
  - **`HoldingsCalendarSheet.swift`**：将 `NavigationStack` 内 `ScrollView` 与 3 个 Tab 拆为独立 nominal 子视图（`HoldingsCalendarNavigationBody`、`HoldingsCalendarActiveTabView`、`HoldingsCalendarMonthTabView`、`HoldingsCalendarYearTabView`、`HoldingsCalendarStatsTabView`），合并 8 个 `.onChange` 与 2 个 `.sensoryFeedback`，并将外层生命周期/任务/弹窗链拆入独立 `ViewModifier`，真机二进制 `HoldingsCalendarSheet` 最长 mangled 符号压降至 1875 字节；
  - **`SumlyApp.swift`**：拆出 `GoldWorkspaceTabsStage`、`GoldWorkspaceSheetsModifier`、`GoldWorkspaceLifecycleModifier`；
  - **`HoldingsView.swift`**：合并 5 个 `.sensoryFeedback` 并拆出 `HoldingsSheetsModifier`、`HoldingsDialogsModifier`；
  - **`HomeView.swift`**：拆出 `HomeViewLifecycleModifier`；
  - **`MacroDashboardView.swift`**：合并 6 连 `.sensoryFeedback` 并拆出 `MacroDashboardChromeModifier`（全量 `nm` 审计消除最深泛型符号隐患）。

## 构建与 TestFlight 内测核实

- 打包与上传方式：通过标准入口 `PATH="/usr/bin:$PATH" make upload`（`scripts/upload_app_store.sh` → `scripts/upload_signed_ipa.py`）本地 `Release` 归档、本地签名导出 IPA，经 JWT API 分片上传（3/3）并完成 Apple 处理。
- 本地签名 IPA 路径：`sumly_ios/build/ipa-b79/Sumly.ipa`
- IPA SHA-256：`7276460062c5daf09bc950d3348b0426d5922b29e667e3196a1856f06751b02d`
- Apple Build ID / Upload Reservation ID：`a6a88d66-ece0-4c14-860a-caa93474458b`
- Apple 端最终核实结果：
  - `processingState`：`VALID`
  - `buildAudienceType`：`APP_STORE_ELIGIBLE`
  - `usesNonExemptEncryption`：`false`
  - `expired`：`false`
  - `internalBuildState`：`IN_BETA_TESTING`
  - `externalBuildState`：`READY_FOR_BETA_SUBMISSION`（未触发外部分发，亦未改动 App Store 待审版本配置）
  - 内部测试组「测试」（`f079109b-a665-463e-add4-5359f91dbe47`）：`isInternalGroup=true`、`hasAccessToAllBuilds=true`（自动分发），已确认包含构建 **`79`**。

## 验证记录

- 真机验证：已在 `周朋肖的iPhone (10)`（iPhone 13 / iOS 18.0）重新编译并安装修复版 `Debug` 真机包（`INSTALL_OK`，`SumlyWidget` 扩展进程正常驻留，无新增 `Sumly*.ips` 崩溃日志）。
- `python3 sumly_ios/scripts/verify_i18n.py`：6 语种 `1920/1920` 全通过（`missing=0`、`fmt_err=0`、`cjk_leak=0`）。
- `cd sumly_ios && make generate && make build`：BUILD SUCCEEDED（0 错误）。
- 串行单测验证（iPhone 17 模拟器，`-parallel-testing-enabled NO`）：全量 17 套件 **445 项单测全部通过（0 failures）**，补改 `MacroDashboardView.swift` 后复测 `GoldCalendarEngineTests` + `MacroDualHorizonTests`（18/18 PASS）。

## App Store 1.0.9 换绑构建 `79` 与提审状态（2026-12-09 23:57）

- 用户真机实测确认零闪退后，复用已上传并验证通过的构建 `1.0.9 (79)`（Build ID：`a6a88d66-ece0-4c14-860a-caa93474458b`，原始源码提交 SHA：`bb15424b868de3d9bcace3d85bff546c1447bdd2`，未重新打包或重复上传 IPA）：
  1. 已通过 ASC JWT API 撤回原绑定构建 `76` 的 `1.0.9` 审核单 `90e9c249-b33a-40af-8a66-8971d6958255`（另一条独立 `IN_REVIEW` 提交单 `bc7d580d-c251-4251-8f55-052cd99ed4a5` 及用户网页端元数据/ICP 项均未改动）；
  2. 已将 App Store `1.0.9` 版本（`17726968-ace4-41a9-b3dd-787d69b03583`）构建由 `76` 换绑为 **`79`**（`PATCH .../relationships/build` HTTP 204），并经 `GET` 核实确认绑定 **`a6a88d66-ece0-4c14-860a-caa93474458b`（build `79`）**；
  3. 当前就绪状态：
     - `iOS App 1.0.9 (79)`（`17726968-ace4-41a9-b3dd-787d69b03583`）：**`PREPARE_FOR_SUBMISSION`**
     - 记金年度会员 `com.oryjk.sumly.membership.yearly`（`6837923490`）：**`READY_TO_SUBMIT`**
     - 记金月度会员 `com.oryjk.sumly.membership.monthly`（`6837923614`）：**`READY_TO_SUBMIT`**
     - 记金终身会员 `com.oryjk.sumly.membership.lifetime`（`6844615791`）：**`READY_TO_SUBMIT`**
  4. API 提审校验：`POST /v1/inAppPurchaseSubmissions`（`6844615791`）返回 `HTTP 409 ENTITY_ERROR.RELATIONSHIP.INVALID`（`InAppPurchase 6844615791 has no pending version for submission`，Apple 公开 REST API 仍要求首个非消耗型内购与首次订阅在网页端与 App 版本合并提审，且不开放 ICP 备案确认接口）。未创建多余空草稿；用户在 App Store Connect 网页端 `1.0.9` 页面直接核对构建为 **`79`** 并勾选关联内购/订阅后一键点击「提交以供审核」即可。
