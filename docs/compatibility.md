# iOS 客户端兼容与清理

每次准备 iOS 版本时检查到期项。记录引入版本、复查版本、退出条件和清理结果。按项目维护范围，仅以受支持的 iOS 客户端作为退出依据，停更平台不阻塞清理。

## 1.0.12 内测复查（2026-12-24）

1.0.11（97）已上架，尚无证据表明最低支持版本已升至 1.0.10（80）。宏观全景旧版六板块与增量字段的旧响应继续保留。人民币盘口和美债分档保持增量契约，旧本地行情缓存仍可能缺少 `quote.display`，保留最小降级。本次仅调整视觉，未新增兼容逻辑。以上各项下次在 **1.0.13** 复查。

## 宏观全景旧版六板块

- **状态**　待清理。2026-12-18 引入，首个新版为 iOS 1.0.10（80）。2026-12-21 准备 1.0.11 时已复查：`1.0.10 (88)` 刚过审上线，存量 `1.0.9 (79)` 及更早版本尚未退出支持，暂不移除；下一次复查版本顺延至 **1.0.12**。
- **旧协议**　iOS 1.0.9（79）及以前的全量请求不带 view，客户端按 gold_relation 计分。线上仍需保留六组原始目录，不能把新分组直接返回给旧版。
- **新协议**　iOS 1.0.10（80）起请求 GET /api/v1/app/macro/indicators?view=panorama，展示后端的 kind、score、level 和 scored_count。缺少分组字段时保留明细，不在客户端重算。
- **范围**　section 单板块查询是独立功能。清理时保留单板块与指标详情查询。

### 退出检查表

- [ ] 确认新版已正式发布，最低支持的 iOS 版本已升至 1.0.10（80）或更高，且所有受支持的 iOS 构建都已使用新协议。仅上传 TestFlight 或发布新版本不能证明旧版已退出支持。若参考流量，只统计可识别的 iOS 版本，无需等待全部平台旧请求归零。
- [ ] Go MacroQuery.ListIndicators 对全量请求统一返回 BuildPanorama，移除旧全量分支、专用测试与旧契约描述。已发 iOS 构建携带 view=panorama 的请求仍须可用。
- [ ] 所有生产入口升级后，在下个 iOS 构建清理旧响应专用处理及多余 view 参数，保留真实缺数据时的占位展示。
- [ ] 验证默认请求、已发新版请求、section 筛选和详情查询。核对原油只在通胀组、比价只在比较组、缺数据无假分数。记录清理版本、提交和验证结果，关闭本项。

## 人民币盘口与美债分档

- iOS 1.0.10（81）起，主应用和小组件读取报价的 display 字段。保留原始报价和原币涨跌，旧版仍使用这些字段，原币字段也有独立业务含义。美债接口新增 fiscal_level 和 real_yield_level。
- 准备 1.0.11 时复查。此处采用增量字段，没有保留两份算法。原生报价不随旧版本退出而删除。继续保留缺失占位，以支持离线缓存和上游缺数。检查代码时禁止把业务公式重新写回客户端。

### 旧接口缺 `quote.display` 时的客户端最小兼容降级

- **状态**：待清理。2026-12-19 收口并登记，引入于 iOS 1.0.10（84+）。当 `quote.display` 字段存在时，客户端严格以服务端 `display` 为准，缺数时直接返回 `nil` 展示缺失，绝不补算；仅在 `quote.display == nil`（旧后端接口或旧本地缓存缺少 `display` 字段）时保留最小降级分支。
- **调用方**：
  - `HoldingsViewModel.resolvePreviousCNYPerGram(for:)`（`sumly_ios/Sumly/Sources/Features/Holdings/HoldingsViewModel.swift`）：优先读取 `quote.display?.day?.close ?? quote.display?.session?.close`；仅 `quote.display == nil` 时降级按 `cnyPerGram * prevClose / price` 估算昨收人民币/克用于个人持仓今日变化试算。
  - `RealtimeIntradayAxis.resolveReferenceClose(basis:quote:points:daily:)`（`sumly_ios/Sumly/Sources/Features/Home/RealtimeIntradaySession.swift`）：优先读取 `quote.display`（国内全天日+夜读 `display.day?.close`，国内单时段读 `display.session?.close`，国际读 `display.session?.close ?? display.day?.close`）；仅 `quote?.display == nil` 时降级保留旧版原币汇率换算（国际 `prevClose * usdCNY / 31.1034768`）与日线前收查找（国内日+夜 `priorTradingDayClose` / `quote.prevClose`）。
- **复查版本**：2026-12-21 准备 iOS 1.0.11 时已复查：`1.0.10 (88)` 刚上线，从 `1.0.9` 直接升级的用户本地 `MarketHistoryCache` 仍可能留存旧版无 `display` 缓存，保留最小降级分支；下一次复查版本顺延至 **1.0.12**。
- **移除条件**：确认所有生产后端实例均已稳定下发 `quote.display` 字段，且旧版无 `display` 的本地磁盘行情缓存（`MarketHistoryCache`）已过期或被新版覆盖后，删除上述两处 `quote.display == nil` 的兼容降级分支及相关旧契约降级测试，仅保留 `quote.display` 读取与缺数 `nil` 占位逻辑。

## 宏观指标增量字段与历史可见性

- 2026-12-18 引入。保留 iOS 1.0.7 至 1.0.10（83）使用的旧字段、无 view 全量六板块、section 查询与详情。2026-12-21 准备 1.0.11 时复查：`1.0.10` 刚上线，尚无旧版退出支持的证据，下一次复查版本顺延至 **1.0.12**。
- 摘要与详情按频率选择 change_periods，首项为 primary_change。无基准时省略，旧变化字段不适用时返回 null。percentile_3y 仅表示左开右闭三年内至少六期的分位。percentile_window、percentile_value、percentile_obs_count 依次尝试三年、十年、全历史，均不足六期时省略。详情分位至少三期。
- 仅全量 panorama 返回 score_basis。五组 gold_tailwind_percentile 按有效分位等权，正向取原值，负向取 100 减原值，剔除中性、PCEPILFE、CPIAUCSL、GFDEBTN 和 GLD_PRICE。贵金属为 momentum，跨资产为 comparison。美债摘要分别标明财政压力和三项驱动的观测日期。赤字保留负号。
- macro_regime 的五项权重依次为债务率 15%、财政负担 20%、央行购金 25%、美元外储占比 15%、实际利率 MA60 25%。财政负担按同一财年付息比和赤字率的原权重归一化。缺失按 50 分计入，标记 degraded 和 missing_pillars。按观测日期计算的陈旧阈值分别为 270、550、180（年度回退 460）、300、14 天，超过时保留得分并列入 stale_pillars。旧快照无明细时不补造。IMF 回退时状态为 degraded，单列 degraded_count，保留上游错误。
- 先应用 00018_macro_pit_metadata.sql，再由后台完整同步并重算历史。迁移将旧财政压力与年度购金日期移到期末，已有行的 ingested_at 只能追溯至迁移时间。回算优先使用发布日期。缺失时 COT 按报告周五、H.10 按下一周一、债务率按季末后 75 天、COFER 按季末后 92 天、购金和付息比按期末后 45 天、财政余额按自然年末后 90 天估算。日粒度不覆盖盘中发布时间、节假日额外延迟或历史修订版本。各期实际日期可得后替换估算值。
