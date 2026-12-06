# TestFlight 1.0.8（72）内测发布与宏观订阅商品更新记录

- 日期：2026-12-06（北京时间）。
- 源码分支：`main`，构建原始源码提交 SHA：`b8063caf1d2abbe1d51ae34b9e50c44c1f2fd5ed`（已于归档与上传前推送至 `origin/main`）。
- Bundle ID：`com.oryjk.sumly`（主 App）+ `com.oryjk.sumly.widget`（WidgetKit 扩展），版本：`1.0.8`，构建号：`72`，最低 iOS `17.0`。

## 本次变更摘要

1. **订阅收费范围切换至「宏观深度数据」（解除禅观会员门禁）**：
   - 首页保留免费「黄金温度计」摘要卡（当前温度仪表盘、短期热度与长期宏观摘要、美债总规模/实际利率/距年线偏离快览及说明弹窗）；
   - 点击首页顶部温度胶囊或黄金温度计摘要卡进入「黄金温度与宏观深度看板（`MacroDashboardView`）」时走 `MembershipGate.evaluateMacroAccess` 校验，未开通会员弹出暗黑金 `MembershipPaywallSheet`（游客免注册可直接通过 StoreKit 2 购买或恢复，符合 Guideline 5.1.1(v)），解锁后自动衔接进入宏观深度看板；
   - 禅观入口不再受会员门禁限制、移除会员锁标；
   - 订阅弹窗核心权益文案、6 语种本地化（`zh-Hans` / `en` / `es` / `fr` / `pt` / `ja`，共 1,861 词条全部通过 `verify_i18n.py`）与本地 `Sumly.storekit` 配置全面对齐宏观深度看板与新定价（**¥88/年 · 折合 ¥7.33/月 · 省 59%** / **¥18/月**）。
2. **远程配置向后兼容升级（`sumly_go` + `sumly_admin` + `sumly_ios`）**：
   - 新增 `membership_paywall.macro_requires_membership` 字段（安全默认 `true`），完全兼容线上 `1.0.7` 老版本（不改动线上旧配置即可让 `1.0.8` 独立启用宏观会员门禁与「我的」页会员入口，不影响线上 `1.0.7` 老用户）。

## 构建与 TestFlight 内测核实

- 打包与上传方式：通过标准入口 `PATH="/usr/bin:$PATH" make upload`（`scripts/upload_app_store.sh` → `scripts/upload_signed_ipa.py`）本地 `Release` 归档、本地签名导出 IPA，经 JWT API 分片上传（3/3）并完成 Apple 处理。
- 本地签名 IPA 路径：`sumly_ios/build/ipa-b72/Sumly.ipa`
- IPA SHA-256：`870007fc53e9096443013e458d82041c9091579df7eb39db58fdef43568fc6f2`
- Apple Build ID / Upload Reservation ID：`8b20f288-75ef-4752-9b0e-6c2a16906629`
- Apple 端最终核实结果：
  - `processingState`：`VALID`
  - `buildAudienceType`：`APP_STORE_ELIGIBLE`
  - `usesNonExemptEncryption`：`false`
  - `expired`：`false`
  - `internalBuildState`：`IN_BETA_TESTING`
  - `externalBuildState`：`READY_FOR_BETA_SUBMISSION`（未触发外部分发，亦未改动线上在售版本 `1.0.7`）
  - 内部测试组「测试」（`f079109b-a665-463e-add4-5359f91dbe47`）：`isInternalGroup=true`、`hasAccessToAllBuilds=true`（自动分发），已确认包含构建 **`72`**。

## App Store Connect 商务资质与订阅商品核实

- **商务协议核实（已就绪）**：付费 App 协议（2026-11-22 ～ 2027-08-06，有效）、免费 App 协议（有效）、收款银行账户（中国大陆 CNY/USD，可用）、美国税务 `W-8BEN`（使用中）、国务院令第 810 号合规（有效）。
- **订阅群组**：`Sumly Membership`（ID `22604950`），已补齐 6 语种本地化（`zh-Hans` / `en-US` / `es-ES` / `fr-FR` / `pt-BR` / `ja`）。
- **记金年度会员**（`com.oryjk.sumly.membership.yearly`，ID `6837923490`）：
  - 定价：已更新全 175 地区（中国大陆 **¥88.00/年**，美国 **USD 12.99/年**，日本 **JPY 2,000/年**）；
  - 本地化：6 语种全部更新为宏观深度看板表述；
  - 审核截图：`aa2dc9d4-b2d1-44f0-8044-e1100b5a6668`（`1290×2796` 无 Alpha RGB PNG，`COMPLETE`）；
  - 当前状态：**`READY_TO_SUBMIT`**（待随新 App Store 版本一起提交审核）。
- **记金月度会员**（`com.oryjk.sumly.membership.monthly`，ID `6837923614`）：
  - 定价：已更新全 175 地区（中国大陆 **¥18.00/月**，美国 **USD 2.99/月**，日本 **JPY 500/月**）；
  - 本地化：6 语种全部更新为宏观深度看板表述；
  - 审核截图：`3b4bbb51-69f8-4a55-bcce-f7d8ca0848e8`（`1290×2796` 无 Alpha RGB PNG，`COMPLETE`）；
  - 当前状态：**`READY_TO_SUBMIT`**（待随新 App Store 版本一起提交审核）。

## 验证记录

- Go 后端：`go test -count=1 ./...`、`go vet ./...` 全部通过；
- 管理后台（`sumly_admin`）：`npm run build`（`tsc -b && vite build`）通过；
- iOS 客户端：
  - `python3 scripts/verify_i18n.py`：6 语种 1,861/1,861 全绿通过；
  - `make test-auth`：35/35 通过；
  - `xcodebuild test`（iPhone 17 模拟器，`-parallel-testing-enabled NO`）：17 个测试套件共 **437 项单测全部通过**；
  - 新版暗黑金付费墙（¥88/年 · ¥18/月、宏观深度权益与 3.1.2 合规页脚）已导出并目视核验。
