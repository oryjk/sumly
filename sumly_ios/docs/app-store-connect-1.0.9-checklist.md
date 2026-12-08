# App Store Connect 1.0.9 商业化与 ASO 手动配置清单

> 本文档列出 `1.0.9` 上架涉及的 4 项 App Store Connect 配置；**第 1～4 项已全部通过 App Store Connect JWT API 自动完成**（详见 [`app-store-release-1.0.9-76.md`](./app-store-release-1.0.9-76.md)），仅剩最后一步在网页端合并勾选内购/订阅并点击「提交以供审核」（因 Apple 公开 API 强制要求中国大陆 ICP 备案确认及首个非消耗型 IAP/首次订阅在网页端随版本一并提审）。

---

## 1. 给年卡配置 3 天免费试用（Introductory Offer）

- [x] 进入 **App Store Connect -> 记金 -> 订阅（Subscriptions）-> 订阅群组 `Sumly Membership`（ID: `22604950`）**（已由 API 完成）
- [x] 点击年度订阅商品 `com.oryjk.sumly.membership.yearly`（参考名称：`Sumly Membership Yearly`，ID：`6837923490`）
- [x] 进入 **订阅价格（Subscription Prices）-> 推介促销优惠（Introductory Offers）-> 点击 `+`**：（已通过 API 为全部 175/175 地区创建 `FREE_TRIAL` / `THREE_DAYS` / `1`）
  - **国家或地区**：已配置全部 175 个国家/地区
  - **优惠类型**：`免费试用（Free Trial）`
  - **持续时间**：`3 天（3 Days）`
  - **生效时间**：立即生效（不设结束日期）
- [x] 核对本地化描述（已通过 API 同步 6 语种描述并更新新版年卡审核截图 `52278cc6-aa6c-46cf-a077-c20c1e0ab4b9`）：
  - `zh-Hans` 显示名称：`记金年度会员`｜描述：`解锁宏观看板、无限账本持仓、CSV导出、无水印海报与多条提醒`（30 字）
  - `en-US` Display Name：`Annual Membership`｜Description：`Macro dashboards, unlimited ledgers, CSV & alerts`（49 chars）

---

## 2. 新建非消耗型商品「终身会员」并关联到 1.0.9 版本

- [x] 已通过 API 创建非消耗型项目 `com.oryjk.sumly.membership.lifetime`（ID: `6844615791`，状态 `READY_TO_SUBMIT`，全 175 地区上架）
- [x] 选择类型：**非消耗型项目（Non-Consumable）**
  - **参考名称（Reference Name）**：`Sumly Membership Lifetime`
  - **产品 ID（Product ID）**：`com.oryjk.sumly.membership.lifetime`
  - **家人共享（Family Sharing）**：关闭（与 `Sumly.storekit` 中 `familyShareable: false` 一致）
- [x] 设置价格（已通过 API 配置）：
  - **基准/美区（United States）**：`$39.99`（欧美等海外市场跟随美区自动等价）
  - **中国大陆（China mainland）**：单独调整为 `¥128.00`（早鸟终身买断价）
- [x] 填写 App Store 本地化信息（已通过 API 写入全部 6 语种）：
  - `zh-Hans`：显示名称 `记金终身会员`｜描述 `一次买断永久解锁记金全部会员高阶功能，无需续费`（23 字）
  - `en-US`：Display Name `Lifetime Membership`｜Description `One-time purchase for permanent Sumly Pro access`（48 chars）
- [x] 上传 **审核截图**（已通过 API 上传 1290×2796 RGB 无 Alpha 终身买断审核图，ID：`660a40f9-7477-49d4-afc5-44743018629a`，`COMPLETE`，商品状态 **`READY_TO_SUBMIT`**）
- [ ] **唯一剩余手动步骤**：打开 **1.0.9 版本页面 -> App 内购买项目和订阅（In-App Purchases and Subscriptions）**，将 `com.oryjk.sumly.membership.lifetime`、`com.oryjk.sumly.membership.yearly`、`com.oryjk.sumly.membership.monthly` 勾选关联到 `1.0.9 (76)` 并点击「提交以供审核」（同步确认中国大陆 ICP 备案提示）

---

## 3. 调整年卡美区/欧美参考价至 `$19.99/年`（中国大陆维持 `¥88/年`）

- [x] 已通过 API 更新 **订阅 -> `Sumly Membership` -> `com.oryjk.sumly.membership.yearly`（`6837923490`）-> 订阅价格（175 地区）**
- [x] 价格已生效并核验：
  - **美国（United States）** 及 173 个海外地区调整为 **`$19.99 / 年`**（生效日 `2026-12-08`）
  - **中国大陆（China mainland）** 保持 **`¥88.00 / 年`** 不变
  - 现有订阅用户已勾选 **保留当前价格（`preserveCurrentPrice: true`，美区老订阅维持 `$12.99`）**

---

## 4. 同步 6 国新版 ASO 元数据与 1.0.9 审核说明

> 6 国新版元数据已完成去「完全免费/无订阅付费墙」合规改写、关键词去重及苹果字符上限校验，源文件如下：
> - 简体中文（含 `reviewNotes`）：[`sumly_ios/docs/app-store-metadata-zh-Hans.json`](./app-store-metadata-zh-Hans.json)
> - 英文 / 西语 / 法语 / 葡语 / 日语：[`sumly_ios/docs/app-store-metadata-i18n.json`](./app-store-metadata-i18n.json)

- [x] 已通过 API 在 **App 信息（App Information）** 中同步全部 6 国新版 **名称（Name）** 与 **副标题（Subtitle）**（6/6 HTTP 200）
- [x] 已通过 API 在 **1.0.9 版本页面** 中同步全部 6 国新版 **宣传文本（Promotional Text）**、**关键词（Keywords）**、**描述（Description）** 与 **此版本的新增内容（What's New）**（6/6 HTTP 200）
- [x] 已通过 API 将 `app-store-metadata-zh-Hans.json` 中的 `reviewNotes` 写入 **App 审核信息 -> 备注（Review Notes）**（`59fdc90c-fcfe-4b01-88e9-99d32a85ed72`，HTTP 200）

### 6 国 ASO 字符长度核对表（已通过脚本校验）

| 语言 (Locale) | 名称 `Name` (≤30) | 副标题 `Subtitle` (≤30) | 关键词 `Keywords` (≤100) | 宣传文本 `Promo` (≤170) | 描述 `Desc` (≤4000) | 更新说明 `WhatsNew` (≤4000) |
|---|---:|---:|---:|---:|---:|---:|
| `zh-Hans` | 17 | 17 | 93 | 109 | 1448 | 212 |
| `en-US` | 29 | 28 | 91 | 156 | 3714 | 522 |
| `es-ES` | 29 | 27 | 98 | 152 | 3543 | 542 |
| `fr-FR` | 29 | 28 | 98 | 146 | 3686 | 541 |
| `pt-BR` | 29 | 26 | 99 | 158 | 3485 | 530 |
| `ja` | 21 | 25 | 94 | 123 | 1682 | 242 |

### 各语种新标题与副标题速查

| Locale | Name | Subtitle |
|---|---|---|
| `zh-Hans` | `记金 - 黄金记账与金价回本计算器` | `金条金豆金饰积存金·工费与回收估算` |
| `en-US` | `Sumly: Gold Portfolio Tracker` | `Bullion Value, Spot & Profit` |
| `es-ES` | `Sumly: Cartera y Valor de Oro` | `Lingotes, Spot y Coste Real` |
| `fr-FR` | `Sumly : Cours & Suivi de l'Or` | `Lingots, Bijoux & Seuil Réel` |
| `pt-BR` | `Sumly: Ouro, Carteira e Valor` | `Barras, Joias e Custo Real` |
| `ja` | `Sumly：金・ゴールド資産管理＆相場計算` | `現物地金・純金積立・ジュエリーの損益分岐と買取試算` |
