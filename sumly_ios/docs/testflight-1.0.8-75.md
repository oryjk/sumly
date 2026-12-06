# TestFlight 1.0.8（75）内测发布记录

- 日期：2026-12-06（北京时间）。
- 源码分支：`main`，构建原始源码提交 SHA：`da26bbeef40a7d47cffc30d46ee40023e5b73080`（已于归档与上传前推送至 `origin/main`）。
- Bundle ID：`com.oryjk.sumly`（主 App）+ `com.oryjk.sumly.widget`（WidgetKit 扩展），版本：`1.0.8`，构建号：`75`，最低 iOS `17.0`。

## 本次变更摘要

- **认证与绑定页键盘避让及交互优化**（[AuthKeyboardAvoidance.swift](file:///Users/carlwang/projects/sumly/sumly_ios/Sumly/Sources/Features/Account/AuthKeyboardAvoidance.swift)、[AuthenticationSheet.swift](file:///Users/carlwang/projects/sumly/sumly_ios/Sumly/Sources/Features/Account/AuthenticationSheet.swift)、[AppleEmailLinkSheet.swift](file:///Users/carlwang/projects/sumly/sumly_ios/Sumly/Sources/Features/Account/AppleEmailLinkSheet.swift)）：
  - 接入 `@FocusState`、`ScrollViewReader` 与实时键盘高度监听（兼容系统与第三方中文输入法候选栏/强密码条二次展开），点击或切换任意输入框自动滚动到可视区偏上位置并动态预留底部滚动余量，避免键盘遮挡；补充「下一项」跳转、聚焦边框高亮与数字键盘顶部「完成」收起按钮；
  - 将注册/登录/重设密码页主模式切换入口（「已有账户，去登录」「注册邮箱账户」「返回登录」）升级为整宽浅金描边胶囊按钮 + 右侧箭头，次级入口（「忘记密码」等）改为下划线链接，明确可点击反馈。
- **认证接口错误提示细分**（[AuthModels.swift](file:///Users/carlwang/projects/sumly/sumly_ios/Sumly/Sources/Features/Account/Core/AuthModels.swift)、[NativeAuthService.swift](file:///Users/carlwang/projects/sumly/sumly_ios/Sumly/Sources/Features/Account/Core/NativeAuthService.swift)）：
  - 修复未登录态注册/登录/重设密码接口返回 HTTP `401` 时误显示「登录已失效，请重新登录。」的问题，按接口语义区分「验证码错误或已过期」「邮箱或密码错误」「Apple 登录验证失败」「邮箱可能已注册（409）」「操作过于频繁（429）」，并补齐 6 种语言本地化文案。
- **已导入游客记录计数修正**（[HoldingsCloud.swift](file:///Users/carlwang/projects/sumly/sumly_ios/Sumly/Sources/Features/Holdings/Cloud/HoldingsCloud.swift)、[AccountSettingsView.swift](file:///Users/carlwang/projects/sumly/sumly_ios/Sumly/Sources/Features/Account/AccountSettingsView.swift)）：
  - 登录后统计 `guestRecordCount` 时排除已存在于当前账户及已导入过的游客记录 ID，消除导入同步完成后仍持续提示「可导入 N 条」的问题（退出登录时游客数据仍完整保留）；为「立即同步」补充成功触感反馈。

## 构建与 TestFlight 内测核实

- 打包与上传方式：通过标准入口 `PATH="/usr/bin:$PATH" make upload`（`scripts/upload_app_store.sh` → `scripts/upload_signed_ipa.py`）本地 `Release` 归档、本地签名导出 IPA，经 JWT API 分片上传（3/3）并完成 Apple 处理。
- 本地签名 IPA 路径：`sumly_ios/build/ipa-b75/Sumly.ipa`
- IPA SHA-256：`d8e724f3ca38c2e867c68b51c7d81cf83a6ab882b6cb82f8bb5a682b73a107fa`
- Apple Build ID / Upload Reservation ID：`0ec4fe1d-848a-4f5d-8deb-4c365e58cddc`
- Apple 端最终核实结果：
  - `processingState`：`VALID`
  - `buildAudienceType`：`APP_STORE_ELIGIBLE`
  - `usesNonExemptEncryption`：`false`
  - `expired`：`false`
  - `internalBuildState`：`IN_BETA_TESTING`
  - `externalBuildState`：`READY_FOR_BETA_SUBMISSION`（未触发外部分发，亦未改动当前 `WAITING_FOR_REVIEW` 的 App Store 版本 `1.0.8 (73)` 提审单 `8d6608ff-fe73-4ec7-8e61-ae7c1d16b3c3`）
  - 内部测试组「测试」（`f079109b-a665-463e-add4-5359f91dbe47`）：`isInternalGroup=true`、`hasAccessToAllBuilds=true`（自动分发），已确认包含构建 **`75`**。

## 验证记录

- 真机验收：已在 `iPhone`（iPhone 15 Pro Max）与 `周朋肖的iPhone (10)`（iPhone 13）完成实机验证通过。
- `python3 scripts/verify_i18n.py`：6 语种 `1868/1868` 全通过，0 缺失、0 格式错误、0 CJK 泄漏。
- `make test-auth`：35/35 通过。
- `xcodebuild test`（iPhone 17 模拟器，`-parallel-testing-enabled NO`）：17 个测试套件共 **439 项单测全部通过**。
