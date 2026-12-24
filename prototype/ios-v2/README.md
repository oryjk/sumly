# 记金 iOS 设计预览 02

[内网预览](http://172.16.60.233/sumly/ios-v2/)使用独立的静态 HTML、CSS、JavaScript 和内嵌 SVG。它不参与 iOS 或小程序构建。

- 桌面默认多屏，可独立操作各个页面。选「单屏体验」可专注查看一个页面。手机默认单屏，点左上角「记金」选择页面。
- 链接片段由页面和模式组成，例如 `#holdings/compare`、`#edit/single`、`#user/gallery`。页面名称见 `model.js` 中的 `labels`。
- 前后对比的左侧复用 `../mini-preview/compare/ios/after/` 中的七张 iPhone 17 模拟器截图，基准为 iOS 1.0.12（98）`54bb1c1`。右侧可交互。进入没有对应截图的页面时，左侧标为参考。
- 示例行情、宏观数据和日历盈亏用于展示排版。模拟账本可增改记录、赠卖和导出。各屏共用内存数据，刷新或重置会清空修改。登录、购买、同步、语言和通知等仅演示界面。请使用虚构数据。

本地可在仓库根目录运行 `python3 -m http.server 5380 --bind 127.0.0.1 --directory prototype`，访问 `http://127.0.0.1:5380/ios-v2/`。旧版截图由内网 Nginx 提供，未纳入此目录。

静态预览来自 `main`。部署时在 Nginx 目录的 `build.json` 记录原型版本、构建标识和完整提交 SHA。

## 墨绿与黑金配色对比 03

[内网配色对比](http://172.16.60.233/sumly/ios-themes/#home/duo)沿用预览 02 的页面和布局。桌面默认并排，手机默认黑金单屏。点顶部「墨绿」「并排对比」「黑金」可保留当前页面切换模式。

- 并排模式 `#holdings/duo` 左侧墨绿、右侧黑金。两边共用页面状态，联动滚动、输入、图表选点与记账操作。单屏模式为 `#holdings/green` 或 `#holdings/gold`。
- 本地启动方法同上，打开 `http://127.0.0.1:5380/ios-v2/themes.html`。配色覆盖集中在 `themes.css` 中，应用于右侧或黑金单屏。
- Nginx 的 `ios-themes/` 使用 `themes.html` 作为 `index.html`，同目录放置样式、脚本与构建记录。原有 `ios-v2/` 预览独立保留。

## 精简配色对比 04

[默认精简](http://172.16.60.233/sumly/ios-themes-04/#holdings/duo)与[显示装饰](http://172.16.60.233/sumly/ios-themes-04/?detail=1#holdings/duo)使用同一份页面和数据。顶部「精简」开关同时控制墨绿和黑金两侧，切换无需刷新。样式在 `plain.css`，保留含数据含义的图表、进度和涨跌色。

本地入口仍为 `themes.html`。Nginx 另挂 `ios-themes-04/`，按 03 同样方式部署，原 03 地址保留。

## 黑金版底栏对比 05

[并排预览](http://172.16.60.233/sumly/ios-tabbar/#holdings/duo)左侧沿用 04 的黑金底栏，右侧参考 iOS 1.0.12（98）的 `GoldFloatingTabBar` 和 `GoldTabBarLayout`，用浏览器绘制悬浮胶囊和独立加号。两侧同步导航、滚动和示例数据。手机可通过「当前底栏」和「悬浮底栏」单屏切换。

本地打开 `tabbar.html`，单屏链接片段为 `#home/current` 和 `#home/floating`。部署到独立的 `ios-tabbar/` 目录时使用 `tabbar.html` 作为 `index.html`，保留同目录的 CSS 和 JS 文件及构建记录。

## 精简黑金与悬浮底栏 06

[打磨版](http://172.16.60.233/sumly/ios-blackgold/)沿用 05 右侧的悬浮底栏。桌面默认多屏，手机默认单屏。可从页面顶部切换至[前后对比](http://172.16.60.233/sumly/ios-blackgold/#holdings/duo)，左边是 05 的精简黑金悬浮版，右边是 06。两边共用示例账本，按内容长度同步滚动进度。

行情图按住拖动可查看示例时间和价格。持有页点金价可切换估值口径。记一笔会在确认按钮旁显示总成本。四个主页面分别记住选项和滚动位置，再点当前标签回到顶部。报价、日期和日历盈亏均为演示数据。

本地入口为 `polish.html`。部署时在独立的 `ios-blackgold/` 使用该文件作为 `index.html`，保留同目录的 CSS、JS 和构建记录。
