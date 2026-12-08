# App Store Connect 1.0.9 商业化与 ASO 手动配置清单

> 本文档列出 `1.0.9` 提交审核前需在 **App Store Connect 网页端** 手动完成的 4 项配置（其余 StoreKit 2 逻辑、本地 `.storekit` 测试配置与 6 语种元数据文件均已在代码仓库就绪）。

---

## 1. 给年卡配置 3 天免费试用（Introductory Offer）

- [ ] 进入 **App Store Connect -> 记金 -> 订阅（Subscriptions）-> 订阅群组 `Sumly Membership`（ID: `22604950`）**
- [ ] 点击年度订阅商品 `com.oryjk.sumly.membership.yearly`（参考名称：`Sumly Membership Yearly`）
- [ ] 进入 **订阅价格（Subscription Prices）-> 推介促销优惠（Introductory Offers）-> 点击 `+`**：
  - **国家或地区**：选择所有已上架地区（或按需勾选全选）
  - **优惠类型**：`免费试用（Free Trial）`
  - **持续时间**：`3 天（3 Days）`
  - **生效时间**：立即生效（不设结束日期）
- [ ] 核对本地化描述（可选同步更新为包含宏观看板、无限账本/持仓、CSV 导出、无水印海报与多条提醒的客观描述，注意 ASC 订阅描述限制为 55 字符以内）：
  - `zh-Hans` 显示名称：`记金年度会员`｜描述：`解锁宏观看板、无限账本持仓、CSV导出、无水印海报与多条提醒`（30 字）
  - `en-US` Display Name：`Annual Membership`｜Description：`Macro dashboards, unlimited ledgers, CSV & alerts`（49 chars）

---

## 2. 新建非消耗型商品「终身会员」并关联到 1.0.9 版本

- [ ] 进入 **App Store Connect -> 记金 -> App 内购买项目（In-App Purchases）-> 点击 `+`**
- [ ] 选择类型：**非消耗型项目（Non-Consumable）**
  - **参考名称（Reference Name）**：`Sumly Membership Lifetime`
  - **产品 ID（Product ID）**：`com.oryjk.sumly.membership.lifetime`
  - **家人共享（Family Sharing）**：关闭（与 `Sumly.storekit` 中 `familyShareable: false` 一致）
- [ ] 设置价格（**价格表 / Price Schedule**）：
  - **基准/美区（United States）**：`$39.99`（欧美等海外市场跟随美区汇率档位）
  - **中国大陆（China mainland）**：单独调整为 `¥128.00`（早鸟终身买断价）
- [ ] 填写 App Store 本地化信息（至少填写 `zh-Hans` 与 `en-US`，描述需 ≤ 55 字符）：
  - `zh-Hans`：显示名称 `记金终身会员`｜描述 `一次买断永久解锁记金全部会员高阶功能，无需续费`（23 字）
  - `en-US`：Display Name `Lifetime Membership`｜Description `One-time purchase for permanent Sumly Pro access`（48 chars）
- [ ] 上传一张 **审核截图**（如 1.0.9 会员弹窗选中「早鸟终身买断」的模拟器截图），使商品状态变为 **准备提交（Ready to Submit）**
- [ ] **关键步骤**：打开 **1.0.9 版本页面 -> App 内购买项目和订阅（In-App Purchases and Subscriptions）**，将新建的 `com.oryjk.sumly.membership.lifetime` **手动关联到 1.0.9 版本** 后再提交审核（首次提审的 IAP 必须随 App 版本一同提交）

---

## 3. 调整年卡美区/欧美参考价至 `$19.99/年`（中国大陆维持 `¥88/年`）

- [ ] 进入 **订阅 -> `Sumly Membership` -> `com.oryjk.sumly.membership.yearly` -> 订阅价格（Subscription Prices）**
- [ ] 点击 **管理价格（Manage Pricing / Add Subscription Price Change）**：
  - 将 **美国（United States）** 及欧美主要地区基准价调整为 **`$19.99 / 年`**（及对应币种等价档位）
  - 确认 **中国大陆（China mainland）** 保持 **`¥88.00 / 年`** 不变（不覆盖中国大陆现行定价）
  - 现有订阅用户处理方式：建议选择 **保留当前价格（Preserve Current Price）**，保护早期老用户

---

## 4. 同步 6 国新版 ASO 元数据与 1.0.9 审核说明

> 6 国新版元数据已完成去「完全免费/无订阅付费墙」合规改写、关键词去重及苹果字符上限校验，源文件如下：
> - 简体中文（含 `reviewNotes`）：[`sumly_ios/docs/app-store-metadata-zh-Hans.json`](./app-store-metadata-zh-Hans.json)
> - 英文 / 西语 / 法语 / 葡语 / 日语：[`sumly_ios/docs/app-store-metadata-i18n.json`](./app-store-metadata-i18n.json)

- [ ] 在 App Store Connect 的 **App 信息（App Information）** 中同步 6 国新版 **名称（Name）** 与 **副标题（Subtitle）**
- [ ] 在 **1.0.9 版本页面** 中同步 6 国新版 **宣传文本（Promotional Text）**、**关键词（Keywords）**、**描述（Description）** 与 **此版本的新增内容（What's New）**
- [ ] 将 `app-store-metadata-zh-Hans.json` 中的 `reviewNotes` 粘贴至 **App 审核信息 -> 备注（Review Notes）**（已明确说明 3 天免费试用、终身买断、游客免登录购买/恢复符合 Guideline 5.1.1(v)，以及老用户数据永不锁定）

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
