# TestFlight 1.0.9（78）内测发布记录

- 日期：2026-12-09（北京时间）。
- 源码分支：`main`，构建原始源码提交 SHA：`f2eda66f58d4c0df379f6ee048788cef6513f044`（`f2eda66`，已于归档与上传前成功推送至 `origin/main`）。
- Bundle ID：`com.oryjk.sumly`（主 App）+ `com.oryjk.sumly.widget`（WidgetKit 扩展），版本：`1.0.9`，构建号：`78`，最低 iOS `17.0`。

## 本次变更摘要

- **全应用深炭黑灰阶主题升级**（看齐苹果原生暗黑金融工具风）：
  - `GoldTheme.swift`：`background` `0x1B1B1D` → `0x0E0E10`、`card` `0x282523` → `0x1A1A1D`、`calendarCell` `0x34312F` → `0x242428`、`cardStroke` `white 0.08`；强调色、文字色、红涨绿跌与温度语义色保持不变。
  - `NeoBackground.colorset`（冷启动 `UILaunchScreen` 背景色）同步更新为 `#0E0E10`，防止冷启动闪屏。
- **清理全应用日常卡片与菜单的「左黄右黑」斜向渐变与角落光斑**（90/10 原则，统一纯色 `GoldTheme.card`/`GoldTheme.background` + 均匀 1px `GoldTheme.cardStroke`；完整保留图表面积渐变、金属图标质感、头像、进度条、仪表刻度及分享纪念卡/战报海报装饰）：
  - 覆盖 `AccountView.swift`、`GoldVaultCard.swift`、`HoldingsCalendarComponents.swift`、`AddHoldingSheet.swift`、`HoldingDetailsDrawerView.swift`、`FeedbackCenterView.swift`、`OnboardingQuickStartCard.swift`、`OnboardingSheetView.swift`、`MembershipPaywallSheet.swift`。

## 构建与 TestFlight 内测核实

- 打包与上传方式：通过标准入口 `PATH="/usr/bin:$PATH" make upload`（`scripts/upload_app_store.sh` → `scripts/upload_signed_ipa.py`）本地 `Release` 归档、本地签名导出 IPA，经 JWT API 分片上传（3/3）并完成 Apple 处理。
- 本地签名 IPA 路径：`sumly_ios/build/ipa-b78/Sumly.ipa`
- IPA SHA-256：`ac4ebeefe637e0d64abcf671a756e62a816b41e2eac84f37e02a8435390abf25`
- Apple Build ID / Upload Reservation ID：`41e52e31-cfe0-4e57-9636-a838156eed06`
- Apple 端最终核实结果：
  - `processingState`：`VALID`
  - `buildAudienceType`：`APP_STORE_ELIGIBLE`
  - `usesNonExemptEncryption`：`false`
  - `expired`：`false`
  - `internalBuildState`：`IN_BETA_TESTING`
  - `externalBuildState`：`READY_FOR_BETA_SUBMISSION`（未触发外部分发，亦未改动 App Store 版本配置）
  - 内部测试组「测试」（`f079109b-a665-463e-add4-5359f91dbe47`）：`isInternalGroup=true`、`hasAccessToAllBuilds=true`（自动分发），已确认包含构建 **`78`**。

## 验证记录

- `python3 sumly_ios/scripts/verify_i18n.py`：6 语种 `1920/1920` 全通过（`missing=0`、`fmt_err=0`、`cjk_leak=0`）。
- `cd sumly_ios && make generate && make build`：BUILD SUCCEEDED（0 错误）。
- 串行单测验证（iPhone 17 模拟器，`-parallel-testing-enabled NO`）：全量 17 套件 **445 项单测全部通过（0 failures）**，递增至 build `78` 后再次复测 `MembershipStoreTests` / `AccountRenderingTests` / `GoldWidgetSnapshotTests` / `LocalizationCoreTests` 全部 PASS，并已目视核验新版 Paywall / Account / 日历 / 桌面小组件渲染图。
