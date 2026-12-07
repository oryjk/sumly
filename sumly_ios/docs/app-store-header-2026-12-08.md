# 记金 App Store 产品页背景发布

2026-12-08（北京时间），通过 App Store Connect 网页端完成。

## 来源与同步

- 项目分支：`main`。操作前 fetch 并执行安全快进同步，结果为 Already up to date；本地与 `origin/main` 均为 `d919125dd1be798c2a340bb5dbe148a67b03bfec`。
- 复用已提交、已推送的[黑金通用素材](../../design/sumly-app-store-universal.png)，素材提交为 `f15043e898f4fee6cd162c6f2819293050597ba5`，已确认属于 `origin/main` 历史。
- PNG：5244 × 2950，RGB，无透明通道。SHA-256：`396844d339e1710558984c9779f1b0c4b97901d9503778347dc4e8e882673ec4`。
- 保留操作前已有的 `sumly_go/.env.example` 修改与未跟踪文件，本次未修改应用源码或二进制。

## 发布结果

- App：记金 / Sumly，App ID `6813884595`，Bundle ID `com.oryjk.sumly`。
- 素材 ID：`b1400019-623a-80b3-8005-f8fb1268a6c5`。
- 素材已于 2026-12-04 独立送审，审核单 `fb2be462-6a99-4958-acf3-1e1388e108f6`；本次网页实查状态为「已获批」。
- 在当前「可分发」版本 **1.0.7（69）** 的简体中文「标题与搜索」区域，浏览已批准素材，选择该图并执行「发布标题更新」。该版本原始构建源码为 `main` 上的 `b71bde412f7b29249354e4c4e98bc268a63c6152`。
- 发布后主语言标题素材从 `0/1` 变为 `1/1`；重新加载网页后仍显示 `1/1 个标题素材`，确认设置已保存。
- 英语（美国）页面显示「使用简体中文标题素材」。Apple「设备预览」中的英文 iPhone 产品页已显示黑金背景，中央金条完整，裁切正常。
- **1.0.8 仍为「正在等待审核」**，本次未撤回或替换其审核项目，未重复上传 IPA。
- 本次核验覆盖 App Store Connect 发布状态与设备预览，未在真机 App Store 客户端独立核验公开页面。

## 说明

复用获批素材，可以直接更新已上架版本的标题区域，无须重新上传构建。操作入口及流程见 [Apple：管理 App Store 素材](https://developer.apple.com/help/app-store-connect/manage-app-information/manage-your-app-store-assets)。

本次仅记录商店素材发布，检查文档 diff 和素材校验和，不触发代码测试、版本递增或 TestFlight 上传。
