# 记金 1.0.10（83）账号赠送权益

2026-12-18，`main`。后端来自 `7b066bfb7c98127f81a6b39c85bfebaf12f76a06`，iOS 与 Widget 来自 `3e83ac6555258b3c195f7a52dd7b0cd231b535e4`。部署、上传前分别核对 origin/main。用户明确指定本次在本机打包，使用 Release 和 JWT API。后续默认云构建的约定不变。

## 行为与范围

- 从 83 开始，登录、刷新会话和回到前台会读取当前记金账号的有效赠送。退出或换号后重新判断。原 Apple 内购保持独立，未创建 Apple 交易，未修改已有的自动续费。旧版仍按 StoreKit 规则运行。
- 数据库支持永久、限时和撤销。运维方式见[账号赠送权益](../../sumly_go/docs/membership-grants.md)。离线时沿用当前账号已缓存的未过期权益。未新增管理网页或公开写入口。

## 生产与验证

沿用 82 的线上组合。以 `git archive fc7fd83b31599f6648da6f070626d439f809c789 sumly_go` 为基础，覆盖 `git archive 7b066bfb7c98127f81a6b39c85bfebaf12f76a06 sumly_go/internal/macro sumly_go/internal/market sumly_go/internal/bootstrap/router_test.go sumly_go/docs/openapi.yaml sumly_go/db sumly_go/internal/auth sumly_go/internal/holdings/adapters/postgres/sqlc/models.go`。在 sumly_go 执行 `GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o sumly-go-api ./cmd/api`。

- peiqian 使用 `/data/sumly/releases/20261218-7b066bf`，API SHA-256 为 `dbbe70f71a09913cde4651923f2d474ab4f2521680b894b2d877000577d5f236`。先执行增量迁移 00017，再切换 API，健康检查和运行路径通过。可回滚到 `/data/sumly/releases/20261218-88d3f4a`，保留权益表，旧 API 不返回赠送字段。
- 生产库只写入获授权账号的一条永久赠送，复查实际会话查询返回有效、无到期日。三个入口的未登录访问均返回 401。未使用用户令牌登录。
- 主分支和生产组合均通过独立 PostgreSQL 测试库的 Go 测试、vet、构建。iPhone 17 模拟器安装启动成功，键盘 9 项、持仓云同步 12 项、其他 429 项均通过，六种语言各 1949 项校验通过。实际手机会员页面尚未现场核验。

## 内部分发

主应用和小组件均为 1.0.10（83），IPA SHA-256 为 `f4b852135a1774d0863df62373658cd496b2ced63cf766ed505175095e0ecd7b`。Apple 上传记录 `075d5f29-68d6-4612-a970-6db3a7ee050e` 已完成处理，状态为 VALID、IN_BETA_TESTING。内部「测试」组自动分发开启且已包含 83。未发起外测或上架。
