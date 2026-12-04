# TestFlight 1.0.8（71）内部测试发布记录

- 日期：2026-12-04（北京时间）。
- 源码分支：`main`，构建原始源码提交 SHA：`dad7a60d46b8dc3114a28eadf6076bd5e88b0fcc`（已于归档与上传前推送至 `origin/main`）。
  - 本次构建纳入的主要提交：
    - `129d21ff6abeef13ff66ec3ccc74b6577dcefa02`（`sumly_go`）：新增匿名产品验证事件模块（`db/migrations/00016_product_events.sql`、`internal/analytics/{domain,ports,application,adapters/postgres,adapters/http}` 及路由接入），公开上报 `POST /api/v1/app/events`（白名单 6 事件、零 PII/金额），管理端统计 `GET /api/v1/admin/analytics/summary`。
    - `767b6c0520b3c07be9ff47dd2c83b9f49e48c172`（`sumly_ios`）：落地产品评审全套体验升级与匿名埋点：
      - 首页 `HomeView` 右上角替换「禅观」为「算一算」快捷入口、零持仓用户首屏双 CTA 卡片 `HomeEmptyHoldingsCard`、清理未使用的禅观属性；
      - 宏观卡片 `GoldTemperatureCard` 指标标签口语化（`美债实际利率` / `距年线偏离`）；
      - 持仓页合并自定义目标至 `GoldVaultCard`（支持「定目标 / 修改」）、默认折叠 `HoldingsInsightsCard`（持仓结构）使持仓列表首屏直出；
      - 入库纪念卡 `HoldingReceiptSheet` 增加分享隐私脱敏开关（紧凑单行固定在底部操作区，iPhone 17 零裁切）；
      - 持仓提醒 `HoldingAlertSheet` 增加前台实时检查说明横幅；
      - 新增持仓 CSV 导出器 `HoldingsCSVExporter`（UTF-8 BOM、RFC 4180含 CRLF 转义、公式注入防护、固定 `en_US_POSIX` 小数点格式）并接入 `AccountSettingsView`「数据与缓存」导出行，同时将「禅观」移入设置页「实验室」；
      - 新增 Swift 6 匿名事件上报器 `ProductEventTracker` 并接入 `SumlyApp`（按日节流 `app_open`）、`AddHoldingSheet`、`GoldCalculatorSheet`、`HoldingAlertSheet`、`HoldingReceiptSheet`、`GoldCalendarPosterSheet`；
      - 同步 21 条新增文案至 `scripts/i18n_keys.json` 及全部 6 种语言 `Localizable.strings`（`zh-Hans`/`en`/`es`/`fr`/`pt`/`ja`），补充 `Tests/ProductReviewUpgradesTests.swift`。
    - `dad7a60d46b8dc3114a28eadf6076bd5e88b0fcc`（`sumly_ios`）：将 `Sumly` 与 `SumlyWidget` 两个 target 的版本与构建号同步更新为 `1.0.8 (71)`（同步 `sumly_ios/project.yml`、`sumly_ios/Sumly/Support/Info.plist`、`sumly_ios/SumlyWidget/Support/Info.plist`）。
      - 注：首次尝试上传 `1.0.7 (70)`（`91de9f91-a4cc-4360-be24-20366153c603`）因线上 `1.0.7` 已处于 `READY_FOR_SALE` 导致 Apple 返回 90186/90062 关闭 `1.0.7` 列车，遂规范升至 `1.0.8 (71)` 并先提交推送后再归档上传。
- Bundle ID：`com.oryjk.sumly`（含内嵌小组件扩展 `com.oryjk.sumly.widget` / `SumlyWidget.appex`），版本：`1.0.8`，构建号：`71`，最低 iOS `17.0`。
- 本次发布**仅面向 TestFlight 内部测试组，未触发外部测试组分发，亦未创建或提交 App Store 审核**，线上已上架版本 `1.0.7`（`READY_FOR_SALE`）未受影响。

## 构建与 TestFlight 内测核实

- 打包与上传方式：通过标准入口 `PATH="/usr/bin:$PATH" make upload`（`scripts/upload_app_store.sh` → `scripts/upload_signed_ipa.py`）一次性完成本地 `Release` 归档（含 `SumlyWidget.appex`）、本地签名导出、分片上传（3/3）与 Apple 处理等待。
- 本地签名 IPA 路径：`sumly_ios/build/ipa-b71/Sumly.ipa`，SHA-256：`62b1a07ac747e73837643d66ab4ce818f2fc8401065bb58ebe901383237a87e2`（主 App `com.oryjk.sumly` 与扩展 `com.oryjk.sumly.widget` 均为 `1.0.8 (71)`）。
- Apple Build ID / Upload Reservation ID：`d5a87d6c-2b03-4c62-8c08-6ff6e478e3e2`（上传时间 `2026-12-03T23:35:09-08:00`）。
- Apple 端最终核实结果：
  - `processingState`：`VALID`
  - `usesNonExemptEncryption`：`false`
  - `internalBuildState`：`IN_BETA_TESTING`
  - `externalBuildState`：`READY_FOR_BETA_SUBMISSION`（未触发外部分发）
  - 内部测试组「测试」（`f079109b-a665-463e-add4-5359f91dbe47`）：`isInternalGroup=true`、`hasAccessToAllBuilds=true`（自动分发），已确认包含构建 `71`（当前 2 名内部测试员）。

## 验证记录

- Go 后端全量验证：`cd sumly_go && go test -count=1 -race ./... && go vet ./...` 全部通过（含 `db`、`internal/architecture`、`internal/analytics/*`、`internal/bootstrap`）。
- iOS 国际化校验：`python3 sumly_ios/scripts/verify_i18n.py` 全量通过（6 种语言均 `1851/1851`，`missing=0`、`fmt_err=0`、`cjk_leak=0`）。
- iOS 模拟器单元测试：`cd sumly_ios && make test`（iPhone 17）执行 **17 个测试套件共 437 项单测全部通过**（`TEST SUCCEEDED`）。
- iOS 认证核心单测：`cd sumly_ios && make test-auth` 执行 **35 项单测全部通过**。
- 视觉验收：独立验证者于 iPhone 17 Simulator 完成首页（含「算一算」与空持仓双 CTA）、宏观温度卡片、持仓页（融合目标与折叠结构）、设置页（活跃 CSV 导出与「实验室 -> 禅观」）及修复后的入库纪念卡截图核查，确认零裁切、零重叠、对比度与层次合格。
