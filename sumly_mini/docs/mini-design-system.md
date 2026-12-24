# sumly_mini 设计系统（mini-design-system）

记金小程序与 H5 共用「**深色 + 金**」金融资产主题，视觉基准为 iOS 端 `../sumly_ios/Sumly/Sources/DesignSystem/GoldTheme.swift`。涨跌配色遵守国内习惯：**红涨（`--gold-up` / `--gold-color-up`）、绿跌（`--gold-down` / `--gold-color-down`）**。结构约定见 [`mini-architecture.md`](./mini-architecture.md)。

`src/styles/gold-tokens.css` 是三层 Design Token 的唯一事实源（由 `App.vue` 全局导入，并向下兼容保留 `src/uni.css` 中的原有 `--gold-*` 别名）；本文件说明分层规则、布局责任、组件契约与跨端约束，具体取值以 token 文件为准。

## Token 三层

```text
primitive（--gold-primitive-*）   原始色板与尺寸刻度，禁止在页面和组件中直接引用
   ↓
semantic（--gold-*）              语义别名，结构 UI 统一引用这一层
   ↓
component（--gold-component-*）   组件级复合契约（卡片、输入框、胶囊、底栏等）
```

覆盖八个维度，引用规则：

- **颜色**：`var(--gold-color-*)`（及向后兼容的 `--gold-bg`、`--gold-card`、`--gold-accent`、`--gold-ink`、`--gold-muted`、`--gold-up`、`--gold-down` 等别名）。新增页面与组件必须引用 token，禁止新增散落 hex；需要新色值时先加 primitive，再建 semantic 别名。
- **间距**：`var(--gold-space-<rpx>)` 数字刻度（如 `--gold-space-8`、`--gold-space-12`、`--gold-space-16`、`--gold-space-24`、`--gold-space-32`）。
- **字号**：`var(--gold-font-<rpx>)` 数字刻度（如 `--gold-font-22`、`--gold-font-24`、`--gold-font-26`、`--gold-font-28`、`--gold-font-32`、`--gold-font-40`）。
- **行高**：`var(--gold-leading-*)`。
- **圆角**：`var(--gold-radius-*)`（`xs` / `sm` / `md` / `lg` / `xl` / `round` 及既有语义别名 `--gold-radius-card`、`--gold-radius-holding`、`--gold-radius-input`、`--gold-radius-range`）。
- **边框/分割线**：`var(--gold-border-*)`、`var(--gold-hairline)`、`var(--gold-stroke)`。
- **阴影**：`var(--gold-shadow-*)`。
- **字重**：`var(--gold-weight-*)`。

### 机器审计与存量收敛

`scripts/style-token-audit.test.mjs`（随 `bun test` 自动执行）对 `src/pages/**/*.vue` 与 `src/components/**/*.vue` 做机器守护：

1. **字号 / 内边距 / `gap` / 圆角**：新文件一律禁止硬编码数字（安全区 `calc(... env(safe-area-inset-*))` 与 `0` 除外）；存量未迁移文件的硬编码数按文件登记在 `LEGACY_OFF_SCALE` 中，**只许减不许增**，清理后同步调小名额。
2. **禁止直接引用第一层原始变量**：`.vue` `<style>` 中禁止出现 `--gold-primitive-*`。
3. **禁止属性选择器 `[disabled]`**：触发微信 WXSS 警告，应改用修饰 class（原生 `disabled` 属性仍保留以约束交互）。
4. **单文件行数上限**：`.vue` 文件不超过 600 行。
5. **展示组件边界**：展示组件不直接调用 `uni.showModal`（确认弹窗归页面层编排）；运行时代码禁止浏览器 DOM / Web Storage API。

**颜色例外**：图表绘制色（如 K 线/折线 Canvas 渐变填充）或业务装饰色不属于结构 UI token，可在相邻注释标注 `decorative`。

## 布局责任与 mp-weixin 样式陷阱

跨组件布局由**父级 wrapper** 负责，子组件不自我布局。小程序端 uni-app 组件编译为微信自定义组件，存在宿主节点与样式隔离（默认 `styleIsolation: isolated`），以下写法 H5 正常、小程序静默失效：

1. **不要用 `custom-class` + 父级 scoped 样式给子组件根节点做布局**：父级选择器带作用域 id 且被组件样式隔离挡住，整条规则失效。布局类应加在自己模板内的包裹 `view` 上。
2. **flex 行容器里子组件宿主节点收缩为内容宽**：子组件内部 `width: 100%` 无法撑满，应由 flex 容器侧解决（`flex-direction: column` + `align-items: stretch`）。
3. **不要在自定义组件标签上写 `class` 期望改写内部根节点背景/边框**：小程序里该 class 落在宿主节点而非内部根 view；需要外观变体时通过组件 prop 暴露。
4. **H5 桌面端适配**：uni-app H5 下 `750rpx = 100vw`，通过 `@media (min-width: 768px)` 收敛为居中手机宽度列（480px）。
5. **通用原则**：H5 显示正常不代表小程序正常，跨组件宽度/布局样式必须在 mp-weixin 端实际验证。

## 组件契约

- 跨页面通用组件放 `src/components/`，命名带 `Gold` 前缀（如 `GoldInput`、`GoldTabBar`）；页面专属组件放 `src/pages/<domain>/components/`。
- **运行时 Vue 组件必须直接从 `.vue` 文件导入**（例如 `import GoldInput from "@/components/GoldInput/GoldInput.vue"`），禁止经 barrel 文件二次导出，防止 mp-weixin 遗漏 `usingComponents`。
- 展示组件只通过 `props` 接收数据、`emits` 发出意图，不依赖 `src/api/**` 与认证存储。
- 底部导航与中央添加入口统一走 `src/stores/navigation.ts` 的注册路径，页面不硬编码跳转地址。

## 小程序弹框滚动锁

微信小程序里如果弹框、底部 sheet、全屏 mask 打开后需要禁止底层页面滚动，优先使用真正页面入口里的 `page-meta` 做页面级锁：

```vue
<page-meta :page-style="pageLockStyle" />
```

```ts
const pageScrollLocked = ref(false);
const pageLockStyle = computed(() => (pageScrollLocked.value ? "overflow: hidden;" : ""));
```

注意：
1. `page-meta` 必须放在 `src/pages/**` 注册的真正小程序页面文件里。
2. 弹框逻辑在子组件中时，子组件不要自己写 `page-meta`，应通过 `emit` 通知父页面切换 `pageScrollLocked`。
3. mask 仍需配合 `@touchmove.stop.prevent`，弹框内容区使用 `@touchmove.stop`，防止触摸事件穿透到底层。

## 跨端约束

- 统一使用 `uni.*` API，禁止直接调用 `wx.*`；禁止浏览器 DOM API（`document.*`、`window.*`、`localStorage`、`sessionStorage`、`querySelector` 等）。
- 微信专属能力（`uni.login` 换 code、订阅消息、`open-type` 等）必须用条件编译 `#ifdef MP-WEIXIN` / `#ifndef MP-WEIXIN` 隔离，并提供 H5 降级路径。
- 样式统一 `rpx`（H5 `@media (min-width: 768px)` 桌面收敛规则除外）；不用 `:hover`，改用 `hover-class`。
- 新增或修改动效时仅动画 `transform` 与 `opacity`，避免小程序重排卡顿。

## 双端对照预览

先在 iOS 验证视觉和组件状态，再将样式与交互同步到小程序和 H5。第 06 版统一使用纯色面板、线性图标和独立加号的悬浮导航，攒金盒用目标进度条展示。微信端四个主页面使用自定义导航，正文需避开右上角胶囊。

以下命令在 `sumly_mini` 下构建内网审查用 H5。

```sh
VITE_UI_PREVIEW=true VITE_USE_MOCK=true VITE_PUBLIC_BASE=/sumly/mini-preview/app/ bun run build:h5
```

- 将 `preview/index.html` 放在预览根目录，将 `dist/build/h5/` 的内容放在其 `app/` 下。页面通过 hash 路由运行，不需要改写其他站点的请求。
- `ios06/` 存放 iOS 1.0.12（99）的模拟器示例截图，文件名为 `home.png`、`holdings.png`、`calendar.png`、`user.png`、`edit.png`。仅使用示例账本，不提交截图和构建产物。
- 浏览器第一次打开时写入示例账本，后续保留本机修改。预览用 `preview:sumly:` 键前缀，接口及反馈附件使用模拟数据。普通构建不设置 `VITE_UI_PREVIEW`。

### 第 06 版小程序与 iOS 对照

[双端对照页](http://172.16.60.233/sumly/mini-preview/) 随左侧 H5 主页面切换右侧截图。窄屏可通过顶部按钮切换。H5 使用独立示例账本和模拟行情，两边的数值和系统导航区域会有差异。

- 行情默认展示分时线。图表设置收纳技术指标、更多周期和区间统计。隐私遮罩开启时同步隐藏保本线与买入标记。
- 持有页从标题旁切换或新建账本。点筛选可以搜索、排序和赠卖，长按持仓进入批量管理。价格提醒跳到所选持仓的提醒设置，沿用小程序前台监测范围。
- 日历沿用小程序的 UTC 日期键，按所选账本与已有的人民币日线收盘价估算个人盈亏，缺行情的日期留空。伦敦金日线沿用行情页的当前汇率折算。筛选交易类型与关键词只影响事件列表和事件标记。大盘显示收盘价，温度直接展示后端历史观测。点日期后可补记当日持仓。
- 「我的」遵循小程序审核态与权益可见性配置。记一笔与计算器共用克重快捷输入，记一笔底部固定显示成本和提交按钮。

### 2026-12-24 优化前后对比

[内网对比页](http://172.16.60.233/sumly/mini-preview/compare/) 按平台和页面展示两版截图，支持并排与拖动分界线。版本来自 `main`，本次只更新预览站点。

| 平台 | 优化前 | 优化后 | 截图条件 |
| --- | --- | --- | --- |
| 小程序 H5 0.1.0（100） | `975a693` | `2ceef76` | Chromium，390 × 844，2 倍像素密度，14 组 |
| iOS | 1.0.11（97）`48812ea` | 1.0.12（98）`54bb1c1` | iPhone 17 模拟器，402 × 874，3 倍像素密度，7 组 |

H5 保留两版各自的页面、导航与样式。旧版构建借用新版的演示启动入口、模拟行情和示例账本，浏览器时间固定为北京时间 2026 年 12 月 24 日 15 时 30 分。iOS 使用同一组渲染测试的模拟数据，行情展示图表组件。各平台分别比较，平台之间的账本和行情数值不同。

在预览根目录下部署 `compare/index.html`。同级的 `h5` 与 `ios` 目录分别包含 `before` 和 `after` 两个子目录，文件名为页面键加 `.png`。截图只随内网静态站点部署。

### 2026-12-24 第 06 版内网预览记录

| 项目 | 版本与构建号 | 分支 | 源码 SHA |
| --- | --- | --- | --- |
| 小程序与 H5 | 0.1.0（100） | `main` | `c530a2d595778a45e484bdb2fee5cdaeca2f2d46` |
| 对照用 iOS 截图 | 1.0.12（99） | `main` | `ba4578926eb516bb8d403ed9fa660b63cab04a8a` |

微信端使用离线构建校验，未申请新审核版本、上传微信或提审。622 项测试、类型检查、依赖边界、组件注册、生产 API 地址校验、普通 H5 与演示 H5 构建通过。微信开发者工具服务端口关闭，未核验微信模拟器与真机。

Nginx 预览逐文件核对 67 个文件，历史对比页保留。Chromium 以 390 × 844、2 倍像素密度对比改版前后的五页深色界面，变化像素占比为行情 62.3%、持有 50.9%、日历 55.4%、我的 50.3%、记一笔 46.1%。另检查 320 像素窄屏和桌面双端切换。交互检查覆盖图表设置、持仓分析、赠卖弹窗、价格提醒定位、日历选日补记、年览、海报、隐私遮罩、登录弹窗和示例持仓保存。
