# Sumly Admin (`sumly_admin`)

记金（Sumly）管理后台前端，基于 **React 19 + TypeScript + Vite 6 + Tailwind CSS 4**，对接 `sumly_go` 的
`/api/v1/admin/*` 接口。视觉沿用记金的深炭黑加金，纯色、不用渐变；优先面向手机浏览器，桌面是同一套页面
的宽屏布局。

开发约定（分层、样式规则、路由、测试、联调红线）见 [AGENTS.md](AGENTS.md)。

## 一期范围与页面清单

一期只做登录流程与用户管理，访问前缀是 `/sumly/admin/`。

| 页面 | 路径 | 内容 |
| --- | --- | --- |
| 登录页 | 未登录时 | 管理员账号密码登录。令牌只保存在当前标签页的 `sessionStorage`，刷新后自动校验会话；「高级设置 · API 地址」可以改接口前缀（只接受 `/path` 或 `http(s)://` 地址） |
| 首次登录强制改密 | — | 服务端返回 `must_change_password` 时先设置永久密码，改完才能进入后台 |
| 用户列表 | `/sumly/admin/`、`/sumly/admin/users` | 汇总（用户总数、赠送会员、其中限时赠送）；按用户 ID、昵称、手机号或邮箱搜索；按会员状态、账号状态、登录方式筛选；每页 20 条的分页。筛选与页码放在地址栏查询参数 `member`、`status`、`provider`、`q`、`page` 里，刷新和返回都能恢复 |
| 用户详情 | `/sumly/admin/users/:id` | 基本信息、会员权益、登录方式、登录会话四张卡片。手机号与邮箱只显示服务端脱敏后的值 |
| 会员赠送 / 修改 / 撤销 | 用户详情页内 | 赠送与修改共用一个表单（永久或限时，原因必填且不超过 200 字），撤销走确认对话框。规则见 `sumly_go/docs/membership-grants.md` |
| 修改密码 | 顶栏按钮 | 随时修改管理员密码。当前会话保持有效，其他终端的会话随之失效 |

一期不包含：功能开关、审计日志查看、扩展配置、用户反馈四个页面；冻结账号；内购会员同步；展示完整手机号
或邮箱。后端只有赠送会员的数据，Apple 内购的付费会员在列表里显示为「无会员记录」。

接口契约见 `sumly_go/docs/openapi.yaml` 的 `Admin Users` 标签。

## 架构

分三层，规则与原因见 [AGENTS.md](AGENTS.md)。

| 层 | 位置 | 职责 |
| --- | --- | --- |
| Token 层 | `src/styles/tokens.css`、`src/styles/foundation.css` | 全部设计变量（颜色、字号、间距、圆角、控件高度、阴影）与按 `data-slot` 的控件外观 |
| 组件层 | `src/components/ui/` | 共享控件：按钮、徽标、卡片、输入框、文本域、标签、下拉、对话框、确认框、分隔线、骨架屏、空状态、表单字段、提示。唯一使用 Tailwind 工具类的目录，也是 Tailwind 唯一扫描的目录 |
| 页面层 | `src/features/`、`src/layout/`、`src/components/auth/`、`src/styles/shell.css`、`src/styles/users.css` | 页面与布局，用语义化类名引用 token |

色值与像素只出现在两个 token 文件，全仓不用渐变，页面不手写通用控件。这些规则由 `src/styleRules.test.ts`
锁住，随 `npm test` 运行。

没有路由库：路径解析在 `src/lib/routes.ts`，菜单在 `src/lib/sidebarNav.ts`。断点只有两档，小于 768px 为
手机布局，768px 及以上为桌面布局。路径别名 `@` 指向 `src/`。

## 本地开发与联调

需要 Node 22.6 及以上：`npm test` 用 Node 内置测试运行器直接执行 `.ts` 文件（`--experimental-strip-types`）。

```bash
cd sumly_admin
npm install
VITE_API_TARGET=http://127.0.0.1:18090 npm run dev
```

开发服务器运行在 `http://localhost:5173/sumly/admin/`，监听全部网卡，同一局域网内的手机也能访问。它把
`/sumly/api/*` 代理到 `VITE_API_TARGET`：去掉 `/sumly` 前缀后转发，再加上目标自带的部署前缀。

联调步骤：

1. 按 `sumly_go/README.md` 用**本地测试库**启动后端（`make migrate-up`、`make run`，默认监听 `:18090`），
   并在启动时配置 `ADMIN_BOOTSTRAP_PASSWORD`。
2. 按上面的命令启动前端。不设置 `VITE_API_TARGET` 时默认代理到 `http://127.0.0.1:18090`（后端的默认
   监听地址）；后端换了端口就显式指定。该变量也可以写进 `sumly_admin/.env.local`（已被忽略，不入库）。
3. 打开 `http://localhost:5173/sumly/admin/`，用 `ADMIN_BOOTSTRAP_PASSWORD` 对应的管理员账号登录；首次登录
   按提示设置永久密码。

**`VITE_API_TARGET` 只指向本地或测试后端。**登录、修改密码、赠送与撤销都是写操作，本地开发与联调禁止把
它们发往生产后端。登录页的「高级设置 · API 地址」同理，不填生产地址。

## 验证与构建

```bash
cd sumly_admin
npm test            # 纯逻辑单元测试与样式规则测试
npm run typecheck   # tsc -b，测试文件一并检查
npm run build       # tsc -b && vite build
```

三个命令在提交前都要通过。`npm run preview` 在 4173 端口预览构建产物，代理配置与开发服务器相同。

## 构建与部署

`npm run build` 把产物输出到 `sumly_admin/dist/`（不入库），`base` 为 `/sumly/admin/`。

后端通过环境变量 `ADMIN_STATIC_DIR` 托管这个目录：

- `sumly_go/internal/bootstrap/config.go` 读取 `ADMIN_STATIC_DIR`；非空时
  `sumly_go/internal/bootstrap/router.go` 调用 `RegisterStaticRoutes`。
- `sumly_go/internal/appconfig/adapters/http/static.go` 把目录挂在 `/admin` 与 `/admin/*filepath`。
  未知的子路径回退到 `index.html`，所以直接打开或刷新 `/admin/users/:id` 不会 404；`index.html` 以
  `Cache-Control: no-cache` 返回，更新后浏览器能及时拿到新版本。目录不存在或不是目录时只打告警、不挂载。

线上访问路径是 `/sumly/admin/`：Go 服务自身不带 `/sumly` 前缀（API 同样注册在 `/api/v1`），`/sumly` 是
反向代理的部署前缀，转发时去掉。

部署一期时，后端要先执行迁移 `00019`（`admin_operation_logs`）再部署新版本，否则会员赠送与撤销会失败；
详见 `sumly_go/docs/membership-grants.md`。

## 已移除的页面

旧后台的功能开关（禅观付费门禁、会员入口、限时免费公告）、变更审计日志、扩展配置管理、用户反馈处理
四个页面不在一期范围内，旧组件已删除。这些页面将在后续按新架构逐个重做；需要参考旧实现时，从 git 历史
提交 `24e716f` 取回。
