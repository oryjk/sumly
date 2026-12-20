# App Store 1.0.10（84 → 88）ASO 店铺优化、EULA 补齐与提审准备记录

> 更新（2026-12-20 11:36，北京时间）：原 `1.0.10 (84)` 审核单 `0f2718fe-e49f-4278-85d5-13b1cb57b17b` 因「自动续期订阅缺少产品页 Terms of Use (EULA) 链接」被 Apple 自动机审驳回（`UNRESOLVED_ISSUES` / `REJECTED`）。已通过 App Store Connect JWT API 完成以下修复与升级：
> 1. 为 `1.0.10`（`440351c8-b8ba-407c-9deb-73d87c2ee5b3`）全部 **6 个语种**（`zh-Hans`/`en-US`/`es-ES`/`fr-FR`/`pt-BR`/`ja`）的 `description` 补齐 Apple 标准 EULA 链接（`https://www.apple.com/legal/internet-services/itunes/dev/stdeula/`）与隐私政策链接（`https://oryjk.cn/sumly/privacy`），6/6 HTTP 200 且均 ≤ 4000 字符；
> 2. 将 `1.0.10` 绑定构建由 `84` 换绑为最新 TestFlight 有效构建 **`1.0.10 (88)`**（Xcode Cloud Run `#88`，源码分支 `main`，源码提交 `e4922f2`，Build ID：`955a0419-4f11-4841-8a3b-8ae0aebd6684`，`VALID / IN_BETA_TESTING`，未重复打包）；
> 3. 已于 `2026-12-20 11:40:20`（北京时间，`2026-12-20T03:40:20.832Z`）在网页端完成重新提交并经 API 核实：审核单 `0f2718fe-e49f-4278-85d5-13b1cb57b17b`、App `1.0.10 (88)`、终身会员（`6844615791`）、年度会员（`6837923490`）、月度会员（`6837923614`）及订阅群组 `Sumly Membership`（`22604950`）已全部进入 **`WAITING_FOR_REVIEW`（正在等待审核）**。
>
> 历史记录（2026-12-19 01:07，北京时间）：首次提交审核单 `0f2718fe-e49f-4278-85d5-13b1cb57b17b`（绑定 `1.0.10 (84)` 及 4 项内购/订阅）。

- 日期：2026-12-19（北京时间）
- 源码分支：`main`
- 构建与代码追溯：
  - App Store 版本：`1.0.10`（Version ID：`440351c8-b8ba-407c-9deb-73d87c2ee5b3`，`releaseType=AFTER_APPROVAL`）
  - 绑定构建：`1.0.10 (84)`（Xcode Cloud 构建，Build ID：`dc4fdba0-1586-488e-9b8c-4dfb563ad915`，`processingState=VALID`，已复用未重复打包）
  - Build 84 对应源码提交：`436a6c4267036fa47d62d13fdf16728a64671206`（`436a6c4`，iOS 功能提交 `a7e9e5d75f5801c41ab53b07bb0efde7a2473467`，Go 后端对应提交 `03da805508e7adef4774e18c672046faab269f5e`）
  - App ID：`6813884595`（`com.oryjk.sumly`）

## 1. App Store Connect 1.0.10 全量自动化配置（已通过 JWT API 完成）

- 已创建并配置 iOS `1.0.10` 版本（`440351c8-b8ba-407c-9deb-73d87c2ee5b3`），状态 `PREPARE_FOR_SUBMISSION`。
- 已绑定 Xcode Cloud 构建 `1.0.10 (84)`（`dc4fdba0-1586-488e-9b8c-4dfb563ad915`，`VALID`）。
- 已继承主语种 `zh-Hans` 商店截图（12 张）。
- 已更新 `appStoreReviewDetail`（`57a5028b-c098-4c10-942b-bb85597e04a1`，`demoAccountRequired=false`，说明新增日线技术指标/画线、正交五支柱宏观模型、免登录核心记账与 StoreKit 2 游客购买恢复）。

### 6 语种 ASO 优化更新明细（`appInfo`: `63fcfac0-b27d-4b43-8383-49a3bf1fa2a8`，6/6 HTTP 200）

| 语种 | 新版主标题（≤30） | 新版副标题（≤30） | 关键词长度 | 重点优化说明 |
| --- | --- | --- | --- | --- |
| `zh-Hans` | `记金 - 黄金记账与金价回本` (14) | `3秒记克重工费·实时金价与温度计` (16) | 99/100 | 消除搜索结果页标题截断，突出「3 秒记克重工费 + 温度计」；重排 99 字符高意图垂类关键词（去掉与标题/副标题重复词，补齐 `水贝/周大福/积存金/K线/Au99.99/沪金/美债/宏观/小组件/日历`） |
| `en-US` | `Sumly: Gold Portfolio Tracker` (29) | `3s Bullion Log, Spot & Charts` (29) | 99/100 | 强化 3s 记账与技术图表差异化，关键词补齐 `xauusd/macd/rsi/macro/treasury/alert` |
| `es-ES` | `Sumly: Cartera y Valor de Oro` (29) | `Lingotes, Gráficos y Coste` (26) | 96/100 | 副标题加入 `Gráficos`，关键词补齐技术指标与宏观词 |
| `fr-FR` | `Sumly : Cours & Suivi de l'Or` (29) | `Lingots, Graphiques & Seuil` (27) | 95/100 | 副标题加入 `Graphiques`，关键词去重补齐 |
| `pt-BR` | `Sumly: Ouro, Carteira e Valor` (29) | `Barras, Gráficos e Custo Real` (29) | 95/100 | 副标题加入 `Gráficos`，关键词去重补齐 |
| `ja` | `Sumly：金・ゴールド資産管理＆相場` (19) | `3秒グラム記録・損益分岐・金相場チャート` (20) | 93/100 | 缩短过长标题避免截断，补充 `MACD/RSI/温度計/米国債/ウィジェット` |

- 6 语种 `promotionalText` 与 `1.0.10` `whatsNew` 均已通过 `PATCH /v1/appStoreVersionLocalizations/{id}` 更新完成（6/6 HTTP 200）。

## 2. 内购与订阅当前状态核实（强烈建议本次一并勾审）

当前线上的 3 个商业化商品在 App Store Connect 均仍处于 **`READY_TO_SUBMIT`**（尚未随线上 `1.0.9 (79)` 生效上架）：

- 终身会员（非消耗型）：`com.oryjk.sumly.membership.lifetime`（ID：`6844615791`）— `READY_TO_SUBMIT`
- 年度会员（订阅群组 `Sumly Membership` / `22604950`，含 3 天免费试用）：`com.oryjk.sumly.membership.yearly`（ID：`6837923490`）— `READY_TO_SUBMIT`
- 月度会员（订阅群组 `Sumly Membership` / `22604950`）：`com.oryjk.sumly.membership.monthly`（ID：`6837923614`）— `READY_TO_SUBMIT`

## 3. 提审 API 实测结果与网页端最终确认步骤

调用 `POST /v1/reviewSubmissions` 成功创建草稿审核单（`b9161032-1476-4a24-9575-b768afb3d248`），随后调用 `POST /v1/reviewSubmissionItems` 关联 `1.0.10`（`440351c8-b8ba-407c-9deb-73d87c2ee5b3`）时，Apple 返回与历史版本一致的公开 REST API 硬限制：

- HTTP 状态：`409 Conflict`
- 错误码：`STATE_ERROR.ENTITY_STATE_INVALID`
- 关联错误：`/v1/appIcpNumberDetails/6813884595` → `STATE_ERROR.ICP_NUMBER_MIIT_PROVIDER_NAME_MISMATCH`（`Your developer name does not match MIIT's records.`）
- 说明：Apple 公开 REST API 不提供中国大陆工信部 ICP 备案主体名确认接口，且首个非消耗型内购与自动续期订阅需在网页端随版本同单勾选提交。

### 开发者网页端 10 秒完成提交清单

1. 打开 App Store Connect 网页端 → 进入「记金」的 **`1.0.10`** 版本页（标题、副标题、关键词、宣传文本、更新日志、构建 `84`、审核备注与 12 张截图均已自动配齐）。
2. 向下滚动到「**App 内购买项目和订阅**」，点击「选择 App 内购买项目和订阅」，一并勾选：
   - `com.oryjk.sumly.membership.lifetime`（终身会员）
   - `com.oryjk.sumly.membership.yearly`（年度会员）
   - `com.oryjk.sumly.membership.monthly`（月度会员）
3. 点击「**添加以供审核**」→ 如弹出中国大陆 ICP 备案主体确认提示，按前序 `1.0.9` 方式确认后点击「**提交以供审核**」即可。
