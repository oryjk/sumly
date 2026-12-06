# TestFlight 1.0.8（74）内测发布记录

- 日期：2026-12-06（北京时间）。
- 源码分支：`main`，构建原始源码提交 SHA：`fc7fd83b31599f6648da6f070626d439f809c789`（已于归档与上传前推送至 `origin/main`）。
- Bundle ID：`com.oryjk.sumly`（主 App）+ `com.oryjk.sumly.widget`（WidgetKit 扩展），版本：`1.0.8`，构建号：`74`，最低 iOS `17.0`。

## 本次变更摘要

- **账户密码最小长度下调为 8 位（全栈同步）**：
  - iOS 端：更新密码校验下限（[AuthModels.swift](file:///Users/carlwang/projects/sumly/sumly_ios/Sumly/Sources/Features/Account/Core/AuthModels.swift)）与认证/绑定界面文案（[AuthenticationSheet.swift](file:///Users/carlwang/projects/sumly/sumly_ios/Sumly/Sources/Features/Account/AuthenticationSheet.swift)、[AppleEmailLinkSheet.swift](file:///Users/carlwang/projects/sumly/sumly_ios/Sumly/Sources/Features/Account/AppleEmailLinkSheet.swift)），并在输入不满 8 位密码时即时展示红色提示；同步补齐全部 6 种语言本地化文案及单元测试（[AuthenticationTests.swift](file:///Users/carlwang/projects/sumly/sumly_ios/Tests/Authentication/AuthenticationTests.swift)）。
  - Go 后端、OpenAPI 文档、Android 端与小程序端同步调整密码最小长度为 8 位；生产 Go 服务已发布版本 `20261206-fc7fd83` 至 `peiqian`。

## 构建与 TestFlight 内测核实

- 打包与上传方式：通过标准入口 `PATH="/usr/bin:$PATH" make upload`（`scripts/upload_app_store.sh` → `scripts/upload_signed_ipa.py`）本地 `Release` 归档、本地签名导出 IPA，经 JWT API 分片上传（3/3）并完成 Apple 处理。
- 本地签名 IPA 路径：`sumly_ios/build/ipa-b74/Sumly.ipa`
- IPA SHA-256：`ef8dfedfc957895b43733e1318cdfc990db1898dd8c3f94170e49bac6239bc4f`
- Apple Build ID / Upload Reservation ID：`317303f6-e152-4414-9bf0-0e5be00673d2`
- Apple 端最终核实结果：
  - `processingState`：`VALID`
  - `buildAudienceType`：`APP_STORE_ELIGIBLE`
  - `usesNonExemptEncryption`：`false`
  - `expired`：`false`
  - `internalBuildState`：`IN_BETA_TESTING`
  - `externalBuildState`：`READY_FOR_BETA_SUBMISSION`（未触发外部分发，亦未改动待审 App Store 版本 `1.0.8 (73)` 提审单 `8d6608ff-fe73-4ec7-8e61-ae7c1d16b3c3`）
  - 内部测试组「测试」（`f079109b-a665-463e-add4-5359f91dbe47`）：`isInternalGroup=true`、`hasAccessToAllBuilds=true`（自动分发），已确认包含构建 **`74`**。

## 验证记录

- iOS：`python3 scripts/verify_i18n.py`（6 语种 `1864/1864` 零缺失零泄漏）、`make test-auth`（35/35 通过）、`xcodebuild build-for-testing`（iPhone 17 模拟器编译通过）。
- Go：`go test -count=1 ./... && go vet ./...` 全部通过；生产 `https://oryjk.cn/sumly/api/v1/app/auth/capabilities` 验证通过。
- Android：`./gradlew :app:testDebugUnitTest :app:lintDebug :app:assembleDebug` 构建与单测通过。
- 小程序：`bun run type-check` 与 `bun test ./tests`（417/417 通过）。
