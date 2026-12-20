import SwiftUI

/// 黄金课堂文章分类。
enum GoldKnowledgeCategory: String, CaseIterable, Identifiable, Sendable, Hashable {
    case market
    case technical
    case macro
    case positioning
    case holdings

    var id: String { rawValue }

    var localizedTitle: String {
        switch self {
        case .market: L10n.tr("行情与价差")
        case .technical: L10n.tr("技术指标")
        case .macro: L10n.tr("宏观与美债")
        case .positioning: L10n.tr("期货与资金")
        case .holdings: L10n.tr("记账与回收")
        }
    }

    var systemImage: String {
        switch self {
        case .market: "chart.line.uptrend.xyaxis"
        case .technical: "waveform.path.ecg"
        case .macro: "globe.americas"
        case .positioning: "chart.bar.doc.horizontal"
        case .holdings: "tray.full"
        }
    }
}

/// 知识卡中的单个要点（例如图中的某条线或核心概念）。
struct GoldKnowledgePoint: Identifiable, Sendable, Hashable {
    enum Accent: String, Sendable, Hashable {
        case gold, up, down, secondary, tertiary
    }

    let id: String
    let accent: Accent
    let title: String
    let detail: String

    var color: Color {
        switch accent {
        case .gold: GoldTheme.gold
        case .up: GoldTheme.up
        case .down: GoldTheme.down
        case .secondary: GoldTheme.chartSecondary
        case .tertiary: GoldTheme.chartTertiary
        }
    }
}

/// 知识卡中的区间/分位档位说明（支持高亮当前所处档位）。
struct GoldKnowledgeBand: Identifiable, Sendable, Hashable {
    enum Tone: String, Sendable, Hashable {
        case cool, neutral, warm, hot
    }

    let id: String
    let range: String
    let title: String
    let note: String
    let tone: Tone

    var color: Color {
        switch tone {
        case .cool: GoldTheme.tempCool
        case .neutral: GoldTheme.goldSoft
        case .warm: GoldTheme.tempWarm
        case .hot: GoldTheme.tempHot
        }
    }
}

/// 一篇完整的黄金金融知识卡片（同时用于图表 `?` 弹窗与「黄金课堂」搜索目录）。
struct GoldKnowledgeArticle: Identifiable, Sendable, Hashable {
    let id: String
    let category: GoldKnowledgeCategory
    let systemImage: String
    let title: String
    let subtitle: String
    /// 搜索关键词（包含中文术语、英文缩写与常见口语词）。
    let keywords: [String]
    let whatTitle: String
    let whatItIs: String
    let exampleTitle: String
    let exampleBadge: String?
    let defaultExample: String
    let pointsTitle: String?
    let points: [GoldKnowledgePoint]
    let bandsTitle: String?
    let bandsIntro: String?
    let bands: [GoldKnowledgeBand]
}

/// 黄金课堂统一内容目录与搜索过滤内核。
enum GoldKnowledgeCatalog {
    enum ArticleID {
        static let cftcCot = "cftc-cot"
        static let shanghaiPremium = "shanghai-premium"
        static let goldUnits = "gold-units"
        static let techMA = "tech-ma"
        static let techBOLL = "tech-boll"
        static let techMACD = "tech-macd"
        static let techRSI = "tech-rsi"
        static let techKDJ = "tech-kdj"
        static let realYield10Y = "real-yield-10y"
        static let usDebtFiscal = "us-debt-fiscal"
        static let goldTemperature = "gold-temperature"
        static let trueBreakeven = "true-breakeven"
        static let marketRegime = "market-regime"
    }

    static var hotKeywords: [String] {
        [
            "CFTC",
            "MACD",
            "RSI",
            L10n.tr("沪伦价差"),
            L10n.tr("实际利率"),
            L10n.tr("保本价"),
        ]
    }

    static func article(for technicalKind: TechnicalKind) -> GoldKnowledgeArticle {
        let id: String = switch technicalKind {
        case .ma: ArticleID.techMA
        case .boll: ArticleID.techBOLL
        case .macd: ArticleID.techMACD
        case .rsi: ArticleID.techRSI
        case .kdj: ArticleID.techKDJ
        }
        return article(id: id) ?? allArticles[0]
    }

    static func article(id: String) -> GoldKnowledgeArticle? {
        allArticles.first { $0.id == id }
    }

    /// 内置离线兜底目录（已转换为标准 Markdown）。远端目录由 `GoldKnowledgeStore` 拉取后按 `id` 覆盖。
    static var allArticles: [GoldKnowledgeArticle] { builtInArticles }

    static var builtInArticles: [GoldKnowledgeArticle] {
        legacyArticles.map(markdownArticle(fromLegacy:))
    }

    /// 远端字段缺失时用于补齐分类、图标等元数据的内置模板。
    static func builtInArticleTemplate(id: String) -> GoldKnowledgeArticle? {
        builtInArticles.first { $0.id == id }
    }

    /// 把内置文案中的旧式分行（`•` 行、圆圈数字 `①`–`⑳` 行）转换为标准 Markdown 列表，并在段落与列表之间补空行。
    static func markdown(fromLegacy text: String) -> String {
        var output: [String] = []
        var previousWasList: Bool?
        for rawLine in text.replacingOccurrences(of: "\r\n", with: "\n").components(separatedBy: "\n") {
            let line = rawLine.trimmingCharacters(in: .whitespaces)
            guard !line.isEmpty else {
                output.append("")
                previousWasList = nil
                continue
            }
            var converted = line
            var isList = false
            if let scalar = line.unicodeScalars.first, (0x2460...0x2473).contains(scalar.value) {
                let rest = String(line.unicodeScalars.dropFirst()).trimmingCharacters(in: .whitespaces)
                converted = "\(scalar.value - 0x2460 + 1). " + rest
                isList = true
            } else if line.hasPrefix("•") {
                converted = "- " + line.dropFirst().trimmingCharacters(in: .whitespaces)
                isList = true
            } else if SumlyMarkdownParser.bulletItem(line) != nil || SumlyMarkdownParser.orderedItem(line) != nil {
                isList = true
            }
            if let previous = previousWasList, previous != isList { output.append("") }
            output.append(converted)
            previousWasList = isList
        }
        return output.joined(separator: "\n")
    }

    static func markdownArticle(fromLegacy article: GoldKnowledgeArticle) -> GoldKnowledgeArticle {
        GoldKnowledgeArticle(
            id: article.id,
            category: article.category,
            systemImage: article.systemImage,
            title: article.title,
            subtitle: article.subtitle,
            keywords: article.keywords,
            whatTitle: article.whatTitle,
            whatItIs: markdown(fromLegacy: article.whatItIs),
            exampleTitle: article.exampleTitle,
            exampleBadge: article.exampleBadge,
            defaultExample: markdown(fromLegacy: article.defaultExample),
            pointsTitle: article.pointsTitle,
            points: article.points.map {
                GoldKnowledgePoint(id: $0.id, accent: $0.accent, title: $0.title, detail: markdown(fromLegacy: $0.detail))
            },
            bandsTitle: article.bandsTitle,
            bandsIntro: article.bandsIntro.map(markdown(fromLegacy:)),
            bands: article.bands.map {
                GoldKnowledgeBand(id: $0.id, range: $0.range, title: $0.title, note: markdown(fromLegacy: $0.note), tone: $0.tone)
            }
        )
    }

    private static var legacyArticles: [GoldKnowledgeArticle] {
        [
            cftcCotArticle,
            shanghaiPremiumArticle,
            goldUnitsArticle,
            techMAArticle,
            techBOLLArticle,
            techMACDArticle,
            techRSIArticle,
            techKDJArticle,
            marketRegimeArticle,
            realYield10YArticle,
            usDebtFiscalArticle,
            goldTemperatureArticle,
            trueBreakevenArticle,
        ]
    }

    // MARK: - 搜索过滤（纯函数，支持中文、英文缩写与多词空格匹配）

    static func filter(
        articles: [GoldKnowledgeArticle]? = nil,
        category: GoldKnowledgeCategory? = nil,
        query: String
    ) -> [GoldKnowledgeArticle] {
        let source = articles ?? allArticles
        let scoped = category.map { cat in source.filter { $0.category == cat } } ?? source
        let tokens = query
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased()
            .split(whereSeparator: { $0.isWhitespace })
            .map(String.init)
        guard !tokens.isEmpty else { return scoped }

        return scoped.filter { article in
            let haystack = searchableText(for: article)
            return tokens.allSatisfy { haystack.contains($0) }
        }
    }

    private static func searchableText(for article: GoldKnowledgeArticle) -> String {
        var parts: [String] = [
            article.id,
            article.category.localizedTitle,
            article.title,
            article.subtitle,
            article.whatItIs,
            article.defaultExample,
        ]
        parts.append(contentsOf: article.keywords)
        if let badge = article.exampleBadge { parts.append(badge) }
        if let intro = article.bandsIntro { parts.append(intro) }
        for point in article.points {
            parts.append(point.title)
            parts.append(point.detail)
        }
        for band in article.bands {
            parts.append(band.range)
            parts.append(band.title)
            parts.append(band.note)
        }
        return parts.joined(separator: " ").lowercased()
    }

    // MARK: - 13 篇黄金金融知识卡

    private static var cftcCotArticle: GoldKnowledgeArticle {
        GoldKnowledgeArticle(
            id: ArticleID.cftcCot,
            category: .positioning,
            systemImage: "chart.bar.doc.horizontal",
            title: L10n.tr("看懂 CFTC 黄金持仓"),
            subtitle: L10n.tr("1 手合约有多大、红蓝两条线代表谁，以及如何看历史拥挤度"),
            keywords: ["CFTC", "COT", "COMEX", "Managed Money", "Swap", L10n.tr("期货"), L10n.tr("持仓"), L10n.tr("净多"), L10n.tr("手"), L10n.tr("分位")],
            whatTitle: L10n.tr("什么是 CFTC 持仓周报？"),
            whatItIs: L10n.tr("美国商品期货交易委员会（CFTC）每周五公布纽约 COMEX 黄金期货的持仓明细（统计截至当周二），像一份透明的筹码体检表，用来观察全球机构资金的多空押注与短期情绪拥挤度。"),
            exampleTitle: L10n.tr("10 万、20 万手有多大？"),
            exampleBadge: L10n.tr("1 手 = 100 盎司"),
            defaultExample: L10n.tr("举例：若图中管理基金净多显示 +20 万手，相当于华尔街投机资金在期货市场上净看多约 622 吨黄金。"),
            pointsTitle: L10n.tr("两条线为什么像照镜子？"),
            points: [
                GoldKnowledgePoint(
                    id: "mm",
                    accent: .up,
                    title: L10n.tr("管理基金净多（Managed Money）"),
                    detail: L10n.tr("对冲基金、CTA 等趋势资金的「多单 − 空单」，是市场短期情绪的主导力量。净多越高，说明追涨看多的资金越集中。")
                ),
                GoldKnowledgePoint(
                    id: "swap",
                    accent: .secondary,
                    title: L10n.tr("Swap 净头寸（商业银行 / 做市商）"),
                    detail: L10n.tr("华尔街做市商与掉期交易商的对冲对手盘。当基金集中买多时，做市商需要卖出合约承接，因此常年呈现与红线对称的负值。")
                ),
            ],
            bandsTitle: L10n.tr("怎么看历史分位与周度变化？"),
            bandsIntro: L10n.tr("单看绝对手数容易受总盘子大小影响，因此通常用「管理基金净多 ÷ 总持仓」在过去 3 年所处的历史分位，配合「较上周变化」来判断情绪冷热："),
            bands: [
                GoldKnowledgeBand(id: "extreme", range: "≥ 80%", title: L10n.tr("极度拥挤"), note: L10n.tr("多头筹码极度集中，短期一旦遇利空易出现集中获利了结与剧烈波动。"), tone: .hot),
                GoldKnowledgeBand(id: "elevated", range: "65%–80%", title: L10n.tr("多头偏拥挤"), note: L10n.tr("做多情绪偏热，资金仓位较重，追高性价比相对下降。"), tone: .warm),
                GoldKnowledgeBand(id: "neutral", range: "20%–65%", title: L10n.tr("中性均衡"), note: L10n.tr("多空仓位相对均衡，短期拥挤度未处于极端状态。"), tone: .neutral),
                GoldKnowledgeBand(id: "low", range: "< 20%", title: L10n.tr("筹码偏轻"), note: L10n.tr("投机多头清洗较充分、筹码偏轻，往往对应情绪低谷或抛压放缓区间。"), tone: .cool),
            ]
        )
    }

    private static var shanghaiPremiumArticle: GoldKnowledgeArticle {
        GoldKnowledgeArticle(
            id: ArticleID.shanghaiPremium,
            category: .market,
            systemImage: "arrow.left.arrow.right.circle",
            title: L10n.tr("沪伦价差与上海金溢价"),
            subtitle: L10n.tr("为什么国内金价有时比伦敦金折算价贵几元甚至十几元？"),
            keywords: ["Au99.99", "SGE", "XAUUSD", "Premium", L10n.tr("沪伦价差"), L10n.tr("国内溢价"), L10n.tr("国内折价"), L10n.tr("上海金溢价")],
            whatTitle: L10n.tr("什么是沪伦价差？"),
            whatItIs: L10n.tr("沪伦价差等于「上海黄金交易所 Au99.99 现货价」减去「伦敦金按实时汇率换算成的人民币克价」。它直接反映国内实物黄金供需相较国际市场的冷热程度。"),
            exampleTitle: L10n.tr("举个身边的例子"),
            exampleBadge: L10n.tr("溢价 vs 折价"),
            defaultExample: L10n.tr("举例：若伦敦金折合 680 元/克、国内 Au99.99 为 692 元/克，则国内溢价 +12 元/克——相当于国内买 100 克金条比国际基准多花 1,200 元。"),
            pointsTitle: L10n.tr("为什么会出现价差？"),
            points: [
                GoldKnowledgePoint(id: "supply", accent: .up, title: L10n.tr("国内溢价（正值）"), detail: L10n.tr("通常出现在国内婚庆/节日实物旺季、投资买盘集中，或阶段性进口黄金配额偏紧时，说明国内买气强于海外。")),
                GoldKnowledgePoint(id: "discount", accent: .down, title: L10n.tr("国内折价（负值）"), detail: L10n.tr("当海外金价急涨而国内跟涨乏力、或国内获利回吐较集中时，国内价格可能暂时低于国际换算价。")),
            ],
            bandsTitle: nil,
            bandsIntro: nil,
            bands: []
        )
    }

    private static var goldUnitsArticle: GoldKnowledgeArticle {
        GoldKnowledgeArticle(
            id: ArticleID.goldUnits,
            category: .market,
            systemImage: "scalemass.fill",
            title: L10n.tr("伦敦金与人民币克价怎么换算？"),
            subtitle: L10n.tr("一分钟搞懂盎司、克、美元汇率和国内金价的关系"),
            keywords: ["oz", "USD", "CNY", "31.1035", "XAUUSD", L10n.tr("盎司"), L10n.tr("克"), L10n.tr("汇率"), L10n.tr("换算")],
            whatTitle: L10n.tr("为什么国际新闻报美元/盎司？"),
            whatItIs: L10n.tr("国际黄金市场沿用「金衡盎司（Troy Ounce）」计价，1 金衡盎司严格等于 31.1034768 克。换算成国内熟悉的人民币元/克，只需乘以美元兑人民币汇率再除以 31.1035。"),
            exampleTitle: L10n.tr("带入数字算一遍"),
            exampleBadge: "1 oz = 31.1035 g",
            defaultExample: L10n.tr("举例：伦敦金 3,000 美元/盎司、美元兑人民币汇率 7.20，则国际折合人民币克价为 3000 × 7.20 ÷ 31.1035 ≈ 694.46 元/克。"),
            pointsTitle: L10n.tr("看盘时要记住的两点"),
            points: [
                GoldKnowledgePoint(id: "fx", accent: .gold, title: L10n.tr("汇率也会影响你手里黄金的涨跌"), detail: L10n.tr("哪怕国际美元金价横盘不动，只要人民币相对美元走弱，国内人民币计价的黄金也会同步上涨；反之亦然。")),
                GoldKnowledgePoint(id: "purity", accent: .secondary, title: L10n.tr("纯度与实物工艺差异"), detail: L10n.tr("Au99.99 指纯度 99.99% 的原料金价；金店首饰标价在此基础上还包含品牌溢价与加工费。")),
            ],
            bandsTitle: nil,
            bandsIntro: nil,
            bands: []
        )
    }

    private static var techMAArticle: GoldKnowledgeArticle {
        GoldKnowledgeArticle(
            id: ArticleID.techMA,
            category: .technical,
            systemImage: "waveform.path",
            title: L10n.tr("均线（MA 5 / 10 / 20）"),
            subtitle: L10n.tr("用过去几天的平均成交价，看清趋势方向与支撑阻力"),
            keywords: ["MA", "MA5", "MA10", "MA20", "Moving Average", L10n.tr("均线"), L10n.tr("金叉"), L10n.tr("死叉"), L10n.tr("趋势")],
            whatTitle: L10n.tr("什么是均线（MA）？"),
            whatItIs: L10n.tr("均线是最近 N 个交易日收盘价的算术平均值，相当于近 N 天入场资金的平均持仓成本。MA5 反应最灵敏（约 1 周），MA20 更平滑（约 1 个月）。"),
            exampleTitle: L10n.tr("举个通俗例子"),
            exampleBadge: "MA5 / MA10 / MA20",
            defaultExample: L10n.tr("举例：若 MA5=705、MA10=698、MA20=688 且金价站在三条线之上，说明过去一周到一月入场的人整体都在盈利，短期处于顺势上升节奏。"),
            pointsTitle: L10n.tr("看图重点"),
            points: [
                GoldKnowledgePoint(id: "align", accent: .up, title: L10n.tr("多头排列与金叉"), detail: L10n.tr("短均线在长均线上方且同步向上，代表近期买盘推升稳定；MA5 由下向上穿过 MA20 常被称为金叉。")),
                GoldKnowledgePoint(id: "lag", accent: .secondary, title: L10n.tr("震荡市的局限性"), detail: L10n.tr("均线天然滞后于最新价格，在横盘震荡行情中容易频繁上下交叉，单独使用容易产生假信号。")),
            ],
            bandsTitle: nil,
            bandsIntro: nil,
            bands: []
        )
    }

    private static var techBOLLArticle: GoldKnowledgeArticle {
        GoldKnowledgeArticle(
            id: ArticleID.techBOLL,
            category: .technical,
            systemImage: "lines.measurement.horizontal",
            title: L10n.tr("布林带（BOLL 20 / 2）"),
            subtitle: L10n.tr("用统计学通道衡量金价波动宽窄与短期偏离程度"),
            keywords: ["BOLL", "Bollinger", "UP", "MID", "LOW", L10n.tr("布林带"), L10n.tr("上轨"), L10n.tr("下轨"), L10n.tr("波动率")],
            whatTitle: L10n.tr("什么是布林带（BOLL）？"),
            whatItIs: L10n.tr("布林带由三条线组成：中轨（MID）是 20 日均线，上轨（UP）和下轨（LOW）分别是中轨加减 2 倍「近 20 日滚动标准差」。因为标准差每天都按最近 20 天的波动重新计算而非固定值，所以三条线并不平行，而是随涨跌剧烈程度自动收窄或撑宽。"),
            exampleTitle: L10n.tr("举个直观例子"),
            exampleBadge: "UP / MID / LOW",
            defaultExample: L10n.tr("举例（同样中轨在 700 元/克）：\n• 横盘收口：近 20 天只在 699–701 元小幅波动，标准差仅约 1 元 → 上下轨为 702 / 698 元（通道仅宽 4 元）；\n• 急涨开口：随后急涨到 750 元，近 20 天跨度拉大，标准差飙升到 15 元 → 上下轨撑开到中轨 ±30 元（通道骤宽至 60 元）。"),
            pointsTitle: L10n.tr("三条轨怎么看？"),
            points: [
                GoldKnowledgePoint(id: "mid", accent: .tertiary, title: L10n.tr("中轨（MID）：趋势分界线"), detail: L10n.tr("价格持续运行在中轨与上轨之间，通常属于偏强格局；跌破中轨则代表短期动能转弱。")),
                GoldKnowledgePoint(id: "edge", accent: .secondary, title: L10n.tr("触碰上轨 ≠ 马上回调"), detail: L10n.tr("强趋势行情中，金价可能连续数日紧贴上轨推进；布林带更适合衡量偏离与波动变化，而非机械反向操作。")),
            ],
            bandsTitle: nil,
            bandsIntro: nil,
            bands: []
        )
    }

    private static var techMACDArticle: GoldKnowledgeArticle {
        GoldKnowledgeArticle(
            id: ArticleID.techMACD,
            category: .technical,
            systemImage: "chart.bar.xaxis",
            title: L10n.tr("平滑异同均线（MACD）"),
            subtitle: L10n.tr("通过快慢线与红绿柱长短，观察上涨或下跌动能是在加速还是衰减"),
            keywords: ["MACD", "DIF", "DEA", L10n.tr("平滑异同均线"), L10n.tr("红柱"), L10n.tr("绿柱"), L10n.tr("背离"), L10n.tr("动能")],
            whatTitle: L10n.tr("什么是 MACD？"),
            whatItIs: L10n.tr("MACD 通过比较 12 日与 26 日指数均线的差值（DIF 快线）及其 9 日平滑线（DEA 慢线），并用柱状图直观显示两者距离，用来衡量趋势的加速度。"),
            exampleTitle: L10n.tr("举个形象例子"),
            exampleBadge: "DIF / DEA / MACD",
            defaultExample: L10n.tr("举例（好比开车上坡）：\n• 加速阶段：金价从 680 涨到 710 元，快慢线拉开、红柱从 +2 放大到 +6，说明正在深踩油门加速；\n• 动能减弱：若金价继续冲到 725 元新高，但红柱反而缩回 +2，就像松了油门，提示上涨动能正在减弱。"),
            pointsTitle: L10n.tr("图里的元素代表什么？"),
            points: [
                GoldKnowledgePoint(id: "zero", accent: .gold, title: L10n.tr("零轴上方 vs 零轴下方"), detail: L10n.tr("DIF 与 DEA 运行在零轴上方代表中期趋势偏强；位于零轴下方代表中期仍偏弱势整理。")),
                GoldKnowledgePoint(id: "hist", accent: .up, title: L10n.tr("红柱放大 / 绿柱缩短"), detail: L10n.tr("红柱代表快线在慢线上方（多头动能占优），绿柱代表快线在慢线下方（空头动能占优）。")),
            ],
            bandsTitle: nil,
            bandsIntro: nil,
            bands: []
        )
    }

    private static var techRSIArticle: GoldKnowledgeArticle {
        GoldKnowledgeArticle(
            id: ArticleID.techRSI,
            category: .technical,
            systemImage: "speedometer",
            title: L10n.tr("相对强弱指标（RSI 14）"),
            subtitle: L10n.tr("0 到 100 的短期冷热温度计，衡量近 14 天涨跌力度对比"),
            keywords: ["RSI", "RSI14", L10n.tr("相对强弱"), L10n.tr("超买"), L10n.tr("超卖"), L10n.tr("过热")],
            whatTitle: L10n.tr("什么是 RSI？"),
            whatItIs: L10n.tr("RSI14 统计过去 14 个交易日里「累计涨幅」占「总波动幅度」的比例，把短期涨跌力度归一化到 0–100 之间，方便横向对比历史冷热状态。"),
            exampleTitle: L10n.tr("举个例子"),
            exampleBadge: "0 – 100",
            defaultExample: L10n.tr("举例：\n• 短期急涨：近 14 天累计涨 32 元、仅回调跌 8 元 → 涨幅占比 32 ÷ (32 + 8) = 80%（RSI ≈ 80），说明短期拉升很急；\n• 多空均衡：若累计涨跌各 15 元 → RSI 在 50 附近，表示多空力量大致均衡。"),
            pointsTitle: nil,
            points: [],
            bandsTitle: L10n.tr("常见区间怎么看？"),
            bandsIntro: L10n.tr("注意：在单边大牛市中 RSI 可能在 70 以上高位停留多日，需结合趋势综合观察："),
            bands: [
                GoldKnowledgeBand(id: "overbought", range: "≥ 70", title: L10n.tr("短期偏热（超买区）"), note: L10n.tr("近两周涨势集中，短期追涨波动与回撤风险加大。"), tone: .hot),
                GoldKnowledgeBand(id: "neutral", range: "30–70", title: L10n.tr("常规波动区"), note: L10n.tr("50 上方偏强、50 下方偏弱，整体处于常态节奏。"), tone: .neutral),
                GoldKnowledgeBand(id: "oversold", range: "≤ 30", title: L10n.tr("短期偏冷（超卖区）"), note: L10n.tr("连续回调幅度较大，情绪偏悲观，常见阶段性反弹修复。"), tone: .cool),
            ]
        )
    }

    private static var techKDJArticle: GoldKnowledgeArticle {
        GoldKnowledgeArticle(
            id: ArticleID.techKDJ,
            category: .technical,
            systemImage: "bolt.horizontal.circle",
            title: L10n.tr("随机指标（KDJ 9 / 3 / 3）"),
            subtitle: L10n.tr("捕捉短期价格处于近 9 日高低区间什么位置的灵敏摆动指标"),
            keywords: ["KDJ", "K", "D", "J", L10n.tr("随机指标"), L10n.tr("钝化"), L10n.tr("超买"), L10n.tr("超卖")],
            whatTitle: L10n.tr("什么是 KDJ？"),
            whatItIs: L10n.tr("KDJ 衡量最新收盘价在最近 9 个交易日「最高价—最低价」区间里的相对位置。K 线快、D 线慢、J 线最灵敏（甚至可超过 100 或低于 0）。"),
            exampleTitle: L10n.tr("举个例子"),
            exampleBadge: "K / D / J",
            defaultExample: L10n.tr("举例：若近 9 天金价在 680–700 元波动，今天收在 699 元，KDJ 会立刻飙到 85 以上，比均线和 MACD 更快反映短线偏热。"),
            pointsTitle: L10n.tr("使用时的关键提醒"),
            points: [
                GoldKnowledgePoint(id: "fast", accent: .tertiary, title: L10n.tr("震荡市灵敏，单边市易「钝化」"), detail: L10n.tr("箱体震荡行情中 80/20 区间参考度较高；但遇到单边暴涨暴跌时，KDJ 会在高位或低位反复粘合失效。")),
            ],
            bandsTitle: L10n.tr("常见区间参考"),
            bandsIntro: nil,
            bands: [
                GoldKnowledgeBand(id: "high", range: "≥ 80", title: L10n.tr("短线高位区"), note: L10n.tr("收盘价贴近近期区间顶部，短线情绪偏亢奋。"), tone: .warm),
                GoldKnowledgeBand(id: "mid", range: "20–80", title: L10n.tr("中间摆动区"), note: L10n.tr("短线多空博弈相对正常，无明显极端偏离。"), tone: .neutral),
                GoldKnowledgeBand(id: "low", range: "≤ 20", title: L10n.tr("短线低位区"), note: L10n.tr("收盘价贴近近期区间底部，短线情绪偏谨慎。"), tone: .cool),
            ]
        )
    }

    /// 「箱体震荡与单边趋势」：band id 与后端 `regime.state` 取值一致，供 `currentBandID` 高亮当前形态。
    static var marketRegimeArticle: GoldKnowledgeArticle {
        GoldKnowledgeArticle(
            id: ArticleID.marketRegime,
            category: .technical,
            systemImage: "arrow.left.and.right.square",
            title: L10n.tr("如何判断箱体震荡与单边趋势？"),
            subtitle: L10n.tr("用 ADX 趋势强度与 20 日效率比，看清 KDJ / RSI 此刻的参考度"),
            keywords: ["ADX", "DMI", "+DI", "-DI", "Efficiency Ratio", "ER", "Range", "Trend", "Breakout", L10n.tr("箱体"), L10n.tr("箱体震荡"), L10n.tr("单边"), L10n.tr("趋势"), L10n.tr("效率比"), L10n.tr("突破"), L10n.tr("钝化")],
            whatTitle: L10n.tr("什么是箱体震荡与单边趋势？"),
            whatItIs: L10n.tr("记金用两把尺子衡量最近 20 个交易日的走势：\n① ADX 14：衡量趋势强度（0–100，只看强弱不分方向，+DI 与 −DI 谁在上方代表哪一方占优）；\n② 20 日效率比：首尾净涨跌 ÷ 每日涨跌幅绝对值之和，越接近 0 说明来回折返，越接近 1 说明一路单向。\n两者都偏低且未破箱时识别为箱体震荡，并用这 20 日的最高价与最低价画出箱体上下沿。"),
            exampleTitle: L10n.tr("带入金价对比一下"),
            exampleBadge: "ADX 14 + ER 20",
            defaultExample: L10n.tr("举例：\n• A 段（箱体震荡）：20 天金价在 685–708 元来回晃动，累计波动 90 元、首尾净差仅 12 元 → 效率比 ≈ 13%、ADX 16，KDJ/RSI 高低位参考度较高；\n• B 段（单边偏强）：20 天金价从 680 元一路涨到 740 元，累计波动 92 元、净涨 60 元 → 效率比 ≈ 65%、ADX 32，KDJ 容易在 80 上方高位钝化。"),
            pointsTitle: L10n.tr("三条判断规则"),
            points: [
                GoldKnowledgePoint(id: "adx", accent: .gold, title: L10n.tr("ADX 14：趋势有多强"), detail: L10n.tr("ADX 低于 20 通常代表多空拉锯、方向不明；达到 25 以上代表单方向推进明显。方向由 +DI 与 −DI 的相对高低判断。")),
                GoldKnowledgePoint(id: "er", accent: .secondary, title: L10n.tr("20 日效率比：走得直不直"), detail: L10n.tr("净位移 ÷ 总路程。同样累计波动 90 元，若首尾只差 12 元，说明大部分波动都在原地折返，是典型的箱体特征。")),
                GoldKnowledgePoint(id: "breakout", accent: .up, title: L10n.tr("破箱即失效"), detail: L10n.tr("最新收盘有效突破前 19 日的最高价或跌破最低价时，原箱体判断立即失效，形态转入方向过渡或单边，KDJ/RSI 的高低位读数参考度随之下降。")),
            ],
            bandsTitle: L10n.tr("四种走势形态"),
            bandsIntro: L10n.tr("左侧数字为 ADX 14 读数。形态由已收盘日线计算，只描述过去 20 个交易日的走势特征，不代表未来方向："),
            bands: [
                GoldKnowledgeBand(id: "ranging", range: "< 20", title: L10n.tr("箱体震荡"), note: L10n.tr("ADX 低于 20 且效率比低于 30%，价格在上下沿之间来回折返，KDJ/RSI 的超买超卖读数参考度较高。"), tone: .neutral),
                GoldKnowledgeBand(id: "transition", range: "20–25", title: L10n.tr("方向过渡"), note: L10n.tr("介于震荡与单边之间，或最新收盘刚突破原箱体，KDJ/RSI 读数需谨慎参考。"), tone: .warm),
                GoldKnowledgeBand(id: "trending_up", range: "≥ 25 ↑", title: L10n.tr("单边偏强"), note: L10n.tr("ADX 达到 25（或 ADX ≥ 20 且效率比 ≥ 45%）且 +DI 占优，价格单向抬升，KDJ/RSI 容易在高位钝化。"), tone: .hot),
                GoldKnowledgeBand(id: "trending_down", range: "≥ 25 ↓", title: L10n.tr("单边偏弱"), note: L10n.tr("ADX 达到 25（或 ADX ≥ 20 且效率比 ≥ 45%）且 −DI 占优，价格单向走低，KDJ/RSI 容易在低位钝化。"), tone: .cool),
            ]
        )
    }

    private static var realYield10YArticle: GoldKnowledgeArticle {
        GoldKnowledgeArticle(
            id: ArticleID.realYield10Y,
            category: .macro,
            systemImage: "percent",
            title: L10n.tr("10Y 实际利率与黄金的关系"),
            subtitle: L10n.tr("为什么宏观分析总盯住「美债实际利率」？本质是持有黄金的机会成本"),
            keywords: ["DFII10", "TIPS", "10Y", "Real Yield", L10n.tr("实际利率"), L10n.tr("名义利率"), L10n.tr("通胀预期"), L10n.tr("美债"), L10n.tr("机会成本")],
            whatTitle: L10n.tr("什么是 10 年期美债实际利率？"),
            whatItIs: L10n.tr("10Y 实际利率（美国 10 年期通胀保值国债 TIPS 收益率）等于「名义国债利率 − 市场隐含通胀预期」，代表扣除通胀后、几乎无违约风险的真实年化回报。"),
            exampleTitle: L10n.tr("用存钱思维举个例子"),
            exampleBadge: L10n.tr("名义 − 通胀 = 实际"),
            defaultExample: L10n.tr("举例：若 10Y 名义美债利率 4.2%、通胀预期 2.4%，实际利率就是 +1.8%——把钱买美债跑赢通胀还能净赚 1.8%，而黄金本身不付利息；一旦实际利率降到 0% 甚至负值，持有黄金的机会成本消失，吸引力往往大幅提升。"),
            pointsTitle: L10n.tr("两条曲线怎么对照看？"),
            points: [
                GoldKnowledgePoint(id: "real", accent: .gold, title: L10n.tr("10Y 实际利率（核心驱动）"), detail: L10n.tr("与黄金整体呈负相关：实际利率下行通常构成黄金顺风，上行则构成逆风压力。")),
                GoldKnowledgePoint(id: "nominal", accent: .secondary, title: L10n.tr("10Y 名义利率与盈亏平衡通胀"), detail: L10n.tr("名义利率与实际利率之间的差值就是市场预期通胀；当通胀预期抬升快于名义利率时，实际利率回落，利好黄金。")),
            ],
            bandsTitle: nil,
            bandsIntro: nil,
            bands: []
        )
    }

    private static var usDebtFiscalArticle: GoldKnowledgeArticle {
        GoldKnowledgeArticle(
            id: ArticleID.usDebtFiscal,
            category: .macro,
            systemImage: "building.columns",
            title: L10n.tr("美国国债规模与财政压力"),
            subtitle: L10n.tr("为什么美债越滚越大、利息占比越高，黄金的长期信用价值反而越受关注？"),
            keywords: ["US Debt", "Fiscal", "GDP", "GFDEBTN", L10n.tr("美债"), L10n.tr("债务"), L10n.tr("赤字"), L10n.tr("付息比"), L10n.tr("财政")],
            whatTitle: L10n.tr("为什么买黄金要看美国财政？"),
            whatItIs: L10n.tr("全球黄金以美元定价，美元信用背后是美国政府的财政偿付能力。当美国联邦债务/GDP 居高不下、每年利息支出吃掉越来越大比例的税收时，市场会对法币长期购买力产生担忧。"),
            exampleTitle: L10n.tr("用家庭账本举个例子"),
            exampleBadge: L10n.tr("债务 / 收入 / 利息"),
            defaultExample: L10n.tr("举例：好比一个家庭年收入 100 万，但欠债 120 万且每年光还利息就要花掉 18 万——为了避免违约，只能靠借新还旧或温和通胀稀释债务，而黄金作为无法被凭空增发的实物资产，就成了长期对冲工具。"),
            pointsTitle: L10n.tr("核心关注的两个指标"),
            points: [
                GoldKnowledgePoint(id: "debt", accent: .tertiary, title: L10n.tr("联邦债务 / GDP"), detail: L10n.tr("衡量债务存量相对经济总产出的体量，高于 100% 后长期去杠杆难度显著上升。")),
                GoldKnowledgePoint(id: "interest", accent: .up, title: L10n.tr("利息支出 / 财政收入（付息比）"), detail: L10n.tr("高利率环境下发新债成本飙升，付息比走高会挤压政府财政空间，制约高利率持续时间。")),
            ],
            bandsTitle: nil,
            bandsIntro: nil,
            bands: []
        )
    }

    private static var goldTemperatureArticle: GoldKnowledgeArticle {
        GoldKnowledgeArticle(
            id: ArticleID.goldTemperature,
            category: .macro,
            systemImage: "thermometer.sun.fill",
            title: L10n.tr("黄金温度计与长期宏观五支柱"),
            subtitle: L10n.tr("把「短期冷热节奏」和「长期结构支撑」拆开看，避免追涨杀跌"),
            keywords: ["Temperature", "Regime", "CB", "COFER", L10n.tr("温度计"), L10n.tr("五支柱"), L10n.tr("央行购金"), L10n.tr("顺风"), L10n.tr("长期宏观")],
            whatTitle: L10n.tr("为什么要分短期温度和长期宏观？"),
            whatItIs: L10n.tr("黄金经常出现「长期大趋势向好，但短期涨太快需要回调」的错位。把两者拆开，能避免因短期过热而否定长期逻辑，也避免因长期看好而在短期极度拥挤时盲目追高。"),
            exampleTitle: L10n.tr("用天气和季节举个例子"),
            exampleBadge: L10n.tr("短期天气 vs 长期季节"),
            defaultExample: L10n.tr("举例：长期宏观像「季节」（比如夏天整体偏暖），短期温度计像「今天中午是否暴晒」——哪怕处在黄金长期顺风周期里，短期温度冲到 85° 过热区，也常需要防一次骤雨式回调。"),
            pointsTitle: L10n.tr("两套仪表盘各自看什么？"),
            points: [
                GoldKnowledgePoint(id: "short", accent: .up, title: L10n.tr("短期五维温度（0°–100°）"), detail: L10n.tr("综合均线偏离与 RSI、CFTC 拥挤度、上海金溢价、ETF 资金流与波动率，衡量未来数周到数月的情绪冷热。")),
                GoldKnowledgePoint(id: "long", accent: .gold, title: L10n.tr("长期宏观正交五支柱"), detail: L10n.tr("由债务/GDP、财政负担、全球央行净购金、美元外储占比与 10Y 实际利率均值构成，追踪数年的底层结构风向。")),
            ],
            bandsTitle: nil,
            bandsIntro: nil,
            bands: []
        )
    }

    private static var trueBreakevenArticle: GoldKnowledgeArticle {
        GoldKnowledgeArticle(
            id: ArticleID.trueBreakeven,
            category: .holdings,
            systemImage: "banknote",
            title: L10n.tr("为什么金价涨了却还没回本？"),
            subtitle: L10n.tr("搞懂工费、回收折价、克减与「真实保本金价」的计算逻辑"),
            keywords: ["Breakeven", "Fee", L10n.tr("保本价"), L10n.tr("工费"), L10n.tr("回收"), L10n.tr("折价"), L10n.tr("克减"), L10n.tr("纯度"), L10n.tr("盈亏")],
            whatTitle: L10n.tr("为什么不能只拿买入单价和今日金价相减？"),
            whatItIs: L10n.tr("实物黄金从买进到变现，中间存在两层真实摩擦成本：买入时的工费/杂费，以及卖出回收时的纯度折算、克减（如每克减 10 元）或回收折价率。"),
            exampleTitle: L10n.tr("算一笔真实账单"),
            exampleBadge: L10n.tr("真实回收保本价"),
            defaultExample: L10n.tr("举例：你以 680 元/克买了 10 克金饰，另付工费 300 元（总成本 7,100 元，折合 710 元/克）；将来回收每克还要克减 10 元，那么大盘金价必须涨到 720 元/克以上，你变现到手才真正回本。"),
            pointsTitle: L10n.tr("记金里帮你拆解的两项成本"),
            points: [
                GoldKnowledgePoint(id: "buy", accent: .gold, title: L10n.tr("买入综合成本"), detail: L10n.tr("包含裸金价、按克或按件工费及其他杂费，真实反映你掏出口袋的总钱数。")),
                GoldKnowledgePoint(id: "sell", accent: .down, title: L10n.tr("回收折损与真实保本价"), detail: L10n.tr("结合纯度、每克克减、折价比例与固定手续费，反推出大盘必须涨到多少元/克才能不亏本。")),
            ],
            bandsTitle: nil,
            bandsIntro: nil,
            bands: []
        )
    }
}
