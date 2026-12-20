# sumly_go - AGENTS

## 项目定位

sumly 的 Go 后端，六边形架构：`internal/<module>/{domain,application,ports,adapters}`
分层，具体约束见下「架构约束」。当前已实现认证（微信统一会话/开发登录，以及原生
Apple、+86 手机验证码、邮箱注册/密码登录/重置）、用户资料、黄金行情、账户持仓快照
与持仓提醒订阅消息模块，以及 `appconfig`（应用配置与管理员鉴权）、`feedback`（用户反馈）、
`analytics`（事件埋点统计）、`membership`（会员赠送）、`knowledge`（黄金课堂词条，
`adapters/seed/data/{zh-Hans,en}.json` 内嵌只读 Markdown，启动即校验禁词/圆圈序号/13 篇顺序）模块。

本项目最低工具链为 Go 1.26.5。

## 推荐定位位置

1. `internal/bootstrap` 和目标模块 `adapters/http`
2. HTTP DTO / handler
3. application use case
4. ports
5. adapters/postgres 与 `db/queries`
6. `db/migrations`

## 架构约束

- 按业务模块组织：`internal/<module>/domain|application|ports|adapters`。
- 新功能优先形成小而高内聚的 use case，不建立全局巨型 service。
- `domain` 不依赖 Gin、pgx、sqlc 或外部 SDK。
- `application` 只依赖 domain 和 ports，负责业务编排和权限规则。
- `ports` 定义模块需要的外部能力，不依赖 adapter。
- Gin 与 `gin.Context` 只能出现在 `adapters/http` 和 `bootstrap`。
- SQL、pgx、sqlc 只能出现在 `adapters/postgres` 和数据库工具中。
- 行情查询 `GoldQuery` / `HistorySync` 只依赖读取端口；`GoldCollector` 只依赖供应商与写入端口。GET 不得回源、采集、写库或清理数据；读写服务不相互调用、不共享进程缓存。
- PostgreSQL 行情 `Reader` / `Writer` 为独立类型，不暴露混合 repository；日线去重通过幂等 upsert 完成，采集器不得调用 LoadDaily。报价与分时持久化需迁移 `00008_market_read_models.sql`。
- 持仓 domain 不定义 JSON 标签，application 不进行 JSON 编码；HTTP DTO 和 PostgreSQL 存储 DTO 分别负责协议与持久化格式，保持历史 JSONB 及 API 字段兼容。响应编码大小限额在持久化前由适配层校验。
- handler 只做协议适配、Actor 提取、DTO 转换和错误映射。
- 用户端与管理端使用独立的 `/api/v1/app`、`/api/v1/admin` 路由组。管理路由按模块各自提供
  `RegisterAdminRoutes`，由 `bootstrap` 挂到 `/api/v1/admin`，统一使用管理员会话鉴权
  （`ADMIN_API_TOKEN` 仅作自动化脚本的兜底令牌）；写接口必须经过「已改密」中间件
  `RequirePasswordChangedMiddleware`（未改密时返回 403，信封 code 为 `40301`），登录、
  退出登录与修改密码本身除外。
- 开发测试专用登录：`POST /api/v1/app/auth/dev/login`（identifier 加 `dev-` 前缀当 openid，
  自动注册并签发 JWT），仅 `DEV_LOGIN_ENABLED=true` 时注册路由，生产环境必须保持关闭。
- 原生认证需迁移 `00004_native_auth.sql` 后显式开启 `NATIVE_AUTH_ENABLED`；提供商配置缺失时
  关闭对应能力，不允许生产假验证码或控制台明文验证码。
- `/auth` 原生契约见 `docs/openapi.yaml`。身份来自独立 verified identities，不得用可编辑资料
  字段或 Apple 邮箱相等来合并账户。OTP/配额/会话必须数据库原子操作，不用进程内状态替代。
- 原生 JWT 必须经过实时会话校验；旧微信/开发 JWT 解析必须拒绝原生标记。刷新历史关联会话族，
  防止刷新已提交后携旧 token 退出仍残留有效会话。重置密码撤销全部原生会话。
- Apple nonce、code、JWT、短信/邮件验证码、refresh token 和密码均不得记录日志或返回调试值。
- 持仓账户快照为 `GET/PUT /api/v1/app/holdings`，迁移 `00007_holdings.sql`，契约见 `docs/holdings-cloud.md` 与 OpenAPI。
- 持仓 repository 先锁 users 行，再检查 active 状态与 revision；不得绕过事务做盲覆盖。账户硬删除通过 FK CASCADE 原子清理快照；冻结必须保留数据。当前没有软注销，未来新增时须在注销事务内显式删除持仓。
- 持仓文档仅保存提醒配置，不存设备 armed/基线/冷却；日期使用 Unix 毫秒 Double；处置枚举 `holding/sold/gift`。
- 微信身份以 `appid + openid` 编码为 subject（`wechat:<appid>:<openid>`），
  禁止跨 appid 误绑定。旧裸 openid 身份仅在 `WECHAT_LEGACY_APP_ID` 与
  `WECHAT_APP_ID` 明确一致时迁移，复用原 user_id，不复制或重新归属持仓；
  `LoginWechat` 在单事务内完成身份关联、迁移与会话插入。
- 通知模块 `internal/notifications`：收件人 openid 由服务端掌握，客户端不能指定；
  模板 ID 只能取服务端配置的那一个；授权令牌只存 hash、走专属 header
  `X-Holding-Notification-Grant`（**不复用登录 token**）；游客提交只接受
  UUID/数值/固定枚举（1000 条、每条 4 提醒、4MiB），不开放任意文本；
  账户评估一律从云文档重读配置；相同 requestID 幂等；**成功前不消耗基线与冷却**，
  超时记 unknown 并按 ID 查询恢复，不盲目重发。模板字段全部来自配置，
  未配置时 `capabilities.available=false`，不用假模板顶替。
- `membership_grants` 的写操作只属于 `internal/membership`，其他模块只读。
- 管理员的写操作必须写入 `admin_operation_logs`（与业务写入同一事务）；目前会员赠送与撤销
  已按此执行，配置修改仍记在 `app_config_audit_logs`，反馈处理只在反馈行上记录操作人。
- 管理接口返回的手机号、邮箱、openid 及第三方标识一律由服务端脱敏。
- 响应统一使用 `{ code, message, data }` envelope（`shared/http/response.go`）。

## 开发约束

- 后端业务行为按 TDD 推进：先确认失败测试，再写最小实现。
- 新增 SQL 前先确认 migration 和现有 query，禁止臆造字段。
- 不使用重型 ORM；查询通过 sqlc 生成类型（`make generate`）。
- 日常 schema 变更用 `go run ./cmd/dbmigrate`（不要用 `go run goose@version`，CLI 驱动依赖不在 go.sum）。
- macOS 打包部署文件时使用 `COPYFILE_DISABLE=1 tar ...`，并检查压缩包不含 `._*` 元数据文件；这些文件不是迁移脚本，会导致 goose 解析失败。
- Go 模块下载使用 `GOPROXY=https://goproxy.cn,direct`，校验使用 `GOSUMDB=sum.golang.google.cn`；不要关闭公开依赖的 checksum 校验。
- 不记录 JWT、微信 code、AppSecret、数据库连接串等敏感信息。
- 访问日志只记录请求路径，不记录查询串（搜索条件可能带完整手机号、邮箱、openid 等标识）；该规则对所有路由生效，由 `bootstrap` 的访问日志中间件统一保证。生产环境按 `APP_ENV` 自动使用 gin release 模式（`bootstrap.ConfigureGinMode`，避免 debug 模式的 panic 恢复日志打印含查询串的整个请求），其他环境沿用已有设置。
- PostgreSQL 集成测试通过 `internal/testsupport` 为每个用例创建独立随机 schema，任何测试都不得 TRUNCATE 共享业务表。
- **禁止在本机安装或启动临时 PostgreSQL**；PostgreSQL 集成测试与本地联调库统一使用内网 `local233`（`172.16.60.233:5432`）的 `registration-system-go-postgres` 容器中独立的 `sumly_test` 数据库（通过显式 `TEST_DATABASE_URL` 传入，绝不回退连接 `DATABASE_URL`、绝不将密码写入 Git）。

## 验证

```bash
gofmt -w .
go test ./...
go vet ./...
go build -o /tmp/sumly-go-api ./cmd/api
```

未运行的验证必须在最终回复中说明原因。
