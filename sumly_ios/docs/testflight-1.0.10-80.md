# 记金 1.0.10（80）宏观全景与内部测试

2026-12-18，源码分支 `main`，源码提交 `d033f670c7026a14b0b069ba0d5cefca121b47f3`。已在生产切换与内测上传前核实 origin/main 包含该提交。主应用和 Widget 均为 1.0.10（80）。兼容清理按 [iOS 退出检查表](../../docs/compatibility.md) 执行。

## 生产 Go API

生产目录 `/data/sumly/releases/20261218-d033f67`，上一版 `/data/sumly/releases/20261206-fc7fd83` 可供回滚。仅替换 API 可执行文件，保留管理端、数据库文件和运行配置，未执行迁移。

为避免同时开启未部署的会员开关与埋点，按以下已推送的两个 main 提交构建。以空目录为目标，解出 `git archive fc7fd83b31599f6648da6f070626d439f809c789 sumly_go`，再覆盖 `git archive d033f670c7026a14b0b069ba0d5cefca121b47f3 sumly_go/internal/macro sumly_go/internal/bootstrap/router_test.go sumly_go/docs/openapi.yaml`。在解出的 sumly_go 下使用 Go 1.26.5 和 `GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o sumly-go-api ./cmd/api`。API 文件 SHA-256 为 `67a713d756a526130797d35c3a6ac9e617571b0a7adb1cd6ab62ae38bad48fac`。

- main 与生产组合源码均通过 Go 全量单测、vet 和构建。未专门配置独立 PostgreSQL 集成库。
- peiqian 上 systemd 服务为 active，核对运行文件及健康检查。主站、backup 和 home 入口旧版全量返回 6 组，新版返回 6 个计分板块和 1 个比较组，均覆盖 47 个不同指标。旧版 official_market 筛选返回 9 项。backup 单板块请求一次 TLS 失败后重试成功。
- 12 月 18 日黄金短期热度 29.8°，长期支撑 67.3 分。贵金属动量为 14.9°，用各自历史行情复算为 14.9369。黄金、白银、XAU、HUI 权重分别为 50%、30%、10%、10%。每项按 200 日均线偏离历史分位 70% 和 RSI14 30% 合成。其余五组显示近三年原始分位均值，原油归入通胀。两个比价不计分。

## iOS 验证

- 删除全景本地评分与按目录兜底的计算。模拟器安装启动、首页和全景卡片渲染截图检查通过。全景渲染使用测试数据，线上数据另经 API 核验。
- 修正说明文案后，iOS 全量并跑曾在 HoldingsCloud 通知栈出现中断。将键盘套件单独运行后，9 项与其余 436 项分别通过，共 445 项。未修改持仓或键盘逻辑。六种语言各 1929 个键校验通过。
- 通过 make upload 归档和签名。IPA SHA-256 为 `20b82e959434946175af14d4f0b5aaaa787f6caeca3545034efb9bc07c0ae4eb`。Apple 上传记录 `5645e7d5-fb5f-4771-b139-c5b9197e3df3`。
- Apple 已完成处理，状态为 `VALID` 和 `IN_BETA_TESTING`。已在内部「测试」组逐项核实该构建。外部状态为 `READY_FOR_BETA_SUBMISSION`，未发起外测或上架。
