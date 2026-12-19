# sumly_admin - AGENTS

## 项目定位

记金（Sumly）管理后台前端，`React 19 + TypeScript + Vite + Tailwind CSS 4`，对接 `../sumly_go` 的
`/api/v1/admin/*`（响应信封 `{ code, message, data }`）。优先面向手机浏览器，桌面是同一套页面的宽屏布局；
视觉沿用记金的深炭黑加金，纯色，不用渐变。

一期范围是登录流程与用户管理（用户列表、用户详情、会员赠送/修改/撤销）。功能开关、审计日志、扩展配置、
用户反馈四个页面已随旧后台删除，需要参考旧实现时从 git 历史提交 `24e716f` 取回，之后按本架构逐个重做。
设计见 `docs/superpowers/specs/2026-12-19-admin-console-rebuild-users-design.md`；接口契约见
`../sumly_go/docs/openapi.yaml`（`Admin Users` 标签）与 `../sumly_go/docs/membership-grants.md`。

## 常用命令

```bash
cd sumly_admin
npm install
VITE_API_TARGET=http://127.0.0.1:18090 npm run dev   # 本地联调，见「本地联调」
npm test            # Node 内置测试运行器，执行 src/**/*.test.ts
npm run typecheck   # tsc -b，测试文件一并检查
npm run build       # tsc -b && vite build，产物在 dist/
```

`npm test` 靠 Node 直接运行 `.ts` 文件（`--experimental-strip-types`，22.18 起默认开启），需要 Node 22.6
及以上。类型检查走 `npm run typecheck`：根 `tsconfig.json` 只有 references、`files` 为空，
直接执行 `tsc --noEmit` 一个文件都不检查。

## 关键目录

```text
src/
  App.tsx                壳层编排：会话恢复与校验、按路由切换页面、全局提示
  styles.css             唯一样式入口，按固定顺序引入 styles/ 下的文件，并登记 Tailwind 的扫描目录
  styles/
    tokens.css           @theme inline，把 Tailwind 的语义值指向 :root 变量
    foundation.css       :root 设计 token、reset、按 data-slot 的控件外观
    shell.css            侧边栏、顶栏、内容区、登录与改密页面、断点
    users.css            用户管理页面
  components/ui/         共享组件，唯一允许写 Tailwind 工具类的目录
  components/ErrorBoundary.tsx  渲染出错时的兜底卡片（两层错误边界）
  components/auth/       登录页、强制改密页、修改密码对话框及共用部件
  layout/                AdminShell、AppSidebar；内容区的错误边界在 AdminShell 里
  features/users/        用户列表页、详情页、赠送弹层、撤销对话框、共享的用户头像及其纯逻辑模型
  lib/                   请求、会话、路由、菜单、格式化、密码规则
  api/                   接口类型与请求：auth.ts、adminUsers.ts；adminUserShape.ts 是详情与列表响应的形状守卫（带测试）
```

路径别名 `@` 指向 `src/`。

## 架构约束

- 分三层，依赖只能自上而下：
  - Token 层：`styles/tokens.css` 与 `styles/foundation.css`。颜色、字号、行高、间距、圆角、控件高度、
    侧边栏宽度、阴影等设计变量全部在这两个文件定义。
  - 组件层：`components/ui`，通用控件的唯一来源，基于 `radix-ui` 无头组件封装，`className` 用 `cn()` 合并。
    组件一律 `{...props}` 在前、`data-slot` 在后（同 `button.tsx`），调用方传入的 `data-slot` 不会盖掉组件
    自己的；`Button` 没有显式传 `type` 时默认 `button`。
  - 页面层：`features/`、`layout/`、`components/auth/`，以及 `styles/` 里的页面样式。只组合共享组件，
    用语义化类名引用 token。
- 色值与像素字面量只出现在 `tokens.css` 与 `foundation.css`；其他文件一律 `var(--…)`，缺档位先加变量，
  不在页面里写死。
- 禁止渐变：整个 `src/` 不出现 `linear-gradient`、`radial-gradient`、`conic-gradient`，也不出现 Tailwind
  的渐变工具类（`bg-gradient-to-*`、`bg-linear-to-*` 等）。
- Tailwind 工具类和任意值只在 `components/ui` 内部使用（如 `top-[50%]`、`z-[70]`）。页面代码的 `className`
  只写语义化类名，样式写到 `styles/` 对应文件并在 `styles.css` 登记。颜色与像素的任意值（如 `bg-[#…]`、
  `p-[13px]`）任何文件都不写。
- Tailwind 只扫描 `components/ui`：`styles.css` 里写的是 `@import "tailwindcss" source(none)` 加
  `@source "./components/ui"`，路径相对 `src/styles.css`。ui 之外写的工具类不会生成，文档里的类名示例也
  不会。`@source` 的路径写错时构建不报错也不警告，只是工具类全部消失，由样式规则测试检查。
- 共享组件：`button`、`badge`、`card`、`input`、`textarea`、`label`、`select`、`dialog`、`alert-dialog`、
  `separator`、`skeleton`、`empty-state`、`form-field`、`form-alert`、`toast`。页面不得手写这些通用控件；缺变体或缺样式时
  改 `components/ui` 或 `foundation.css`，不在页面里另写一份。字段下方的提示与错误用 `form-field` 的 `error`/`hint`；
  表单内的错误说明块（登录、改密、会员弹层）用 `form-alert`。
- 控件外观由 `foundation.css` 按 `data-slot`（以及 `data-variant`、`data-size`、`aria-pressed` 等状态属性）
  统一负责：高度与最小高度、圆角、边框、背景、阴影、输入框字号、聚焦与出错时的边框色、选中文字色、遮罩
  颜色，以及按钮的按下态（`aria-pressed="true"`）。这些属性不要在 `components/ui` 里再用工具类写一遍
  （`h-9`、`rounded-md`、`border`、`bg-*`、`shadow-lg` 等已经删掉，写上去也会被 foundation 盖掉：
  foundation 的规则不分层，优先于 `@layer utilities` 里的工具类）。ui 里保留的 Tailwind 类只负责布局与
  定位（`flex`、`grid`、`gap-*`、`p-*`、`fixed`、`translate-*`、`z-*`）、排版（`text-*`、`font-*`、
  `leading-*`、对齐），以及上面这些属性之外 foundation 没有画的样式（占位文字颜色、禁用态——输入框、
  文本域与 `label`、`outline-none`、输入框的过渡、文件按钮 `file:*`、`select-none`、`sr-only`）。
  页面的业务类只负责排列，不改按钮、输入框的颜色、字号与尺寸；选中态之类的差异通过
  `data-*` 属性覆盖 foundation 的变量（如 `--button-bg`），类名不从数据拼出来。
- `select.tsx` 不用工具类：触发器与面板带 `select-trigger`、`select-content` 等类名和 `data-slot`，外观
  全部在 `foundation.css`；`SelectContent` 默认 `position="popper"`，面板宽度跟随触发器。
- 以上规则由 `src/styleRules.test.ts` 锁住（随 `npm test` 运行），共 8 条：
  1. 色值字面量只出现在两个 token 文件。
  2. 全仓没有渐变。
  3. 颜色与像素不写成 Tailwind 任意值。
  4. 结构性任意值只出现在 `components/ui`。
  5. 页面代码的 `className` 不写 Tailwind 工具类。测试只认 `className="…"` 字面量，
     不要用 `cn()` 或模板字符串绕过。
  6. 非 token 样式文件不出现 px 字面量，`@media` 断点行除外。
  7. `foundation.css` 画过的每个 `[data-slot="x"]` 都必须有 `components/ui` 里的组件渲染它，
     外观规则才不会与组件脱节。
  8. `styles.css` 里每个 `@source` 目录都存在且含组件文件（Tailwind 不再自动扫描，路径写错时构建不会报错）。
- 样式规则测试失败时按规则改代码；要放宽规则，先确认不违背视觉主题再改测试。
- 弹层定位：`DialogContent` 与 `AlertDialogContent` 靠 Tailwind v4 的 `translate` 属性居中，不是 `transform`。
  页面要把弹层改成底部弹出时必须同时写 `translate: none` 与 `transform: none`，只写后者盖不掉居中偏移。
- 弹层的焦点：不用 `DialogTrigger` 的受控弹层，调用方要传 `onCloseAutoFocus` 把焦点还给触发它的按钮或一个
  稳定的目标。Radix 关闭时只聚焦 Trigger 的 ref，没有 Trigger 时焦点会落到 body。处理函数里先看归还目标是否
  存在：存在才 `preventDefault()` 并聚焦，不存在就不拦截。
- 受控弹层每次打开都应是一个新实例：需要预填当前数据、出错后还会重开的弹层（赠送、撤销）由调用方在打开时
  递增 `key`。只在关闭时的 `useEffect` 里清空也可以（`ChangePasswordDialog` 就是这样，重开的首帧本来就是
  干净的）；不要在打开时靠 `useEffect` 预填或重置，那要到第二帧才生效，而弹层没有淡入动画。
  弹层的提交回调（`onSubmit`、`onConfirm`）由调用方负责全部错误提示
  并返回布尔值，不向弹层抛出；弹层自己不接收 `onToast`。原因输入框的 `maxLength` 按 UTF-16 码元计、校验按码点计，
  含 emoji 时实际能输入的字数更少，只会比后端上限短。
- 提示条只是通知：主体不拦截点击（盖在按钮上时点击会穿透），只有关闭按钮可点。页面不要再改它的
  `pointer-events`；贴底的弹层打开期间提示条会挡住按钮时，像 `users.css` 的赠送弹层那样在手机断点内把它移到顶部。
- 断点只有两档：小于 768px 为手机（菜单收进抽屉、内容单列、控件高度 44px），768px 及以上为桌面（菜单
  常驻左侧、控件高度 36px）。尺寸差异靠 `foundation.css` 里随断点切换的 token（`--control-height`、
  `--shell-gutter` 等）自动生效；共享组件里用 `md:`，页面样式用 `@media (min-width: 768px)` 写桌面差异，
  只在手机生效的规则用 `@media (max-width: 767.98px)`。小号按钮（`size="sm"`、`icon-sm`）在手机上与默认
  尺寸一样是 44px（图标按钮 44×44），只在桌面断点内缩小到 28px（`icon-sm` 是 28×28 的正方形）。
- 手机抽屉打开时的滚动锁只靠 body 上的 `data-admin-sidebar-open` 属性加 `shell.css` 里限定在手机断点内的
  规则。不要用 JS 改 `body.style.overflow`：那样跨到桌面宽度后锁不会自动失效。

## 开发约束

- 没有路由库。`lib/routes.ts` 负责解析 pathname 与生成路径：去掉部署前缀 `/sumly/admin/` 后匹配，
  未识别的路径一律落到用户列表。`lib/useAdminRoute.ts` 用 `useSyncExternalStore` 订阅地址变化，
  快照含 pathname、search、hash，所以只改查询串也会触发重渲染。`navigate(path, state, options?)` 压栈后手动派发
  `popstate`，目标与当前地址相同时不操作；`options.replace` 为真时改用 `history.replaceState` 替换当前这条记录，
  其余行为不变。`state` 跟着这条历史记录保存（刷新后仍在），用来判断「从哪一页进来的」，详情页的返回按钮据此直接
  `history.back()`。页面跳转只走 `navigate()`，不用 `location.href`。用户操作的跳转（筛选、搜索、翻页、进详情）压栈；
  自动纠正式的跳转传 `{ replace: true }`，目前只有用户列表页越界回末页一处。`useAdminRoute()` 同时返回 `search`
  （查询串，来自同一份快照），页面要查询串时用它，不在渲染期间读 `window.location`。
- 会被列进 effect 依赖的回调必须引用稳定（`useCallback`，依赖只写真正用到的值）：页面把 `onNavigate`、
  `onUnauthorized` 这类回调列在加载 effect 的依赖里，App 每次渲染都换一个新函数的话，提示条出现或消失、
  打开对话框都会让页面清状态、闪骨架并重新请求。只当事件处理器用、不进任何 effect 依赖的回调不强制。
  页面一侧同理：从 App 接收的回调只影响「做什么」，不是重新请求的理由，需要时经 ref 读取。
- 错误边界有两层，页面不用自己 try/catch 渲染错误：`AdminShell` 的内容区一层（`components/ErrorBoundary.tsx`，
  出错时顶栏还在，可以返回、退出登录或重新加载；换页面后内容区自动恢复），`main.tsx` 最外层一层兜底（没有顶栏，
  卡片上可以重新加载或退出登录）。新页面不需要另加边界。出错卡片复用 `shell.css` 的 `session-check-*` 类名；
  被捕获的错误只在开发模式下由边界输出到控制台。
- 菜单是一份数据：`lib/sidebarNav.ts` 的 `navItems` 决定侧边栏，`pageTitle` 决定顶栏标题。新增页面按这个
  顺序：`routes.ts` 加解析分支与路径函数（带测试）→ `sidebarNav.ts` 加菜单项 → `App.tsx` 按路由切换
  页面 → 页面样式在 `styles.css` 登记。
- 能放进地址栏的状态就放进地址栏，例如用户列表的筛选与页码（`member`、`status`、`provider`、`q`、
  `page`），刷新和返回都能恢复。
- 纯逻辑放 `.ts` 文件并用 `npm test` 测试，`.tsx` 只负责渲染。跨页面共用的放 `lib/`（`routes.ts`、
  `sidebarNav.ts`、`format.ts`、`password.ts`），单个页面的放 `features/<页面>/` 并配同名测试
  （如 `features/users/userListModel.ts` 的筛选与查询参数互转、`features/users/grantForm.ts` 的表单校验
  与请求体）。这些文件要能被 Node 直接剥离类型运行：不用 `enum`、参数属性、带运行代码的 `namespace` 等
  需要转换的语法；用相对路径导入并写全 `.ts` 扩展名（Node 不读 tsconfig 的 `paths`，`@/` 别名不可用）；
  测试只导入 `.ts`，不导入 `.tsx`。`tsconfig.app.json` 开了 `erasableSyntaxOnly`，enum、参数属性、带运行代码的
  namespace 会被编译器直接拒绝（TS1294）。`apiClient.ts`、`adminUsers.ts`、`auth.ts` 对 lib 的导入也写了 `.ts`
  扩展名，所以它们同样能在 Node 里导入：`apiClient.test.ts`、`adminUsers.test.ts` 就是在 Node 里用假的 `fetch`
  与 `window` 直接测它们的。
- 请求与会话：接口封装在 `api/*.ts`，统一走 `lib/apiClient.ts` 的 `adminRequest`（超时、信封解包、错误
  归一为 `AdminApiError`）。会话只经 `lib/authSession.ts` 读写 `sessionStorage`。页面不自行处理 401 与
  「需先改密」（403 且信封 code 为 `40301`），通过 `onUnauthorized`、`onMustChangePassword` 回调交给
  `App.tsx`，由它统一清会话或切到强制改密页。认证组件（登录页、两个改密界面）是例外：密码错误也返回 401，
  这些组件不接 `onUnauthorized`，就地显示错误；只有带令牌的业务请求才把 401 交给 `App.tsx`。未带令牌时的
  401 与 503 由 `apiClient.ts` 固定给中文文案，不采用服务端的英文说明（后端这两种情况给的是英文）。
- 密码规则只认 `lib/password.ts`（`PASSWORD_MIN_LENGTH`、`PASSWORD_MAX_BYTES`，强度 `level` 为 0 到 4）。
  长度按码点计（`[...password].length`），与后端的 `utf8.RuneCountInString` 一致，增补平面的字符算一位。
  登录页与两个改密界面共用的输入框与提示部件在 `components/auth/AuthFormParts.tsx`，不要各页再写一份。
- 前端依赖保持精简：共享组件取自 `radix-ui`、`@radix-ui/react-slot`、`class-variance-authority`、
  `clsx`、`tailwind-merge`，图标用 `lucide-react`。新增依赖前先确认现有能力不够用。
- 提交信息用 `feat|fix|refactor|test|docs(admin): 说明`；`git add` 只写明确路径。

## 生产部署架构（仅内网，不对外暴露）

- 本管理台**禁止对外公网暴露**（公网 `jd` 网关对 `/sumly/admin` 与 `/sumly/api/v1/admin` 返回 `404`，`peiqian` 生产后端关闭 `ADMIN_STATIC_DIR`）。
- 生产前端统一部署于内网 **`local233`**（`172.16.60.233`）：
  - 访问入口：`http://172.16.60.233/sumly/admin/`（仅允许 `127.0.0.1` 与 `172.16.0.0/12` 访问）
  - 静态产物目录：`~/.local/share/betalpha-admin-downloads/sumly/admin/`（由 `betalpha-internal-gateway` Docker Nginx 托管）
  - API 代理：`/sumly/api/v1/admin/` 由内网 Nginx 转发至 `host.docker.internal:18190/api/v1/admin/`，再经用户级 systemd 持久 SSH 隧道 `sumly-peiqian-api-tunnel.service` 连接到 `peiqian` 生产后端（`10.8.10.2:18090`，读写生产 PostgreSQL）
- 更新上线流程：在 `local233` 执行 `npm test && npm run typecheck && npm run build` 后将 `dist/` 原子替换到 `~/.local/share/betalpha-admin-downloads/sumly/admin/`；若涉及新增后端接口，需同步升级 `peiqian` 的 `sumly_go` 与数据库迁移。

## 本地联调

- 后端按 `../sumly_go/README.md` 用本地测试库启动（`make migrate-up`、`make run`，默认监听 `:18090`），
  启动时配置 `ADMIN_BOOTSTRAP_PASSWORD`，再用对应的管理员账号登录；首次登录会要求先设置永久密码。
- Vite 把 `/sumly/api/*` 代理到 `VITE_API_TARGET`。不设置时默认代理到 `http://127.0.0.1:18090`
  （后端的默认监听地址）；后端换了端口就显式指定：`VITE_API_TARGET=http://127.0.0.1:18090 npm run dev`，
  然后打开 `http://localhost:5173/sumly/admin/`。
- `VITE_API_TARGET` 只指向本地或测试后端。登录、修改密码、赠送与撤销都是写操作，本地开发与联调一律
  不发给生产后端。登录页的「高级设置 · API 地址」同理，不填生产地址。API 地址只接受两种写法：以单个 `/`
  开头的站内路径（如 `/sumly/api/v1`），或 `http:`、`https:` 的绝对地址。协议相对地址（`//host`）、反斜杠、
  查询串、片段、其他协议一律不采用，按默认地址处理。地址写错时不会有提示：在生产域名下本想连测试后端却写错了
  地址，请求会发往同源的默认后端，而不是测试后端。
- 凭据、令牌与 `.env` 的内容不写进代码、文档和提交。

## 验证

```bash
npm test && npm run typecheck && npm run build
```

未运行的验证必须在最终回复中说明原因。
