# App Store & TestFlight 1.0.9（76）商业化升级发布与提审准备记录

> 更新（2026-12-09 09:55，北京时间）：通过 Edge 网页端确认现有 ICP 备案所有权，将 App 1.0.9（76）、终身会员、订阅群组、年度及月度订阅共同提交。审核单 `90e9c249-b33a-40af-8a66-8971d6958255`，五项全部「等待审核」。以下自动化配置与阻断说明保留为前序记录，最终操作及素材独立提审详见 [网页提审与素材记录](app-store-assets-2026-12-09.md)。

- 日期：2026-12-09（北京时间）。
- 源码分支：`main`，构建原始源码提交 SHA：`85813d0c0bc282754e6d6adcf3c7b9283df52de8`（`85813d0`，已于归档与上传前成功推送至 `origin/main`）。
- Bundle ID：`com.oryjk.sumly`（主 App）+ `com.oryjk.sumly.widget`（WidgetKit 扩展），版本：`1.0.9`，构建号：`76`，最低 iOS `17.0`。
- 本地签名 IPA 路径：`sumly_ios/build/ipa-b76/Sumly.ipa`
- IPA SHA-256：`f6b235d0ba8f1fb8550f57f44745f32c49a614366ac7e0b79b2ea3a14b44d3af`

## 1. TestFlight 1.0.9（76）内测核实（已完成）

- 打包与上传方式：通过标准入口 `PATH="/usr/bin:$PATH" make upload`（`scripts/upload_app_store.sh` → `scripts/upload_signed_ipa.py`）本地 `Release` 归档、本地签名导出 IPA，经 JWT API 分片上传（3/3）并完成 Apple 处理。
- Apple Build ID / Upload Reservation ID：`e54b5234-ad51-45ac-818c-c8618275885b`
- PreReleaseVersion ID：`40d5e0de-33dd-4792-ad11-0c2eece39340`（`1.0.9` / `IOS`）
- Apple 端最终核实结果：
  - `processingState`：`VALID`
  - `buildAudienceType`：`APP_STORE_ELIGIBLE`
  - `usesNonExemptEncryption`：`false`
  - `expired`：`false`
  - `internalBuildState`：`IN_BETA_TESTING`
  - `externalBuildState`：`READY_FOR_BETA_SUBMISSION`（未触发外部分发）
  - 内部测试组「测试」（`f079109b-a665-463e-add4-5359f91dbe47`）：`isInternalGroup=true`、`hasAccessToAllBuilds=true`（自动分发），已确认包含构建 **`76`**。

## 2. App Store Connect 1.0.9 全量自动化配置结果（已通过 JWT API 完成）

- App ID：`6813884595`
- 原 `1.0.8 (73)` 审核单 `8d6608ff-fe73-4ec7-8e61-ae7c1d16b3c3` 已通过 API 撤回（状态转回可编辑）。
- **App Store 版本 `1.0.9`**（版本 ID：`17726968-ace4-41a9-b3dd-787d69b03583`）：
  - 当前状态：**`PREPARE_FOR_SUBMISSION`**，`releaseType`：`AFTER_APPROVAL`
  - 已绑定构建：`1.0.9 (76)`（Build ID：`e54b5234-ad51-45ac-818c-c8618275885b`）
  - 已更新审核说明 `appStoreReviewDetail`（`59fdc90c-fcfe-4b01-88e9-99d32a85ed72`，`demoAccountRequired=false`，含 StoreKit 2 订阅/终身买断、游客免登录购买恢复 Guideline 5.1.1(v) 及老用户零锁定说明）
  - **6 语种 `appInfoLocalizations`（新版 `name` + `subtitle`）已全部更新（6/6 HTTP 200）**：
    - `zh-Hans`（`828c8f4d-711f-4a24-9cd6-ace733e46ff8`）：`记金 - 黄金记账与金价回本计算器` / `金条金豆金饰积存金·工费与回收估算`
    - `en-US`（`35bdd261-6a1e-43c3-a49b-cce1a8c78b43`）：`Sumly: Gold Portfolio Tracker` / `Bullion Value, Spot & Profit`
    - `es-ES`（`7f60a982-cbf4-4e04-93f0-f7c94d69cbdb`）：`Sumly: Cartera y Valor de Oro` / `Lingotes, Spot y Coste Real`
    - `fr-FR`（`4a515f67-a769-42cb-992b-8eb7497d43e4`）：`Sumly : Cours & Suivi de l'Or` / `Lingots, Bijoux & Seuil Réel`
    - `pt-BR`（`faa542e1-cc3d-4024-97c2-69df7494e1f5`）：`Sumly: Ouro, Carteira e Valor` / `Barras, Joias e Custo Real`
    - `ja`（`8a4c5015-2225-41c9-967b-97e99696e4ae`）：`Sumly：金・ゴールド資産管理＆相場計算` / `現物地金・純金積立・ジュエリーの損益分岐と買取試算`
  - **6 语种 `appStoreVersionLocalizations`（新版 `promotionalText` / `keywords` / `description` / `whatsNew`）已全部更新（6/6 HTTP 200）**：
    - `zh-Hans`：`9af7c3be-da53-4149-804b-0c59e0c382a1`
    - `en-US`：`ff15c385-5219-4fea-848f-36034d0d6d14`
    - `es-ES`：`8c920e56-30d2-467e-989e-f7ab42784ed3`
    - `fr-FR`：`bf7fd958-ef08-4445-aa0e-2a275f6eb8d7`
    - `pt-BR`：`32a506c6-6032-41ae-834a-ece15454243a`
    - `ja`：`b52e3d4d-c691-4e56-8f02-198450b5996c`
- **年度订阅 `com.oryjk.sumly.membership.yearly`**（ID：`6837923490`，群组 `22604950`）：
  - 状态：**`READY_TO_SUBMIT`**
  - **3 天免费试用（Introductory Offer：`FREE_TRIAL` / `THREE_DAYS` / `1`）**：已覆盖全部 **175/175** 个国家/地区（0 错误）
  - **调价配置**：美国及 173 个海外等价地区已调整为 **`$19.99/年`**（生效日期 `2026-12-08`，老用户保留原价 `$12.99`），**中国大陆 `CHN` 维持 `¥88.00/年` 不变**
  - **6 语种本地化描述**已更新（6/6 HTTP 200）；新版 1290×2796 RGB 无 Alpha 审核截图已上传并处理完成（ID：`52278cc6-aa6c-46cf-a077-c20c1e0ab4b9`，`COMPLETE`）
- **月度订阅 `com.oryjk.sumly.membership.monthly`**（ID：`6837923614`，群组 `22604950`）：
  - 状态：**`READY_TO_SUBMIT`**，6 语种本地化描述已更新（6/6 HTTP 200）
- **新建非消耗型终身会员 `com.oryjk.sumly.membership.lifetime`**（ID：`6844615791`）：
  - 状态：**`READY_TO_SUBMIT`**，`NON_CONSUMABLE`，`familySharable=false`
  - 6 语种本地化（`zh-Hans`/`en-US`/`es-ES`/`fr-FR`/`pt-BR`/`ja`）全部创建（6/6 HTTP 201）
  - 全 175 地区上架（`availableInNewTerritories=true`）
  - 价格表：基准美区 **`$39.99`**（海外地区自动等价），中国大陆手动定价 **`¥128.00`**
  - 1290×2796 RGB 无 Alpha 审核截图已上传并处理完成（ID：`660a40f9-7477-49d4-afc5-44743018629a`，`COMPLETE`）

## 3. 最终一步提审阻断说明（Apple 公开 REST API 固有硬限制，需网页端 1 次点击提交）

与 `1.0.6 (61)`、`1.0.7 (69)`、`1.0.8 (73)` 提审记录一致，Apple 公开 REST API 存在两项强制网页端执行的限制：

1. **中国大陆 ICP 备案主体名 API 核验限制**：调用 `POST /v1/reviewSubmissionItems` 关联 `1.0.9` 版本返回 `HTTP 409`：
   - 关联路径：`/v1/appIcpNumberDetails/6813884595`
   - 错误码：`STATE_ERROR.ICP_NUMBER_MIIT_PROVIDER_NAME_MISMATCH`（`Your developer name does not match MIIT's records.`）
   - 说明：Apple 公开 REST API 不提供 `/v1/appIcpNumberDetails` 确认接口；另外本次按需求将 `zh-Hans` App 名称更新为 `记金 - 黄金记账与金价回本计算器`，如网页端工信部核验提示名称需与备案简称完全一致，可在网页端即时确认或按提示微调回 `记金`。
2. **首次非消耗型内购与首次自动续期订阅合并提审限制**：
   - `POST /v1/inAppPurchaseSubmissions`（`6844615791`）返回 `HTTP 409 STATE_ERROR.FIRST_NON_CONSUMABLE_MUST_BE_SUBMITTED_ON_VERSION`（首个非消耗型内购必须与 App 版本在同一审核单中一并提交）。
   - `POST /v1/subscriptionSubmissions`（`6837923490` / `6837923614`）返回 `HTTP 409 ENTITY_ERROR.RELATIONSHIP.INVALID`（`has no pending version for submission`）。

**开发者次日仅需 10 秒完成最终提交**：登录 App Store Connect 网页端 → 进入「记金」`1.0.9` 版本页（所有元数据、构建 `76`、年卡 3 天试用与 `$19.99` 调价、终身买断商品 `6844615791` 均已全部配齐就绪）→ 在「App 内购买项目和订阅」勾选关联 `记金终身会员` / `记金年度会员` / `记金月度会员` → 点击「添加以供审核 / 提交以供审核」即可。

## 4. 全量验证记录

- `sumly_go`：`go test ./... && go vet ./...` 全部 PASS。
- `sumly_admin`：`npm run typecheck && npm run build` 0 错误通过。
- `sumly_ios`：
  - `python3 scripts/verify_i18n.py`：6 语种 `1919/1919` 全通过（`missing=0`、`fmt_err=0`、`cjk_leak=0`）。
  - `make generate && make build`：BUILD SUCCEEDED（0 错误）。
  - `xcodebuild test-without-building -parallel-testing-enabled NO`（iPhone 17 模拟器）：17 个测试套件共 **444 项单测全部通过（0 failures）**。
  - iOS 26.5 `iPhone 17` 模拟器实装运行与 Paywall 4 栏多态视觉核验通过（含吸底 CTA、3 天试用、终身买断、终身已开通态无自动续费泄露及 1290×2796 审核截图）。
