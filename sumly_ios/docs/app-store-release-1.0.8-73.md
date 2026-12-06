# App Store 1.0.8（73）与首次订阅商品正式提审记录

- 提交时间：2026-12-06 12:49（北京时间，`2026-12-06T04:49:00.291Z`）。
- 源码分支：`main`，复用已上传并验证通过的构建 `1.0.8 (73)`（原始源码提交 SHA：`71b972f734f90a4a5a108cc9e40b472dedc860b5`，已在提审前推送至 `origin/main`；详见 [testflight-1.0.8-73.md](testflight-1.0.8-73.md)），未重新打包或重复上传 IPA。
- Bundle ID：`com.oryjk.sumly`（主 App）+ `com.oryjk.sumly.widget`（WidgetKit 扩展），版本：`1.0.8`，构建号：`73`，IPA SHA-256：`b3ff08a1b1058e5110ab729d19ad5c497d525baa7874c56a84dba57d6b106389`。

## App Store 1.0.8 版本与元数据核实

- App ID：`6813884595`
- App Store 版本 `1.0.8`（版本 ID：`17726968-ace4-41a9-b3dd-787d69b03583`）：
  - 绑定构建：`1.0.8 (73)`（Build ID：`0a0cf4ae-8b52-417d-a78d-725d7a0b0683`，`VALID` / `APP_STORE_ELIGIBLE`）
  - 发布方式：`AFTER_APPROVAL`（审核通过后自动发布）
  - 审核说明 `appStoreReviewDetail`：`59fdc90c-fcfe-4b01-88e9-99d32a85ed72`（`demoAccountRequired=false`，已写明游客/非登录态完整订阅与恢复购买审核路径）
  - 6 语种 `whatsNew` 已全部更新保存：
    - `zh-Hans`：`9af7c3be-da53-4149-804b-0c59e0c382a1`
    - `en-US`：`ff15c385-5219-4fea-848f-36034d0d6d14`
    - `es-ES`：`8c920e56-30d2-467e-989e-f7ab42784ed3`
    - `fr-FR`：`bf7fd958-ef08-4445-aa0e-2a275f6eb8d7`
    - `pt-BR`：`32a506c6-6032-41ae-834a-ece15454243a`
    - `ja`：`b52e3d4d-c691-4e56-8f02-198450b5996c`

## 正式审核单与首次订阅商品核实

- 审核单 ID：`8d6608ff-fe73-4ec7-8e61-ae7c1d16b3c3`（说明：先通过 API 创建草稿提交时发现 Apple 限制首次自动续期订阅须与版本在同一提交草稿中合并提审，已撤回单发草稿 `8e23492d-9704-4883-9359-f0a84ab831d3`，改由 App Store Connect 网页端合并全部 4 个项目一并提交）
- 审核单状态：**`WAITING_FOR_REVIEW`**（等待审核）
- 已提交项目（4/4 全部 **`WAITING_FOR_REVIEW`**）：
  1. **`iOS App 1.0.8 (73)`**（`17726968-ace4-41a9-b3dd-787d69b03583`）— `WAITING_FOR_REVIEW`
  2. **订阅群组 `Sumly Membership`**（`22604950`，6 语种）— `等待审核`
  3. **记金年度会员 `com.oryjk.sumly.membership.yearly`**（`6837923490`，全 175 地区，中国大陆 **¥88.00/年**、美区 **USD 12.99/年**，6 语种，审核截图 `aa2dc9d4-b2d1-44f0-8044-e1100b5a6668`）— `WAITING_FOR_REVIEW`
  4. **记金月度会员 `com.oryjk.sumly.membership.monthly`**（`6837923614`，全 175 地区，中国大陆 **¥18.00/月**、美区 **USD 2.99/月**，6 语种，审核截图 `3b4bbb51-69f8-4a55-bcce-f7d8ca0848e8`）— `WAITING_FOR_REVIEW`
- 真机端到端沙盒验收：已使用中国大陆沙盒账号 `shot@oryjk.cn` 在真机（iPhone 15 Pro Max）实测通过人民币 ¥88/年 展示、沙盒订阅确认与宏观深度看板自动解锁全链路。
- 线上在售版本 `1.0.7` 保持 `READY_FOR_SALE`，线上 `membership_paywall` 保持全员免费配置未惊动老版本用户；新版 `1.0.8` 通过新增 `macro_requires_membership` 默认开启宏观深度看板会员门禁。
