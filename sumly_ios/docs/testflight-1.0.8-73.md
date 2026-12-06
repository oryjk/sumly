# TestFlight 1.0.8（73）内测发布记录

- 日期：2026-12-06（北京时间）。
- 源码分支：`main`，构建原始源码提交 SHA：`71b972f734f90a4a5a108cc9e40b472dedc860b5`（已于归档与上传前推送至 `origin/main`）。
- Bundle ID：`com.oryjk.sumly`（主 App）+ `com.oryjk.sumly.widget`（WidgetKit 扩展），版本：`1.0.8`，构建号：`73`，最低 iOS `17.0`。

## 本次变更摘要

- **StoreKit 2 购买场景绑定与沙盒回调加固**（[MembershipStore.swift](file:///Users/carlwang/projects/sumly/sumly_ios/Sumly/Sources/Features/Membership/MembershipStore.swift)）：
  - 在 iOS 18.2+ 上将 `product.purchase()` 升级为 `@MainActor` 下显式传入当前活跃 `UIWindowScene` 的 `product.purchase(confirmIn: scene)`，解决从 SwiftUI `.sheet` 弹窗发起购买时偶发场景上下文缺失的问题；
  - 交易验证成功后不再同步阻塞等待远程 `transaction.subscriptionStatus`，先完成交易落盘与权益激活，并在 `currentEntitlements` 查询中对 `subscriptionStatus` 增加 3 秒超时保护；
  - 购买返回 `.userCancelled` 时顺手复查一次 `currentEntitlements()`，避免 TestFlight 沙盒偶发异步回传导致漏解锁；补充全链路诊断日志及对应单元测试（[MembershipStoreTests.swift](file:///Users/carlwang/projects/sumly/sumly_ios/Tests/MembershipStoreTests.swift)）。

## 构建与 TestFlight 内测核实

- 打包与上传方式：通过标准入口 `PATH="/usr/bin:$PATH" make upload`（`scripts/upload_app_store.sh` → `scripts/upload_signed_ipa.py`）本地 `Release` 归档、本地签名导出 IPA，经 JWT API 分片上传（3/3）并完成 Apple 处理。
- 本地签名 IPA 路径：`sumly_ios/build/ipa-b73/Sumly.ipa`
- IPA SHA-256：`b3ff08a1b1058e5110ab729d19ad5c497d525baa7874c56a84dba57d6b106389`
- Apple Build ID / Upload Reservation ID：`0a0cf4ae-8b52-417d-a78d-725d7a0b0683`
- Apple 端最终核实结果：
  - `processingState`：`VALID`
  - `buildAudienceType`：`APP_STORE_ELIGIBLE`
  - `usesNonExemptEncryption`：`false`
  - `expired`：`false`
  - `internalBuildState`：`IN_BETA_TESTING`
  - `externalBuildState`：`READY_FOR_BETA_SUBMISSION`（未触发外部分发，亦未改动线上在售版本 `1.0.7`）
  - 内部测试组「测试」（`f079109b-a665-463e-add4-5359f91dbe47`）：`isInternalGroup=true`、`hasAccessToAllBuilds=true`（自动分发），已确认包含构建 **`73`**。

## 验证记录

- `xcodebuild test`（iPhone 17 模拟器，`-parallel-testing-enabled NO`）：17 个测试套件共 **437 项单测全部通过**。
