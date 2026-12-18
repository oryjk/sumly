# 记金 1.0.10（84）宏观指标全面修复与后端部署记录

2026-12-18，分支 `main`。Go 后端源码提交 `03da805`，iOS 与小组件源码提交 `a7e9e5d`。部署前已核对 `origin/main` 包含全部提交。

## 变更范围

- **后端（`03da805`）**：修复财政盈余反向加压 Bug（`math.Max(0, -v)`）、财年 Q3/Q2 对齐与日期戳；迁移 IMF COFER 至新版 SDMX API（`api.imf.org`）并禁止回退吞错；按频率规范变化窗口并增量下发 `primary_change` / `change_periods`；修正 `FYFSGDA188S` 方向元数据并重构宏观全景五板块为方向对齐的黄金顺风分位（`score_basis=gold_tailwind_percentile`）；升级央行净购金 WGC 修订值与滚动四季 TTM；长期宏观改为正交五支柱（含 MA60 实际利率、去重债务/GDP、降级与陈旧标记）；新增数据库迁移 `00018_macro_pit_metadata.sql` 与 COT 周五发布日 PIT 过滤；修复 BTC 双窗口日频合并、Yahoo 债券 ETF 未复权收盘价、`CNY=X` 汇率尾部补充、上海金溢价 3 日平滑与 SPDR 指数退避重试。
- **iOS（`a7e9e5d`）**：主应用与小组件递增至 `1.0.10 (84)`；适配动态周期变化、动态分位窗口、美债压力表所属财年与真三因子驱动项、长期宏观降级/陈旧提示与正交五支柱、顺风分位标签、`degraded` 同步状态及六语 1,965 键本地化。

## 后端生产部署与验证

沿用构建 83 的生产组合：以 `git archive fc7fd83b31599f6648da6f070626d439f809c789 sumly_go` 为基础，覆盖 `git archive 03da805 sumly_go/internal/macro sumly_go/internal/market sumly_go/internal/bootstrap/router_test.go sumly_go/docs/openapi.yaml sumly_go/db sumly_go/internal/auth sumly_go/internal/holdings/adapters/postgres/sqlc/models.go`，全量通过 `go test ./...` 与 `go vet ./...` 后交叉编译 Linux amd64 二进制。

- `peiqian` 运行目录：`/data/sumly/releases/20261218-03da805`（回滚目录 `/data/sumly/releases/20261218-7b066bf`）。
- `sumly-go-api` SHA-256：`f2ee73fa58623107574801db076ccb4d1bc99dcc567e7e2bea1d571b489cb709`。
- `dbmigrate` SHA-256：`165f670ccf2b243614500be8a2e373009239cbeb05567abe9782cec607c6a719`。
- 数据库先执行迁移 `00018_macro_pit_metadata.sql`（`10.51ms` 成功），随后切换软链并重启 `sumly-go-api`（`active`）。
- 后台 `SyncAll` 47/47 重算完成实盘核验：
  - 短期温度 `33.7°`（偏冷区间，5 维全部可用）；长期宏观支撑 `66.2` 分（`tailwind`，正交五支柱全部在线：`debt_to_gdp=78.58`、`fiscal_burden=78.40`、`cb_gold_net=78.78`（TTM `897.2` 吨）、`usd_reserve_share=89.03`、`real_yield_10y=22.75`（MA60 `2.79%`），`degraded=false`）。
  - `USD_RESERVE_SHARE` 新版 IMF SDMX 实盘打通，拉回 `111` 条完整季度记录至 `2026-07-01`（`56.33%`）。
  - `FISCAL_STRESS` 历史盈余年 `2000-09-30` 已修正为 `22.8`（原错误 `28.5`），`2025-09-30` 财年 Q3 对齐修正为 `78.0`（原 `78.1`）。
  - 宏观全景顺风分位：`treasury_fiscal=80.3%`、`opportunity_cost=22.5%`、`dollar_liquidity=9.5%`、`inflation_growth=62.7%`、`official_market=14.9°`、`risk_temperature=47.7%`。
  - 注：该轮同步中有少数 Yahoo / Blockchain.com 节点遇瞬时海外网络/TLS 超时（`SHV`、`BTC_USD` 等），保留既有完整历史数据并在下个周期自动重试。

## iOS 验证与分发状态

- 本地回归验证全绿：`verify_i18n.py` 六语 1,965/1,965 键零错误，`swift test` 35/35 通过，iPhone 17 串行全量单测 `455/455` 通过。
- Xcode Cloud 已关联 GitHub `oryjk/sumly`，已启用 `Default` 工作流（`3F5D89D2-706B-49E0-BBC1-03BD152E926D`）。归档使用 `main` 的 Sumly 共享方案，发布目标为内部「测试」组。
- 首次云端归档使用默认编号 1，生成了归档与签名包。由于 1.0.10 已分发到 83，在 App Store Connect 将下一个构建版本编号从 2 调整为 84。
- Xcode Cloud 确认构建 `1.0.10 (84)`，分支 `main`，提交 `436a6c4267036fa47d62d13fdf16728a64671206`，运行 ID `82fa7009-5360-4b4e-9942-198b86aaa27a`。
- 兼容检查见 [兼容与清理记录](../../docs/compatibility.md)。旧版退出条件尚未满足，准备 1.0.11 时复查。
- TestFlight 构建 ID `dc4fdba0-1586-488e-9b8c-4dfb563ad915`。Apple 处理通过后，内部「测试」组已开自动分发但当时尚未包含 84。通过 API 补加后确认组内包含该构建，`processingState=VALID`、`internalBuildState=IN_BETA_TESTING`。后续云端归档仍须核对组内是否包含实际构建。
- 本次只分发到内部「测试」组，未提交外部测试或 App Store 审核。
