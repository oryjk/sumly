# 记金 1.0.10（82）日线指标与画线

2026-12-18，分支 `main`。Go 接口来自 `88d3f4a7f035dd5c25820190be53581ba5b849e8`，iOS 和小组件来自 `7b5552d3f7339101329c4b5b9d2ddeabb5fbb8b0`。部署和本机归档前分别核对过 origin/main。

## 功能与验证

- 在历史走势选择一项主图指标（MA、BOLL）及最多两项副图（MACD、RSI、KDJ）。默认关闭，偏好保存在设备上。按交易日对齐，实时分时与年度点无日线指标。后端按可用历史完整计算，再裁剪到请求条数。客户端仅处理显示单位、绘制、手势和选点。
- 趋势线、水平线可移动、删除、撤销，趋势线可拖动端点。按国内和国际行情分别在本机存储时间与人民币每克价格，不跨设备同步。
- 主分支及生产组合通过 Go 测试、vet 和构建，未额外配置独立 PostgreSQL 测试库。以国内和国际日线独立复算 12 月 17 日五项指标，与线上结果相符。主站、backup、home 的最新单条数据与 90 条请求末条一致。
- iPhone 17 模拟器分组测试通过 9 + 12 + 428 项。六语各 1947 项通过。安装启动后使用临时启动参数查看真实行情上的指标和示例线条。画线操作逻辑由测试覆盖，未做真机触摸验证。

## 后端

沿用构建 81 的生产组合，取 `git archive fc7fd83b31599f6648da6f070626d439f809c789 sumly_go`，覆盖 `git archive 88d3f4a7f035dd5c25820190be53581ba5b849e8 sumly_go/internal/macro sumly_go/internal/market sumly_go/internal/bootstrap/router_test.go sumly_go/docs/openapi.yaml`。在 sumly_go 运行 `GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o sumly-go-api ./cmd/api`。

peiqian 运行目录为 `/data/sumly/releases/20261218-88d3f4a`，API SHA-256 为 `a03ad085046c844764db0344cecb4d775dfbeef29ae4342a92ae1029c90f5fac`，健康检查与运行路径核实通过。仅新增接口，旧客户端不依赖该接口，无数据库迁移。回滚目录 `/data/sumly/releases/20261218-0549ea3`，回滚后指标不可用。

## iOS 分发

用户指定本次走本机 Release 归档和 JWT API 上传。已提交 XcodeGen 工程、共享 Scheme 和 Cloud 自动签名配置供后续使用。Apple 侧尚未完成记金的首次 Xcode Cloud 工作流关联。

签名 IPA 的主应用与小组件均为 1.0.10（82），SHA-256 为 `685b22ce4ae1fc0762f21153f88ff046723c16f864844d7e869e5dfd80036454`。Apple 上传记录为 `95f56485-2082-450e-abc4-7be139d3e45c`。三个分片上传成功，22:04 Apple 仍在处理，未返回错误或警告。未提交外测或上架。

随后 Apple 完成处理并返回 VALID、IN_BETA_TESTING。内部「测试」组已包含 82，自动分发开启。外部状态为 READY_FOR_BETA_SUBMISSION。
