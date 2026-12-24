# 记金 iOS 设计预览 02

[内网预览](http://172.16.60.233/sumly/ios-v2/)使用独立的静态 HTML、CSS、JavaScript 和内嵌 SVG。它不参与 iOS 或小程序构建。

- 桌面默认多屏，可独立操作各个页面。选「单屏体验」可专注查看一个页面。手机默认单屏，点左上角「记金」选择页面。
- 链接片段由页面和模式组成，例如 `#holdings/compare`、`#edit/single`、`#user/gallery`。页面名称见 `model.js` 中的 `labels`。
- 前后对比的左侧复用 `../mini-preview/compare/ios/after/` 中的七张 iPhone 17 模拟器截图，基准为 iOS 1.0.12（98）`54bb1c1`。右侧可交互。进入没有对应截图的页面时，左侧标为参考。
- 示例行情、宏观数据和日历盈亏用于展示排版。模拟账本可增改记录、赠卖和导出。各屏共用内存数据，刷新或重置会清空修改。登录、购买、同步、语言和通知等仅演示界面。请使用虚构数据。

本地可在仓库根目录运行 `python3 -m http.server 5380 --bind 127.0.0.1 --directory prototype`，访问 `http://127.0.0.1:5380/ios-v2/`。旧版截图由内网 Nginx 提供，未纳入此目录。

静态预览来自 `main`。部署时在 Nginx 目录的 `build.json` 记录原型版本、构建标识和完整提交 SHA。
