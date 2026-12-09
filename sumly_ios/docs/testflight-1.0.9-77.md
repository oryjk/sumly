# TestFlight 1.0.9（77）内测发布记录

- 日期：2026-12-09（北京时间）。
- 源码分支：`main`，构建原始源码提交 SHA：`5c5c2032126de409ed8314239f4f94d0efcafb11`（`5c5c203`，已于归档与上传前成功推送至 `origin/main`）。
- Bundle ID：`com.oryjk.sumly`（主 App）+ `com.oryjk.sumly.widget`（WidgetKit 扩展），版本：`1.0.9`，构建号：`77`，最低 iOS `17.0`。

## 本次变更摘要

- **桌面中号与小号小组件重做为苹果原生暗黑金融风格**（`sumly_ios/SumlyWidget/Shared/GoldWidgetViews.swift`，仅使用 `GoldTheme` 令牌，锁屏两组件保持不变）：
  - `GoldWidgetBackground` 切换为纯深邃黑底（`GoldTheme.background`），移除斜向灰渐变与右上角金色光斑；
  - 移除中号竖向分割线、口径前黄点、温度外层胶囊/圆点及「· 支撑偏强」后缀；
  - 全组件切换苹果原生 SF Pro（`design: .default`）+ `.monospacedDigit()`，大幅增强克价（中号 `39pt bold` / 小号 `36pt bold`、`.tracking(-0.8)`）、红涨绿跌涨跌行及语义大字纯排版温度（`24° 偏冷`）层级反差；
  - `GoldWidgetSparklineView` 保留品牌金折线（`lineWidth: 2.2`）与极淡底部渐隐填充，去除虚线中轴与末端双层发光圆晕，底部放大展示近 30 日高/低参考价；
- **6 语本地化与高保真预览测试**：补全 `近30日` 6 语词条（`1920/1920` 全通过），`GoldWidgetSnapshotTests` 新增真实尺寸 `@3x` 五态桌面对比预览渲染测试。

## 构建与 TestFlight 内测核实

- 打包与上传方式：通过标准入口 `PATH="/usr/bin:$PATH" make upload`（`scripts/upload_app_store.sh` → `scripts/upload_signed_ipa.py`）本地 `Release` 归档、本地签名导出 IPA，经 JWT API 分片上传（3/3）并完成 Apple 处理。
- 本地签名 IPA 路径：`sumly_ios/build/ipa-b77/Sumly.ipa`
- IPA SHA-256：`14dcf44ecf8c3b7490ebdf07358586ae356eceba582ef8d4033c77bcf7afb0d7`
- Apple Build ID / Upload Reservation ID：`3e1682d2-2bfd-4a85-b574-67cc842c7537`
- Apple 端最终核实结果：
  - `processingState`：`VALID`
  - `buildAudienceType`：`APP_STORE_ELIGIBLE`
  - `usesNonExemptEncryption`：`false`
  - `expired`：`false`
  - `internalBuildState`：`IN_BETA_TESTING`
  - `externalBuildState`：`READY_FOR_BETA_SUBMISSION`（未触发外部分发，亦未改动 App Store 版本配置）
  - 内部测试组「测试」（`f079109b-a665-463e-add4-5359f91dbe47`）：`isInternalGroup=true`、`hasAccessToAllBuilds=true`（自动分发），已确认包含构建 **`77`**。

## 验证记录

- `python3 sumly_ios/scripts/verify_i18n.py`：6 语种 `1920/1920` 全通过（`missing=0`、`fmt_err=0`、`cjk_leak=0`）。
- `cd sumly_ios && make generate && make build`：BUILD SUCCEEDED（0 错误）。
- `xcodebuild test-without-building -parallel-testing-enabled NO`（`GoldWidgetSnapshotTests` + `LocalizationCoreTests`）：**20 tests in 2 suites passed（0 failures）**。
