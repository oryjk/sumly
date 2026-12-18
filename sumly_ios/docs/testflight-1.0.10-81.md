# 记金 1.0.10（81）公共行情与宏观分档

2026-12-18，主应用与 Widget 使用 `main` 提交 `0549ea3770965a9573de1285f44b6ea3b2692a29`。生产切换和上传前已确认 origin/main 与该提交一致。此次追加变更包含 [构建 80](testflight-1.0.10-80.md) 的全景改动。旧客户端退出条件见 [兼容清理记录](../../docs/compatibility.md)。

## 计算边界

- 后端提供人民币每克开高低、昨收、涨跌额、涨跌幅及沪伦价差。display.day 适用于国内日盘加夜盘的全天图，display.session 适用于当前交易时段。旧原币报价字段保留。美债压力和实际利率分档也由后端给出。
- iOS 选择展示口径，负责曲线坐标与单位换算、缩放、选点、区间统计、格式化、本地化和配色。个人账本和收益试算继续在本地运行。没有改变个人交易数据上传范围。

## 生产

保留既有线上会员配置与埋点代码。以空目录解出 `git archive fc7fd83b31599f6648da6f070626d439f809c789 sumly_go`，覆盖 `git archive 0549ea3770965a9573de1285f44b6ea3b2692a29 sumly_go/internal/macro sumly_go/internal/market sumly_go/internal/bootstrap/router_test.go sumly_go/docs/openapi.yaml`，在 sumly_go 目录以 Go 1.26.5 运行 `GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o sumly-go-api ./cmd/api`。

peiqian 使用 `/data/sumly/releases/20261218-0549ea3`，API SHA-256 为 `9ba3946e5bbf1a4fe8d2259a59cccbe41aa9e87ec78cbb262f251512b324f74c`。保留回滚目录 `/data/sumly/releases/20261218-d033f67`。仅更新 API 文件，无数据库迁移。回滚至构建 80 的后端会使构建 81 缺少新盘口和分档字段。

## 验证

- main 和生产组合均通过 Go 测试、vet 和构建。未专门配置独立 PostgreSQL 测试库。新增凌晨跨日、正负涨跌、国际折算、缺汇率及压力分档边界测试。
- 健康检查、运行文件和三个生产入口均已核对。默认金价、Au99.99 和伦敦金报价均返回新旧字段，数值复算一致。旧目录仍为六组，新版六组加独立比较组，覆盖 47 个指标。美债压力 78.1 和实际利率 2.81% 均为 high。
- 模拟器安装并启动 81，截图显示 788.44 元/克，全天较 797.47 元下跌 9.03 元（1.13%），当前时段昨收为 792.82 元。
- iOS 测试分组执行以隔离并发通知和键盘焦点干扰。键盘 9、持仓云同步 12、其他 425，共 446 项通过。六语资源校验通过。
- 主应用与小组件的签名 IPA 已核对为 1.0.10（81），SHA-256 为 `83b9915b316aef3b1ed0b7cb47333cc88db4c4ec1a40f18443137000b09470e4`。Apple 上传记录 `bf0c95c1-f0eb-459c-a88b-eab503848aad`。
- Apple 已完成处理，状态为 `VALID` 和 `IN_BETA_TESTING`。已在内部「测试」组逐项核实该构建。外部状态为 `READY_FOR_BETA_SUBMISSION`，未发起外测或上架。
- 第三分片首次读取超时。复用同一签名 IPA 和上传记录重试，未重复归档。
