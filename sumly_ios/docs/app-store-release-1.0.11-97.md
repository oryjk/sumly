# App Store 1.0.11（97）提审与 TestFlight 内部发布记录

- 日期：2026-12-21（北京时间）
- 源码分支：`main`
- 源码提交：`073f1d1`（版本号升级与兼容复查；核心代码包含自已上架 `1.0.10 (88)` `e4922f2` 以来的全部变更至 `53d02ce`）
- App ID：`6813884595`（`com.oryjk.sumly`）
- App Store 版本：`1.0.11`（Version ID：`47d4e54f-b5cb-47e0-9997-41453066157a`，`releaseType=AFTER_APPROVAL`）
- 绑定构建：`1.0.11 (97)`（Build ID：`8913c8ea-c451-448b-a08b-08bdecac3cb6`，Xcode Cloud Run `#97` / `2d00d487-5e06-4b8f-a0f5-f24dbe3bde2f`，`COMPLETE / SUCCEEDED`）
- 审核单 ID：`6fcb04db-d7e9-4f98-86b6-c948de1d5e1b`（状态：**`WAITING_FOR_REVIEW`**）

## 1. 相对 1.0.10（88）的面向用户变更

1. **行情首页聚焦改造（`53d02ce`）**：移除首页底部「我的持仓」速览卡与零持仓行动卡，首屏与下滑流聚焦金价走势、黄金温度、今日盘口参考与黄金课堂；走势图「持仓」叠加（组合保本线与历史买入红点）完整保留。
2. **近 20 日市场走势形态识别（`1b469bd`、`e5c9482`）**：日线走势图支持识别箱体震荡与单边趋势，主图支持一键开关箱体虚线带，KDJ / RSI 副图提供语境提示徽章。
3. **极简极值标注与全应用适老化字号升级（`be9376b`、`349d65f`）**：走势图高低点升级为极简箭头数字标注，调大技术指标弹窗、首页、宏观、持仓与设置页字号并支持 Dynamic Type。
4. **黄金课堂云端 Markdown 升级与二级导航修复（`fe274e6`、`2fdd37f`）**：13 篇黄金科普升级为后端中/英双语 Markdown 下发与零依赖原生渲染（含离线兜底与静默刷新），修复科普弹窗二次进入黄金课堂后卡片点击无响应的问题。

## 2. 兼容复查、验证与提审核实

- **兼容清理复查**：已逐项核对 [`docs/compatibility.md`](../../docs/compatibility.md)；因 `1.0.10 (88)` 刚过审上线（`READY_FOR_SALE`），存量 `1.0.9 (79)` 及更早版本尚未退出支持，旧协议与 `quote.display == nil` 最小降级均保留并顺延至 `1.0.12` 复查。
- **商业化内购/订阅现状**：全部 3 个商品（终身 `6844615791`、年度 `6837923490`、月度 `6837923614`）已随 `1.0.10` 过审并处于 `APPROVED`，本次无需重复勾审。
- **构建与测试验证**：6 语本地化 2,236/2,236 键通过、`swift test` 39/39 通过、`iPhone 17` 模拟器串行单测 497/497 通过、`Cloud` Release 编译预检通过、真模拟器首屏与底部视觉核验通过、GitHub Actions 全绿。
- **TestFlight 内部「测试」组**：已核实构建 `97` 为 `processingState=VALID`、`internalBuildState=IN_BETA_TESTING`，且内部「测试」组（`f079109b-a665-463e-add4-5359f91dbe47`，`hasAccessToAllBuilds=true`）已包含该构建。
- **商店元数据与提审**：已通过 App Store Connect JWT API 完成 6 语（`zh-Hans`、`en-US`、`es-ES`、`fr-FR`、`pt-BR`、`ja`）`whatsNew` 更新、确认 6/6 语种继承 EULA 链接、更新 `appStoreReviewDetail`（`79d4cbbf-27b0-47de-8e8f-99375105e7bf`，`demoAccountRequired=false`），并通过 API 直接提交审核单 `6fcb04db-d7e9-4f98-86b6-c948de1d5e1b` 进入 `WAITING_FOR_REVIEW`。
