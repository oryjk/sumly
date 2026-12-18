# 记金后台一期后端：用户管理接口与会员赠送 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为管理后台提供用户列表、用户详情两个只读接口，以及会员赠送、撤销两个带审计的写接口。

**Architecture:** 沿用 sumly_go 的六边形约定。`internal/user` 新增管理读模型（列表、详情），新增 `internal/membership` 模块独占 `membership_grants` 的写操作；两个模块各自提供 `RegisterAdminRoutes`，由 bootstrap 挂到 `/api/v1/admin`。管理员写操作统一记录到新的 `admin_operation_logs` 表。

**Tech Stack:** Go 1.26.5、Gin、pgx/v5、PostgreSQL、goose。

**Spec:** `docs/superpowers/specs/2026-12-19-admin-console-rebuild-users-design.md`（第 7 节是接口与数据的权威定义）。

## Global Constraints

- 在现有 `main` 检出目录工作，不新建分支（用户偏好）。本计划只改 `sumly_go/**`，不改 `sumly_admin/**`、不改已有迁移文件。
- 先读 `sumly_go/AGENTS.md` 并遵守：Gin 只出现在 `adapters/http` 与 `bootstrap`；SQL 与 pgx 只出现在 `adapters/postgres`；handler 只做协议适配与错误映射；响应用 `{ code, message, data }` 信封；业务行为按 TDD 推进。
- PostgreSQL 集成测试只用显式 `TEST_DATABASE_URL`，不得回退 `DATABASE_URL`，不得为测试启动 Docker。没有该变量时测试跳过，并在报告中明确说明“跳过”而不是“通过”。
- 不推送、不部署、不连接生产数据库。日志与测试输出中不得出现数据库连接串。
- 提交只用 `git add <明确路径>`，不要 `git add -A`：工作区里 `sumly_go/.env.example` 有与本计划无关的未提交改动，必须保持原样。
- 每个任务结束做一次本地提交，不推送。提交信息格式 `feat(admin): <内容>` 或 `test(admin): <内容>` 或 `docs(admin): <内容>`。
- 验证命令（在 `sumly_go` 目录）：`gofmt -l .`（无输出）、`go test ./...`、`go vet ./...`、`go build -o /tmp/sumly-go-api ./cmd/api`。

## 共同契约（所有任务遵守）

### 路由

均在 `/api/v1/admin` 下，全部要求管理员会话鉴权；两个写接口额外要求“已修改初始密码”。

| 方法与路径 | 鉴权 | 用途 |
| --- | --- | --- |
| `GET /users` | 管理员会话 | 用户列表 |
| `GET /users/:id` | 管理员会话 | 用户详情 |
| `PUT /users/:id/membership-grant` | 管理员会话 + 已改密 | 赠送或修改赠送 |
| `POST /users/:id/membership-grant/revoke` | 管理员会话 + 已改密 | 撤销赠送 |

`/users` 与 `/users/:id` 由 `internal/user` 注册；`/users/:id/membership-grant*` 由 `internal/membership` 注册。两条路径的参数名都是 `:id`，Gin 允许这样共存，不要改名。

### 状态码

| 情况 | HTTP | 说明 |
| --- | --- | --- |
| 未登录或会话失效 | 401 | 由鉴权中间件产生 |
| 仍在使用初始密码 | 403，信封 code 为 `40301` | 由“已改密”中间件产生 |
| 路径参数不是正整数、limit/offset 不是合法整数 | 400 | handler 直接写 `sharedhttp.Response` |
| 筛选值不在枚举内、`reason` 为空或超过 200 字、`expires_at` 不是 RFC 3339 或不晚于当前时间 | 422 | `sharederror.KindValidation` |
| 用户不存在 | 404 | `sharederror.KindNotFound` |
| 撤销时没有有效赠送 | 409 | `sharederror.KindConflict` |
| 未配置管理员鉴权 | 503 | 中间件缺失时 fail-closed，与 feedback 一致 |

### JSON 结构（信封的 `data`）

```jsonc
// GET /users → data
{
  "items": [{
    "id": 123,
    "nickname": "小明",
    "avatar_url": null,
    "status": "active",                 // active | frozen
    "created_at": "2026-11-02T08:12:33Z",
    "providers": ["apple", "email"],    // apple | phone | email | wechat | google，按字母序，空时为 []
    "contact_masked": "138****1234",    // 优先手机号，其次邮箱，都没有时为 ""
    "membership": {                     // 仅 permanent、timed 时存在，否则 null
      "source": "grant",
      "state": "timed",                 // permanent | timed | expired | revoked
      "granted_at": "2026-12-01T03:00:00Z",
      "expires_at": "2027-01-31T15:59:59Z",   // 永久时 null
      "revoked_at": null,
      "reason": "活动赠送"
    }
  }],
  "total": 132,
  "summary": { "total_users": 132, "granted_members": 4, "granted_timed": 1 },  // 全站数字，不随筛选变化
  "limit": 20,
  "offset": 0
}

// GET /users/:id → data
{
  "id": 123, "nickname": "小明", "avatar_url": null, "real_name": null,
  "status": "active", "created_at": "2026-11-02T08:12:33Z", "updated_at": "2026-11-03T01:00:00Z",
  "identities": [{ "provider": "apple", "masked": "****ab12", "linked_email_masked": "a***@x.com" }],
  "membership": { /* 同上；无记录时为 null，有记录时包含 expired、revoked 状态 */ },
  "sessions": { "active_count": 2, "last_authenticated_at": "2026-12-18T12:00:00Z" }
}

// PUT /users/:id/membership-grant 请求体
{ "expires_at": "2027-01-31T15:59:59+08:00", "reason": "活动赠送" }   // expires_at 为 null 或省略表示永久
// POST /users/:id/membership-grant/revoke 请求体
{ "reason": "误操作" }
// 两个写接口的 data：与上面的 membership 对象相同结构
```

时间字段一律输出 UTC 的 RFC 3339（`t.UTC().Format(time.RFC3339)`）。`providers`、`identities` 空时输出 `[]`，不要输出 `null`。

### 有效赠送的判定

`revoked_at IS NULL` 且（`expires_at IS NULL` 或 `expires_at > now()`）。SQL 中 `g` 是 `membership_grants` 的别名，因为使用 LEFT JOIN，判定必须带上 `g.user_id IS NOT NULL`：

```sql
g.user_id IS NOT NULL AND g.revoked_at IS NULL AND (g.expires_at IS NULL OR g.expires_at > now())
```

### 脱敏规则（服务端完成，接口不返回原值）

| 类型 | 规则 | 示例 |
| --- | --- | --- |
| 手机号 | 只取数字；13 位且以 86 开头时先去掉国家码（认证模块把手机号身份存成 `+86` 加 11 位）；然后 8 位及以上保留前 3 位和后 4 位，中间 `****`；不足 8 位全部打码（7 位时保留 3+4 会露出全部数字） | `13812345678` → `138****5678`；`+86 138 1234 5678` → `138****5678`；`1234567` → `****` |
| 邮箱 | 本地部分保留首字符加 `***`，域名原样；本地部分只有 1 个字符时整个打码 | `alice@example.com` → `a***@example.com` |
| 其余标识（wechat、apple、google） | 保留末 4 位，前面 `****`；不足 5 个字符时只输出 `****` | `oX7abcd1234` → `****1234` |

搜索接口仍可用完整的手机号、邮箱、openid 匹配，只是返回时脱敏。

### 管理员身份

鉴权中间件把 `appconfigdomain.AdminIdentity`（含 `UserID`、`Username`）写入 Gin 上下文。Task 3 在 appconfig 的 http 适配器里新增导出函数 `AdminIdentityFromContext`，供 bootstrap 取用。

---

### Task 1: membership 领域与应用层

**Files:**
- Create: `sumly_go/internal/membership/domain/grant.go`
- Create: `sumly_go/internal/membership/domain/grant_test.go`
- Create: `sumly_go/internal/membership/ports/ports.go`
- Create: `sumly_go/internal/membership/application/service.go`
- Create: `sumly_go/internal/membership/application/service_test.go`

**Consumes:** `internal/shared/domain` 的 `sharederror`。
**Produces:** 后续任务依赖的以下定义。

```go
// package domain
const SourceGrant = "grant"
const MaxReasonRunes = 200
const (
	ActionGrantSet    = "membership_grant.set"
	ActionGrantRevoke = "membership_grant.revoke"
	TargetTypeUser    = "user"
)
type State string
const (
	StatePermanent State = "permanent"
	StateTimed     State = "timed"
	StateExpired   State = "expired"
	StateRevoked   State = "revoked"
)
var ErrNoActiveGrant = sharederror.New(sharederror.KindConflict, "no active membership grant")

type Grant struct {
	UserID    int64
	GrantedAt time.Time
	ExpiresAt *time.Time
	RevokedAt *time.Time
	Reason    string
}
type Snapshot struct {          // 只读接口使用的状态快照
	Source    string
	State     State
	GrantedAt *time.Time
	ExpiresAt *time.Time
	RevokedAt *time.Time
	Reason    string
}
func NormalizeReason(reason string) (string, error)                 // 去首尾空白；空或超过 200 个字符返回 KindValidation
func ValidateExpiry(expiresAt *time.Time, now time.Time) error      // nil 合法；必须晚于 now
func NewGrant(userID int64, now time.Time, expiresAt *time.Time, reason string) (Grant, error)
func (g Grant) ActiveAt(now time.Time) bool
func (g Grant) StateAt(now time.Time) State
func (g Grant) Set(now time.Time, expiresAt *time.Time, reason string) (Grant, error)
func (g Grant) Revoke(now time.Time) (Grant, error)
func NewSnapshot(grant *Grant, now time.Time) *Snapshot            // 入参 nil 返回 nil

// package ports
type Actor struct { AdminUserID int64; Username string }
type ApplyFunc func(current *domain.Grant) (domain.Grant, error)
type Store interface {
	Apply(ctx context.Context, userID int64, actor Actor, action string, note string, mutate ApplyFunc) (domain.Grant, error)
}

// package application
type SetGrantCommand struct { ExpiresAt *time.Time; Reason string }
type RevokeCommand struct { Reason string }
type Service struct{ /* ports.Store */ }
func NewService(store ports.Store) *Service
func (s *Service) SetGrant(ctx context.Context, userID int64, actor ports.Actor, cmd SetGrantCommand) (domain.Grant, error)
func (s *Service) Revoke(ctx context.Context, userID int64, actor ports.Actor, cmd RevokeCommand) (domain.Grant, error)
```

`Set` 的规则（对应 spec 5.3）：当前赠送有效时只更新 `ExpiresAt`、`Reason`，保留 `GrantedAt`；当前赠送无效（已撤销或已到期）时把 `GrantedAt` 设为 `now` 并清空 `RevokedAt`。`Revoke` 只在 `ActiveAt(now)` 为真时成功，否则返回 `ErrNoActiveGrant`。

- [ ] **Step 1: 写失败的领域测试**

`grant_test.go` 用表驱动测试，覆盖：

| 测试 | 断言 |
| --- | --- |
| `TestNormalizeReason` | `"  活动赠送 "` → `"活动赠送"`；`"   "` 与 201 个字符返回 `KindValidation`；恰好 200 个字符通过 |
| `TestValidateExpiry` | nil 通过；晚于 now 通过；早于 now 与等于 now 都返回 `KindValidation` |
| `TestGrantStateAt` | 无到期时间 → `StatePermanent`；未来到期 → `StateTimed`；已到期 → `StateExpired`；已撤销 → `StateRevoked` |
| `TestGrantSetKeepsGrantedAtWhileActive` | 有效赠送（永久）调用 `Set` 改为限时：`GrantedAt` 不变，`ExpiresAt` 为新值，`Reason` 为新值，`RevokedAt` 为 nil |
| `TestGrantSetRefreshesGrantedAtWhenInactive` | 已撤销的赠送与已到期的赠送分别调用 `Set`：`GrantedAt == now`，`RevokedAt == nil` |
| `TestGrantRevoke` | 有效赠送撤销后 `RevokedAt == now`；已撤销与已到期的赠送撤销返回 `ErrNoActiveGrant` |
| `TestNewSnapshot` | nil → nil；限时有效赠送 → `Source == SourceGrant`、`State == StateTimed`、四个字段与入参一致 |

- [ ] **Step 2: 运行确认失败**

Run: `go test ./internal/membership/...`
Expected: 编译失败，提示包或符号未定义。

- [ ] **Step 3: 实现领域与端口**

按上面的签名创建 `domain/grant.go` 与 `ports/ports.go`。`domain` 只能 import 标准库与 `internal/shared/domain`。

- [ ] **Step 4: 运行领域测试确认通过**

Run: `go test ./internal/membership/domain/...`
Expected: PASS

- [ ] **Step 5: 写失败的应用层测试**

`service_test.go` 定义 `fakeStore`：记录收到的 `userID`、`actor`、`action`、`note`，保存一个预设的 `current *domain.Grant`，在 `Apply` 中调用 `mutate(current)` 并返回结果；同时记录 `calls` 次数。用例：

| 测试 | 断言 |
| --- | --- |
| `TestSetGrantRejectsInvalidReason` | 原因为空、201 字符 → 返回 `KindValidation`；`calls == 0` |
| `TestSetGrantRejectsPastExpiry` | 到期时间为过去 → `KindValidation`；`calls == 0` |
| `TestSetGrantCreatesWhenNoRecord` | `current == nil`：结果的 `UserID`、`ExpiresAt`、`Reason` 正确，`GrantedAt` 不早于调用前的时间；`action == ActionGrantSet`；`note` 等于去空白后的原因；`actor` 原样传给存储 |
| `TestSetGrantModifiesActiveGrant` | `current` 为有效的永久赠送：结果的 `GrantedAt` 等于原值，`ExpiresAt` 为新值 |
| `TestRevokeRejectsInvalidReason` | `KindValidation`；`calls == 0` |
| `TestRevokeWithoutActiveGrantReturnsConflict` | `current == nil` 与已撤销两种情况：返回的错误满足 `errors.Is(err, domain.ErrNoActiveGrant)` |
| `TestRevokeRecordsReasonAsNote` | 成功撤销：`action == ActionGrantRevoke`，`note` 等于原因，结果 `RevokedAt` 非空 |

- [ ] **Step 6: 运行确认失败**

Run: `go test ./internal/membership/application/...`
Expected: 编译失败。

- [ ] **Step 7: 实现应用服务**

`SetGrant` 与 `Revoke` 都在入口处一次性取 `now := time.Now()`，先做原因与到期时间校验，再调用 `store.Apply`。`Apply` 的回调里：`current == nil` 时用 `domain.NewGrant`，否则调用 `current.Set`；`Revoke` 的回调里 `current == nil` 直接返回 `domain.ErrNoActiveGrant`，否则调用 `current.Revoke`。校验错误必须在调用存储之前返回。

- [ ] **Step 8: 运行测试确认通过**

Run: `go test ./internal/membership/... && gofmt -l internal/membership`
Expected: PASS；gofmt 无输出。

- [ ] **Step 9: 提交**

```bash
git add sumly_go/internal/membership
git commit -m "feat(admin): 新增会员赠送领域规则与应用服务"
```

---

### Task 2: 操作记录表迁移与 membership 的 PostgreSQL 适配器

**Files:**
- Create: `sumly_go/db/migrations/00019_admin_operation_logs.sql`
- Create: `sumly_go/internal/membership/adapters/postgres/repository.go`
- Create: `sumly_go/internal/membership/adapters/postgres/repository_test.go`

**Consumes:** Task 1 的 `ports.Store`、`ports.Actor`、`ports.ApplyFunc`、`domain` 全部定义；`internal/testsupport.OpenTestPostgres(t)`。
**Produces:** `postgres.NewRepository(pool *pgxpool.Pool) *Repository`，其 `Apply` 方法实现 `ports.Store`。

- [ ] **Step 1: 写迁移**

```sql
-- +goose Up
CREATE TABLE admin_operation_logs (
    id BIGSERIAL PRIMARY KEY,
    admin_user_id BIGINT NULL REFERENCES admin_users(id) ON DELETE SET NULL,
    admin_username TEXT NOT NULL,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id BIGINT NOT NULL,
    before_json JSONB NULL,
    after_json JSONB NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_admin_operation_logs_target
    ON admin_operation_logs (target_type, target_id, created_at DESC);
CREATE INDEX idx_admin_operation_logs_created_at
    ON admin_operation_logs (created_at DESC);

-- +goose Down
DROP INDEX IF EXISTS idx_admin_operation_logs_created_at;
DROP INDEX IF EXISTS idx_admin_operation_logs_target;
DROP TABLE IF EXISTS admin_operation_logs;
```

`target_id` 不设外键：账户注销后操作记录要保留。macOS 上确认没有生成 `._00019...` 文件（`ls db/migrations | grep '^\._'` 必须无输出）。

- [ ] **Step 2: 写失败的集成测试**

`repository_test.go` 开头调用 `testsupport.OpenTestPostgres(t)`（无 `TEST_DATABASE_URL` 时它会跳过）。辅助函数用连接池直接造数：

```sql
INSERT INTO users (openid, nickname) VALUES ($1, $2) RETURNING id;
INSERT INTO admin_users (username, password_hash) VALUES ($1, 'test-hash') RETURNING id;
SELECT action, admin_user_id, admin_username, before_json, after_json, note
  FROM admin_operation_logs WHERE target_type = 'user' AND target_id = $1 ORDER BY id;
```

| 测试 | 步骤与断言 |
| --- | --- |
| `TestApplySetAndRevokeWritesAuditRows` | ① 对无记录的用户执行赠送（限时）：返回的 `GrantedAt`、`ExpiresAt` 正确；`membership_grants` 有一行；操作记录有 1 行，`action == "membership_grant.set"`，`before_json` 为 NULL，`after_json` 含到期时间，`admin_user_id` 等于造数的管理员 id，`admin_username` 一致。② 再次执行赠送改到期时间：`granted_at` 不变，`expires_at` 为新值；操作记录 2 行，第 2 行 `before_json` 非空。③ 执行撤销：`revoked_at` 非空；操作记录 3 行，第 3 行 `action == "membership_grant.revoke"`，`note` 等于撤销原因。④ 再次撤销：返回 `domain.ErrNoActiveGrant`；操作记录仍为 3 行，赠送行没有变化。 |
| `TestApplyRejectsMissingUser` | 对不存在的用户 id 执行赠送：返回的错误满足 `errors.Is(err, sharederror.ErrNotFound)`；`admin_operation_logs` 为空；`mutate` 未被调用 |

- [ ] **Step 3: 运行确认失败**

Run: `go test ./internal/membership/adapters/postgres/...`
Expected: 编译失败。

- [ ] **Step 4: 实现 Apply**

事务流程，顺序不可调换：

1. `pool.BeginTx`；`defer tx.Rollback(ctx)`。
2. `SELECT EXISTS (SELECT 1 FROM users WHERE id = $1)` 为假 → 返回 `sharederror.New(sharederror.KindNotFound, "user not found")`。
3. `SELECT id FROM users WHERE id = $1 FOR UPDATE`。两个管理员同时操作同一账户时在这里串行化。
4. `SELECT user_id, granted_at, expires_at, revoked_at, reason FROM membership_grants WHERE user_id = $1 FOR UPDATE`。`pgx.ErrNoRows` 表示 `current = nil`。
5. `mutate(current)`；返回错误时原样返回，事务回滚。
6. `current == nil` 时 `INSERT INTO membership_grants (user_id, granted_at, expires_at, revoked_at, reason)`，否则 `UPDATE membership_grants SET granted_at = $2, expires_at = $3, revoked_at = $4, reason = $5 WHERE user_id = $1`。
7. 写操作记录：`admin_user_id` 在 `actor.AdminUserID > 0` 时传入，否则传 NULL（静态令牌管理员没有账号行）；`before_json` 在 `current == nil` 时为 NULL，否则为变更前的 JSON；`after_json` 为变更后的 JSON；`note` 为传入的原因。JSON 由适配器内私有的结构体生成，只含 `granted_at`、`expires_at`、`revoked_at`、`reason` 四个字段，不含任何用户资料。
8. `tx.Commit`，返回 `next`。

- [ ] **Step 5: 运行测试**

Run: `go test ./internal/membership/... -count=1`
Expected: 领域与应用测试 PASS。设置了 `TEST_DATABASE_URL` 时集成测试 PASS；没有设置时显示 SKIP，在任务报告中如实写“集成测试跳过”。

- [ ] **Step 6: 提交**

```bash
git add sumly_go/db/migrations/00019_admin_operation_logs.sql sumly_go/internal/membership/adapters
git commit -m "feat(admin): 新增管理员操作记录表与会员赠送存储适配器"
```

---

### Task 3: membership 管理路由与管理员身份接线

**Files:**
- Create: `sumly_go/internal/membership/adapters/http/handler.go`（包名 `membershiphttp`）
- Create: `sumly_go/internal/membership/adapters/http/handler_test.go`
- Modify: `sumly_go/internal/appconfig/adapters/http/handler.go`（在 `AdminUsernameFromContext` 旁新增导出函数）
- Modify: `sumly_go/internal/bootstrap/dependencies.go`、`sumly_go/internal/bootstrap/router.go`、`sumly_go/internal/bootstrap/router_test.go`

**Consumes:** Task 1 的 `application.Service`、`ports.Actor`；`sharedhttpapi.WriteSuccess` / `WriteError`；feedback handler 中缺省鉴权时返回 503 的写法。
**Produces:**
```go
// package membershiphttp
type UseCase interface {
	SetGrant(ctx context.Context, userID int64, actor ports.Actor, cmd application.SetGrantCommand) (domain.Grant, error)
	Revoke(ctx context.Context, userID int64, actor ports.Actor, cmd application.RevokeCommand) (domain.Grant, error)
}
type AdminRouteConfig struct {
	AuthMiddleware         gin.HandlerFunc
	RequirePasswordChanged gin.HandlerFunc
	AdminFromContext       func(*gin.Context) (ports.Actor, bool)
}
type Handler struct{ /* useCase UseCase */ }
func NewHandler(useCase UseCase) *Handler
func (h *Handler) RegisterAdminRoutes(group *gin.RouterGroup, cfg AdminRouteConfig)
```
以及 `appconfighttp.AdminIdentityFromContext(c *gin.Context) (appconfigdomain.AdminIdentity, bool)`、`bootstrap.Dependencies.Membership *membershiphttp.Handler`。

- [ ] **Step 1: 写失败的 handler 测试**

测试里鉴权中间件传 `func(c *gin.Context) { c.Next() }`，`AdminFromContext` 返回固定的 `ports.Actor{AdminUserID: 7, Username: "ops"}`。用一个记录调用的假 `UseCase`。

| 测试 | 断言 |
| --- | --- |
| `TestSetGrantValidation` | id 为 `abc` → 400；请求体不是 JSON → 422；`reason` 为空白 → 422；`expires_at` 为 `not-a-date` → 422；`expires_at` 为过去时间 → 422；全部合法时 → 200，信封 `code == 0`，`data.state == "timed"`，`data.source == "grant"`，`data.expires_at` 为 UTC RFC 3339；假对象收到的 `userID`、`actor`、命令与请求一致 |
| `TestSetGrantPermanentWhenExpiryOmitted` | 请求体只有 `reason`：假对象收到的 `ExpiresAt == nil`；响应 `expires_at` 为 null，`state == "permanent"` |
| `TestRevokeConflict` | 假对象返回 `domain.ErrNoActiveGrant`：HTTP 409，信封 code 409 |
| `TestRevokeNotFound` | 假对象返回 `sharederror.ErrNotFound`：HTTP 404 |
| `TestGrantRoutesFailClosedWithoutAuth` | `AuthMiddleware` 为 nil：两个接口都返回 503 |
| `TestGrantRoutesApplyPasswordGate` | `RequirePasswordChanged` 传入一个 `c.AbortWithStatusJSON(403, ...)` 的中间件：请求得到 403，假对象未被调用 |

- [ ] **Step 2: 运行确认失败**

Run: `go test ./internal/membership/adapters/http/...`
Expected: 编译失败。

- [ ] **Step 3: 实现 handler**

- `RegisterAdminRoutes`：`AuthMiddleware` 为 nil 时替换为 503 的 fail-closed 中间件；`protected := group.Group("")` 依次挂鉴权与已改密中间件（后者为 nil 时不挂）；注册 `PUT /users/:id/membership-grant` 与 `POST /users/:id/membership-grant/revoke`。
- 请求体结构：`SetGrantRequest{ ExpiresAt *string json:"expires_at"; Reason string json:"reason" }`、`RevokeRequest{ Reason string json:"reason" }`。读取请求体使用 `io.LimitReader` 加 `json.Unmarshal`，大小上限常量与 feedback handler 相同。
- `expires_at` 用 `time.Parse(time.RFC3339, ...)` 解析。
- 响应结构 `grantResponse` 的 JSON 字段：`source`、`state`、`granted_at`、`expires_at`、`revoked_at`、`reason`，时间格式见共同契约。`state` 用 `grant.StateAt(time.Now())` 计算。
- `AdminFromContext` 为 nil 或取不到时，按 `ports.Actor{}` 处理，不拒绝请求（鉴权已由中间件完成）。

- [ ] **Step 4: 运行测试确认通过**

Run: `go test ./internal/membership/... -count=1`
Expected: PASS。

- [ ] **Step 5: 写失败的 router 测试**

在 `router_test.go` 仿照 `TestFeedbackRoutesWiringAuthAndPasswordGate` 增加 `routerMembershipUseCase`（记录最后一次调用的 `userID` 与 `actor`）和 `TestMembershipRoutesWiringAuthAndPasswordGate`：

| 请求 | 断言 |
| --- | --- |
| 无令牌 `PUT /api/v1/admin/users/5/membership-grant` | 401 |
| `initial-admin-token`（未改密）执行同一 PUT | 403，响应体含 `40301` |
| `ready-admin-token` 执行 PUT，体 `{"reason":"活动赠送"}` | 200；假对象收到 `userID == 5`，`actor.AdminUserID == 2`，`actor.Username == "ops-admin"` |
| `ready-admin-token` 执行 POST 撤销 | 200 |

- [ ] **Step 6: 运行确认失败**

Run: `go test ./internal/bootstrap/ -run TestMembershipRoutes -count=1`
Expected: 编译失败（`Dependencies` 没有 `Membership` 字段）。

- [ ] **Step 7: 接线**

- `appconfig/adapters/http/handler.go`：
  ```go
  // AdminIdentityFromContext 返回经 AdminAuthMiddleware 鉴权后的管理员身份。
  func AdminIdentityFromContext(c *gin.Context) (domain.AdminIdentity, bool) {
      return adminIdentityFromContext(c)
  }
  ```
- `bootstrap/dependencies.go`：`Dependencies` 增加 `Membership *membershiphttp.Handler`；构造 `membershipHandler := membershiphttp.NewHandler(membershipapplication.NewService(membershippostgres.NewRepository(pool)))` 并放入返回值。
- `bootstrap/router.go`：在 feedback 之后注册：
  ```go
  if dependencies.Membership != nil {
      grantCfg := membershiphttp.AdminRouteConfig{}
      if dependencies.AppConfig != nil {
          grantCfg = membershiphttp.AdminRouteConfig{
              AuthMiddleware:         dependencies.AppConfig.AdminAuthMiddleware(),
              RequirePasswordChanged: dependencies.AppConfig.RequirePasswordChangedMiddleware(),
              AdminFromContext:       adminActorFromContext,
          }
      }
      dependencies.Membership.RegisterAdminRoutes(admin, grantCfg)
  }
  ```
  并新增：
  ```go
  func adminActorFromContext(c *gin.Context) (membershipports.Actor, bool) {
      identity, ok := appconfighttp.AdminIdentityFromContext(c)
      if !ok {
          return membershipports.Actor{}, false
      }
      return membershipports.Actor{AdminUserID: identity.UserID, Username: identity.Username}, true
  }
  ```

- [ ] **Step 8: 运行测试确认通过**

Run: `go test ./internal/bootstrap/ ./internal/appconfig/... ./internal/membership/... -count=1`
Expected: PASS。

- [ ] **Step 9: 提交**

```bash
git add sumly_go/internal/membership/adapters/http sumly_go/internal/appconfig/adapters/http/handler.go sumly_go/internal/bootstrap
git commit -m "feat(admin): 会员赠送与撤销管理接口及管理员身份接线"
```

---

### Task 4: 用户管理读模型的领域与应用层

**Files:**
- Create: `sumly_go/internal/user/domain/admin.go`、`sumly_go/internal/user/domain/admin_test.go`
- Create: `sumly_go/internal/user/ports/admin_repository.go`
- Create: `sumly_go/internal/user/application/admin_service.go`、`sumly_go/internal/user/application/admin_service_test.go`

**Consumes:** Task 1 的 `membershipdomain.Snapshot`、`State` 及其常量；现有 `userdomain.User`。
**Produces:**
```go
// package domain（internal/user/domain）
const (
	AdminFilterAll        = "all"
	AdminMemberGranted    = "granted"
	AdminMemberNone       = "none"
	AdminDefaultListLimit = 20
	AdminMaxListLimit     = 100
	AdminMaxQueryRunes    = 64
)
const (
	ProviderApple  = "apple"
	ProviderPhone  = "phone"
	ProviderEmail  = "email"
	ProviderWechat = "wechat"
	ProviderGoogle = "google"
)
type AdminListFilter struct { Member, Status, Provider, Query string; Limit, Offset int }
type AdminSummary struct { TotalUsers, GrantedMembers, GrantedTimed int64 }
type AdminListResult struct { Items []AdminUserSummary; Total int64; Summary AdminSummary }
type AdminUserSummary struct {
	User
	Providers     []string
	ContactMasked string
	Membership    *membershipdomain.Snapshot
}
type AdminIdentity struct { Provider, Masked string; LinkedEmailMasked *string }
type AdminUserDetail struct {
	User
	Identities          []AdminIdentity
	Membership          *membershipdomain.Snapshot
	ActiveSessions      int64
	LastAuthenticatedAt *time.Time
}
func NormalizeAdminListFilter(filter AdminListFilter) (AdminListFilter, error)
func MaskPhone(phone string) string
func MaskEmail(email string) string
func MaskOpaque(value string) string
func MaskIdentity(provider, subject string) string
func ContactMasked(phone, email string) string      // 手机号优先，其次邮箱，都没有返回空串

// package ports（internal/user/ports）
type AdminRepository interface {
	ListAdmin(ctx context.Context, filter domain.AdminListFilter) (domain.AdminListResult, error)
	GetAdmin(ctx context.Context, userID int64) (domain.AdminUserDetail, bool, error)
}

// package application
type AdminService struct{ /* ports.AdminRepository */ }
func NewAdminService(repo ports.AdminRepository) *AdminService
func (s *AdminService) ListAdmin(ctx context.Context, filter domain.AdminListFilter) (domain.AdminListResult, error)
func (s *AdminService) GetAdmin(ctx context.Context, userID int64) (domain.AdminUserDetail, error)
```

- [ ] **Step 1: 写失败的领域测试**

| 测试 | 断言 |
| --- | --- |
| `TestNormalizeAdminListFilter` | 空筛选：三个枚举都变成 `all`，`Limit == 20`，`Offset == 0`；`" GRANTED "` 被转成 `granted`；`member=maybe`、`status=deleted`、`provider=twitter` 各自返回 `KindValidation`；65 个字符的 `Query` 返回 `KindValidation`；`Limit` 为 101 或 -1 返回 `KindValidation`；`Offset` 为 -1 返回 `KindValidation`；`Query` 被去首尾空白 |
| `TestMaskPhone` | `13812345678` → `138****5678`；`+86 138 1234 5678` → `138****5678`；`+8613800000001` → `138****0001`；13 位但不是 86 开头（如 `1234567890123`）不去国家码；`12345678` → `123****5678`；`1234567` → `****`；`123` → `****`；空串 → 空串 |
| `TestMaskEmail` | `alice@example.com` → `a***@example.com`；`a@example.com` → `***@example.com`；`not-an-email` → `****mail` |
| `TestMaskOpaque` | 长度不超过 4 → `****`；`oX7abcd1234` → `****1234`；空串 → 空串 |
| `TestMaskIdentity` | phone 走手机号规则；email 走邮箱规则；wechat、apple、google 走其余标识规则 |
| `TestContactMasked` | 两者都有时取手机号；只有邮箱时取邮箱；都没有时为空串 |

- [ ] **Step 2: 运行确认失败**

Run: `go test ./internal/user/domain/...`
Expected: 编译失败。

- [ ] **Step 3: 实现领域类型、筛选归一化与脱敏函数**

`NormalizeAdminListFilter` 对 `Member`、`Status`、`Provider` 去空白并转小写，空串视为 `all`；`Member` 只允许 `all`、`granted`、`none`，`Status` 只允许 `all`、`active`、`frozen`，`Provider` 只允许 `all` 与五个提供商常量；`Limit` 为 0 时取默认值。`MaskPhone` 只保留数字再按规则打码。`MaskEmail` 没有 `@` 时交给 `MaskOpaque`。

- [ ] **Step 4: 运行测试确认通过**

Run: `go test ./internal/user/domain/...`
Expected: PASS。

- [ ] **Step 5: 写失败的应用层测试并实现**

`admin_service_test.go` 用假仓库记录收到的筛选条件：

| 测试 | 断言 |
| --- | --- |
| `TestAdminListRejectsInvalidFilter` | `member=maybe` → `KindValidation`；仓库未被调用 |
| `TestAdminListNormalizesBeforeQuery` | 传入小写与大写混合的筛选：仓库收到归一化后的值，结果原样返回 |
| `TestAdminGetReturnsNotFound` | 仓库返回 `found == false`：返回的错误满足 `errors.Is(err, sharederror.ErrNotFound)` |
| `TestAdminGetRejectsNonPositiveID` | id 为 0 或负数 → `KindValidation`；仓库未被调用 |

Run（确认失败后实现，再跑到通过）: `go test ./internal/user/application/...`

- [ ] **Step 6: 格式化与提交**

Run: `gofmt -l internal/user`
Expected: 无输出。

```bash
git add sumly_go/internal/user/domain/admin.go sumly_go/internal/user/domain/admin_test.go sumly_go/internal/user/ports/admin_repository.go sumly_go/internal/user/application/admin_service.go sumly_go/internal/user/application/admin_service_test.go
git commit -m "feat(admin): 新增用户管理读模型的筛选归一化、脱敏与应用服务"
```

---

### Task 5: 用户管理的 PostgreSQL 适配器

**Files:**
- Create: `sumly_go/internal/user/adapters/postgres/admin_repository.go`
- Create: `sumly_go/internal/user/adapters/postgres/admin_repository_test.go`

**Consumes:** Task 4 的 `ports.AdminRepository` 与领域类型；feedback 仓库里动态拼接 WHERE 的写法（`internal/feedback/adapters/postgres/repository.go` 的 `ListAdmin`）；ILIKE 转义函数需在本文件重新实现一个私有版本。
**Produces:** `postgres.NewAdminRepository(pool *pgxpool.Pool) *AdminRepository`，实现 `ports.AdminRepository`。

- [ ] **Step 1: 写失败的集成测试**

测试用连接池造数，`created_at` 显式赋值以便验证排序：

```sql
INSERT INTO users (openid, nickname, status, created_at) VALUES ($1, $2, $3, $4) RETURNING id;
INSERT INTO auth_identities (user_id, provider, subject) VALUES ($1, $2, $3);
INSERT INTO membership_grants (user_id, granted_at, expires_at, reason) VALUES ($1, now() - interval '10 days', $2, 'seed');
INSERT INTO auth_sessions (id, user_id, provider, family_id, refresh_hash, authenticated_at, expires_at)
VALUES ($1, $2, 'email', 'family-1', $3, $4, $5);
```

`TestAdminListFiltersSearchAndSummary` 造 4 个用户：

| 用户 | 身份 | 赠送 | 状态 |
| --- | --- | --- | --- |
| A | phone `13800000001`，昵称 `阿甲` | 永久 | active |
| B | email `b@example.com`、apple `apple-sub-b-0001` | 限时，到期时间为 now 加 30 天 | active |
| C | 无身份行，`users.openid = 'wx-openid-c-0001'` | 已到期，到期时间为 now 减 1 天 | active |
| D | google `google-sub-d-0001` | 无 | frozen |

断言：

| 查询 | 期望 |
| --- | --- |
| 默认 | `Total == 4`；顺序为 D、C、B、A；`Summary` 为 4、2、1 |
| `member=granted` | A、B |
| `member=none` | C、D |
| `status=frozen` | D |
| `provider=phone` | A |
| `provider=wechat` | C（只有 `openid` 的老用户也算微信） |
| `q=13800000001` | A |
| `q=b@example.com` | B |
| `q=<A 的 id>` | A |
| `q=阿甲` | A |
| `q=wx-openid-c-0001` | C |
| `limit=2 offset=2` | 2 条，`Total` 仍为 4 |

脱敏与会员字段：A 的 `ContactMasked == "138****0001"`，`Membership.State == permanent`；B 的 `ContactMasked == "***@example.com"`（本地部分只有 1 个字符时整个打码），`Providers == ["apple", "email"]`（原生用户的 `openid` 是 `native-` 占位串，不得因此补上 `wechat`），`Membership.State == timed` 且 `ExpiresAt` 为未来；C 的 `Providers == ["wechat"]`，`Membership == nil`；D 的 `Membership == nil`，`Providers` 非 nil。

`TestAdminGetAggregatesIdentitiesMembershipSessions`：查 B 的详情。断言 `Identities` 按提供商排序为 apple、email；apple 的 `Masked == "****0001"`，`LinkedEmailMasked == "***@example.com"`（同样是 1 个字符的本地部分）；email 的 `LinkedEmailMasked == nil`；`Membership.State == timed`；插入一条已过期和一条有效的会话（有效的 `authenticated_at` 取固定时间）后 `ActiveSessions == 1`，`LastAuthenticatedAt` 等于固定时间；查询不存在的 id 返回 `found == false` 且错误为 nil。

- [ ] **Step 2: 运行确认失败**

Run: `go test ./internal/user/adapters/postgres/...`
Expected: 编译失败。

- [ ] **Step 3: 实现列表查询**

固定片段：`from := " FROM users u LEFT JOIN membership_grants g ON g.user_id = u.id"`。WHERE 条件按顺序追加，占位符用自增序号（同 feedback）：

| 筛选 | 追加的条件 |
| --- | --- |
| `Member == granted` | 共同契约中的有效赠送判定 |
| `Member == none` | `NOT (` 有效赠送判定 `)` |
| `Status != all` | `u.status = $n` |
| `Provider != all` | `EXISTS (SELECT 1 FROM auth_identities pi WHERE pi.user_id = u.id AND pi.provider = $n)` |
| `Query != ""` | `(CAST(u.id AS TEXT) = $exact OR u.nickname ILIKE $like ESCAPE '\' OR u.openid ILIKE $like ESCAPE '\' OR u.phone_number ILIKE $like ESCAPE '\' OR EXISTS (SELECT 1 FROM auth_identities si WHERE si.user_id = u.id AND si.subject ILIKE $like ESCAPE '\'))`，`like` 为 `%` 加转义后的关键词加 `%` |

依次执行三条语句：全站汇总（不带 WHERE，用 `COUNT(*) FILTER (WHERE <有效赠送判定>)` 算 `granted_members`，再加上 `AND g.expires_at IS NOT NULL` 算 `granted_timed`）、`SELECT COUNT(*)`、列表。列表语句：

```sql
SELECT u.id, u.nickname, u.avatar_url, u.status, u.created_at, u.openid,
       COALESCE(ARRAY(SELECT i.provider FROM auth_identities i WHERE i.user_id = u.id ORDER BY i.provider), '{}') AS providers,
       COALESCE((SELECT i.subject FROM auth_identities i WHERE i.user_id = u.id AND i.provider = 'phone' ORDER BY i.subject LIMIT 1), u.phone_number, '') AS phone,
       COALESCE((SELECT i.subject FROM auth_identities i WHERE i.user_id = u.id AND i.provider = 'email' ORDER BY i.subject LIMIT 1), '') AS email,
       g.granted_at, g.expires_at, g.revoked_at, COALESCE(g.reason, '') AS grant_reason
FROM users u LEFT JOIN membership_grants g ON g.user_id = u.id
<WHERE>
ORDER BY u.created_at DESC, u.id DESC
LIMIT $n OFFSET $m
```

行映射规则：`providers` 去重并按字母序；用户没有任何身份行且 `u.openid` 非空时（只有 openid 的老微信用户；所有用户的 `openid` 都非空，原生用户的是 `native-` 占位串，所以不能只看 openid 是否为空）补上 `wechat`；有赠送行时用 `membershipdomain.NewSnapshot` 生成快照，仅当状态为 `permanent` 或 `timed` 时填入 `Membership`，否则为 nil；`ContactMasked` 用 `domain.ContactMasked(phone, email)`；空数组保证为非 nil 切片。

- [ ] **Step 4: 实现详情查询**

在一个只读的可重复读事务中执行（`pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}`）：

1. `SELECT id, openid, nickname, avatar_url, real_name, phone_number, status, created_at, updated_at FROM users WHERE id = $1`。没有行时返回零值、`false`、`nil`。
2. `SELECT i.provider, i.subject, COALESCE((SELECT e.subject FROM auth_identities e WHERE e.user_id = i.user_id AND e.provider = 'email' LIMIT 1), '') AS linked_email FROM auth_identities i WHERE i.user_id = $1 ORDER BY i.provider`。`openid` 非空且该用户没有任何身份行时补一条 wechat 身份，`masked` 取 `MaskOpaque(openid)`（与列表的行映射规则同口径）。
3. `SELECT granted_at, expires_at, revoked_at, reason FROM membership_grants WHERE user_id = $1`。有行时用 `NewSnapshot` 生成，任何状态都保留。
4. `SELECT COUNT(*), MAX(authenticated_at) FROM auth_sessions WHERE user_id = $1 AND expires_at > now()`。

`Identities` 中只有 apple、google 且 `linked_email` 非空时才填 `LinkedEmailMasked`（值为 `MaskEmail(linked_email)`），其余为 nil。`Masked` 用 `domain.MaskIdentity(provider, subject)`。

- [ ] **Step 5: 运行测试**

Run: `go test ./internal/user/... -count=1`
Expected: 领域与应用测试 PASS；集成测试在设置了 `TEST_DATABASE_URL` 时 PASS，否则 SKIP 并在报告中说明。

- [ ] **Step 6: 提交**

```bash
git add sumly_go/internal/user/adapters/postgres/admin_repository.go sumly_go/internal/user/adapters/postgres/admin_repository_test.go
git commit -m "feat(admin): 新增用户列表与详情的 PostgreSQL 适配器"
```

---

### Task 6: 用户管理路由与 bootstrap 接线

**Files:**
- Create: `sumly_go/internal/user/adapters/http/admin_handler.go`（包名 `userhttp`）、`sumly_go/internal/user/adapters/http/admin_handler_test.go`
- Modify: `sumly_go/internal/bootstrap/dependencies.go`、`sumly_go/internal/bootstrap/router.go`、`sumly_go/internal/bootstrap/router_test.go`

**Consumes:** Task 4 的 `application.AdminService`；`sharedhttpapi`。
**Produces:**
```go
type AdminUsers interface {
	ListAdmin(context.Context, domain.AdminListFilter) (domain.AdminListResult, error)
	GetAdmin(context.Context, int64) (domain.AdminUserDetail, error)
}
type AdminRouteConfig struct { AuthMiddleware gin.HandlerFunc }
type AdminHandler struct{ /* users AdminUsers */ }
func NewAdminHandler(users AdminUsers) *AdminHandler
func (h *AdminHandler) RegisterAdminRoutes(group *gin.RouterGroup, cfg AdminRouteConfig)   // GET /users、GET /users/:id
// bootstrap
// Dependencies.AdminUsers *userhttp.AdminHandler
```

- [ ] **Step 1: 写失败的 handler 测试**

| 测试 | 断言 |
| --- | --- |
| `TestAdminListParsesQueryAndMapsResponse` | 请求 `?member=granted&status=active&provider=phone&q=%20abc%20&limit=10&offset=20`：假对象收到同样的筛选值；响应 `items[0].providers` 是数组，`membership` 的字段名与共同契约一致，`summary`、`limit`、`offset` 正确，时间为 UTC RFC 3339 |
| `TestAdminListUsesDefaultPaging` | 不带参数：假对象收到 `Limit == 20`、`Offset == 0` |
| `TestAdminListRejectsMalformedPaging` | `limit=abc`、`limit=0`、`offset=-1` → 400 |
| `TestAdminListRejectsInvalidFilters` | `member=maybe` → 422；信封 `code == 422` |
| `TestAdminGetNotFound` | 假对象返回 `sharederror.ErrNotFound` → 404 |
| `TestAdminGetRejectsBadID` | `/users/abc` → 400 |
| `TestAdminGetMapsDetail` | 响应的 `identities`、`membership`、`sessions` 字段名与共同契约一致；`identities` 为空时是 `[]` |
| `TestAdminUserRoutesFailClosedWithoutAuth` | `AuthMiddleware` 为 nil → 503 |
| `TestAdminUserRoutesUseAuthMiddleware` | 中间件写入 401 → 401，假对象未被调用 |

- [ ] **Step 2: 运行确认失败**

Run: `go test ./internal/user/adapters/http/...`
Expected: 编译失败。

- [ ] **Step 3: 实现 handler**

- 查询参数到筛选的映射：`member`、`status`、`provider`、`q` 原样读取后交给用例归一化；`limit`、`offset` 按 feedback 的方式解析，不是正整数（offset 允许 0）时返回 400。
- 响应结构体使用指针切片保证空数组：`Providers` 初始化为 `[]string{}`，`Identities` 初始化为空切片，`Items` 同理。
- 详情的 `real_name`、`avatar_url` 为空时输出 null。

Run: `go test ./internal/user/adapters/http/... -count=1`
Expected: PASS。

- [ ] **Step 4: 写失败的 router 测试并接线**

`router_test.go` 新增 `routerAdminUsersUseCase` 与 `TestAdminUserRoutesRequireAuthButSkipPasswordGate`（原名 `TestAdminUserRoutesWiringAuthAndPasswordGate`，收尾时按它实际验证的内容改名）：

| 请求 | 断言 |
| --- | --- |
| 无令牌 `GET /api/v1/admin/users` | 401 |
| `initial-admin-token`（未改密）`GET /api/v1/admin/users/5` | 200（只读接口不要求已改密） |

Run: `go test ./internal/bootstrap/ -run TestAdminUserRoutes -count=1` → Expected: 编译失败。

接线：`Dependencies` 增加 `AdminUsers *userhttp.AdminHandler`；`dependencies.go` 构造 `userhttp.NewAdminHandler(userapplication.NewAdminService(userpostgres.NewAdminRepository(pool)))`；`router.go` 在 membership 之前注册：

```go
if dependencies.AdminUsers != nil {
	usersCfg := userhttp.AdminRouteConfig{}
	if dependencies.AppConfig != nil {
		usersCfg.AuthMiddleware = dependencies.AppConfig.AdminAuthMiddleware()
	}
	dependencies.AdminUsers.RegisterAdminRoutes(admin, usersCfg)
}
```

Run: `go test ./internal/bootstrap/ ./internal/user/... -count=1` → Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add sumly_go/internal/user/adapters/http/admin_handler.go sumly_go/internal/user/adapters/http/admin_handler_test.go sumly_go/internal/bootstrap
git commit -m "feat(admin): 新增用户列表与详情管理接口及路由接线"
```

---

### Task 7: 契约文档、AGENTS 与全量验证

**Files:**
- Modify: `sumly_go/docs/openapi.yaml`
- Modify: `sumly_go/docs/membership-grants.md`
- Modify: `sumly_go/AGENTS.md`

- [ ] **Step 1: 写入 OpenAPI**

在 `paths` 增加 4 条：`/api/v1/admin/users`、`/api/v1/admin/users/{id}`、`/api/v1/admin/users/{id}/membership-grant`、`/api/v1/admin/users/{id}/membership-grant/revoke`。标签 `Admin Users`，`operationId` 依次为 `listAdminUsers`、`getAdminUser`、`setAdminMembershipGrant`、`revokeAdminMembershipGrant`；鉴权引用文件里已有的 bearer 锚点，错误响应引用已有的标准错误锚点。`components/schemas` 新增 `AdminMembership`、`AdminUserSummary`、`AdminUserListResponse`、`AdminUserIdentity`、`AdminUserDetail`、`AdminSetGrantRequest`、`AdminRevokeRequest`，字段与共同契约逐一对应。路径参数统一写作 `{id}`，四条路径依次为 `/api/v1/admin/users`、`/api/v1/admin/users/{id}`、`/api/v1/admin/users/{id}/membership-grant`、`/api/v1/admin/users/{id}/membership-grant/revoke`。

- [ ] **Step 2: 更新 `docs/membership-grants.md`**

把“没有公开写接口”改为：写入通过管理后台接口完成（列出两个接口、必填原因、到期时间校验、每次写入记录到 `admin_operation_logs`），手工 SQL 仅保留为应急方式；补充“当前有有效赠送时为修改，否则为新赠送”的规则，以及用户端在下次登录或回到前台刷新时生效。

- [ ] **Step 3: 更新 `sumly_go/AGENTS.md`**

- “项目定位”的模块清单补上 `membership`、`feedback`、`analytics`、`appconfig`。
- 把“管理端尚未实现”改为：管理路由按模块各自提供 `RegisterAdminRoutes`，由 `bootstrap` 挂到 `/api/v1/admin`，统一使用管理员会话鉴权，写接口必须经过“已改密”中间件。
- 架构约束新增三条：`membership_grants` 的写操作只属于 `internal/membership`，其他模块只读；管理员的写操作必须写入 `admin_operation_logs`（与业务写入同一事务）；管理接口返回的手机号、邮箱、openid 及第三方标识一律由服务端脱敏。

- [ ] **Step 4: 全量验证**

Run:
```bash
cd sumly_go && gofmt -l . && go test ./... -count=1 && go vet ./... && go build -o /tmp/sumly-go-api ./cmd/api
```
Expected: gofmt 无输出；全部 PASS；vet 与 build 无错误。报告里分开写明：哪些集成测试真实执行、哪些因为没有 `TEST_DATABASE_URL` 被跳过。

- [ ] **Step 5: 提交**

```bash
git add sumly_go/docs/openapi.yaml sumly_go/docs/membership-grants.md sumly_go/AGENTS.md
git commit -m "docs(admin): 登记用户管理接口契约并同步会员赠送与模块约定"
```

---

## 完成标准

- [ ] 7 个任务全部完成，每个任务都有对应的本地提交，`git status` 中只剩与本计划无关的改动。
- [ ] `go test ./...`、`go vet ./...`、`go build` 通过；集成测试的执行或跳过情况如实记录。
- [ ] 未推送、未部署、未连接生产数据库。上线需用户明确要求，并按根目录 `AGENTS.md` 先推送再部署；部署时先执行迁移 `00019`，再重启服务。
