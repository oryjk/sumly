import Foundation
import Testing
@testable import Sumly

@Test func technicalSelectionKeepsOneOverlayAndTwoPanels() throws {
    var choice = TechnicalSelection()
    for item in [TechnicalKind.ma, .boll, .rsi, .macd, .kdj] { choice.toggle(item) }
    #expect(choice.main == .boll)
    #expect(choice.panels == [.rsi, .macd])
    choice.toggle(.macd)
    choice.toggle(.kdj)
    choice.toggle(.boll)
    #expect(choice.main == nil)
    #expect(choice.panels == [.rsi, .kdj])
    let data = try JSONEncoder().encode(choice)
    #expect(try JSONDecoder().decode(TechnicalSelection.self, from: data) == choice)
}

@Test func technicalSeriesPreservesMissingValuesAndUnits() throws {
    let json = #"{"instrument":"xauusd","points":[{"date":"2026-11-19","ma5":5,"macd":[1,2,-2],"kdj":[45,49,37],"boll":[1]}]}"#
    let item = try JSONDecoder().decode(TechnicalSeries.self, from: Data(json.utf8)).points[0]
    #expect(item.values(.ma, factor: 2) == [10, nil, nil])
    #expect(item.values(.macd, factor: 2) == [2,4,-4])
    #expect(item.values(.kdj, factor: 2) == [45,49,37])
    #expect(item.values(.boll, factor: 2) == [nil,nil,nil])
}

@MainActor @Test func chartDrawingsFollowPriceAndDate() throws {
    let suite = UUID().uuidString
    let defaults = try #require(UserDefaults(suiteName: suite))
    defer { defaults.removePersistentDomain(forName: suite) }
    let editor = DrawingEditor(defaults: defaults)
    editor.activate(.domestic)
    let start = Date(timeIntervalSince1970: 0)
    let plot = DrawingProjection(dates: start...start.addingTimeInterval(300), prices: 1...3,
                                 scale: .logarithmic, size: CGSize(width: 300, height: 200))
    let a = CGPoint(x: 50, y: 100), b = CGPoint(x: 250, y: 60)
    editor.choose(.trend)
    editor.update(start: a, current: a, in: plot, finished: true)
    #expect(editor.lines.isEmpty)
    editor.update(start: b, current: b, in: plot, finished: true)
    let line = try #require(editor.lines.first)
    #expect(line.start.price == 100)
    let zoom = DrawingProjection(dates: start...start.addingTimeInterval(150), prices: 50...150,
                                 scale: .linear, size: plot.size)
    #expect(zoom.point(line.start) == CGPoint(x: 100, y: 100))
    editor.update(start: a, current: CGPoint(x: 55, y: 80), in: plot, finished: true)
    #expect(editor.lines.first?.start != line.start)
    editor.undo()
    let mid = CGPoint(x: 150, y: 80)
    editor.update(start: mid, current: CGPoint(x: 160, y: 80), in: plot, finished: true)
    #expect(editor.lines.first?.start.date == start.addingTimeInterval(60))
    editor.deleteSelected()
    #expect(editor.lines.isEmpty)
    editor.undo()
    editor.choose(.horizontal)
    editor.update(start: b, current: b, in: plot, finished: true)
    #expect(editor.lines.count == 2)
    editor.activate(.international)
    #expect(editor.lines.isEmpty && !editor.canUndo)
    editor.activate(.domestic)
    #expect(editor.lines.count == 2 && editor.lines.last?.end == nil)
}

// MARK: - 走势形态（箱体震荡 / 单边 / 过渡）

private func regimeJSON(
    state: String = "ranging",
    suitability: String = "high",
    breakout: String = "none",
    start: String = "2026-11-21",
    end: String = "2026-12-18",
    low: Double = 685.2,
    high: Double = 708.5
) -> String {
    """
    {"state":"\(state)","window_days":20,"as_of_date":"2026-12-18","adx14":16.42,"plus_di14":19.1,"minus_di14":18.3,\
    "efficiency_ratio":0.18,"box_start_date":"\(start)","box_end_date":"\(end)","box_low":\(low),"box_high":\(high),\
    "box_width_pct":3.4,"breakout_direction":"\(breakout)","oscillator_suitability":"\(suitability)"}
    """
}

private func makeRegime(
    state: String = "ranging",
    suitability: String = "high",
    breakout: String = "none",
    start: String = "2026-11-21",
    end: String = "2026-12-18",
    low: Double = 685.2,
    high: Double = 708.5
) throws -> MarketRegime {
    let json = regimeJSON(state: state, suitability: suitability, breakout: breakout, start: start, end: end, low: low, high: high)
    return try JSONDecoder().decode(MarketRegime.self, from: Data(json.utf8))
}

private func day(_ raw: String) throws -> Date {
    try #require(GoldDailyPrice.parseDay(raw).map { ChartViewport.noon($0) })
}

@Test func technicalSeriesDecodesRegimeAndStaysBackwardCompatible() throws {
    let full = #"{"instrument":"au9999","points":[],"regime":"# + regimeJSON() + "}"
    let series = try JSONDecoder().decode(TechnicalSeries.self, from: Data(full.utf8))
    let regime = try #require(series.regime)
    #expect(regime.state == .ranging)
    #expect(regime.windowDays == 20)
    #expect(regime.asOfDate == "2026-12-18")
    #expect(regime.adx14 == 16.42)
    #expect(regime.plusDI14 == 19.1)
    #expect(regime.minusDI14 == 18.3)
    #expect(regime.efficiencyRatio == 0.18)
    #expect(regime.boxStartDate == "2026-11-21")
    #expect(regime.boxEndDate == "2026-12-18")
    #expect(regime.boxLow == 685.2)
    #expect(regime.boxHigh == 708.5)
    #expect(regime.boxWidthPct == 3.4)
    #expect(regime.breakoutDirection == .contained)
    #expect(regime.oscillatorSuitability == .high)

    let legacy = #"{"instrument":"au9999","points":[{"date":"2026-11-19","rsi":55}]}"#
    let old = try JSONDecoder().decode(TechnicalSeries.self, from: Data(legacy.utf8))
    #expect(old.regime == nil)
    #expect(old.points.first?.values(.rsi, factor: 1) == [55])

    let null = #"{"instrument":"au9999","points":[],"regime":null}"#
    #expect(try JSONDecoder().decode(TechnicalSeries.self, from: Data(null.utf8)).regime == nil)

    // 形态载荷异常时只丢弃 regime，不影响指标点解码。
    let broken = #"{"instrument":"au9999","points":[{"date":"2026-11-19","ma5":5}],"regime":"oops"}"#
    let tolerant = try JSONDecoder().decode(TechnicalSeries.self, from: Data(broken.utf8))
    #expect(tolerant.regime == nil)
    #expect(tolerant.points.count == 1)
}

@Test func marketRegimeFallsBackForUnknownEnumsAndMissingFields() throws {
    let future = try makeRegime(state: "squeeze", suitability: "extreme", breakout: "sideways")
    #expect(future.state == .unknown)
    #expect(future.oscillatorSuitability == .unknown)
    #expect(future.breakoutDirection == .unknown)
    #expect(MarketRegimePresentation(regime: future) == nil)

    let sparse = try JSONDecoder().decode(MarketRegime.self, from: Data(#"{"state":"trending_up"}"#.utf8))
    #expect(sparse.state == .trendingUp)
    #expect(sparse.windowDays == 20)
    #expect(sparse.boxLow == nil && sparse.adx14 == nil)
    let presentation = try #require(MarketRegimePresentation(regime: sparse))
    #expect(presentation.boxPrices(factor: 1)?.low == nil)
    #expect(presentation.bannerDetail(factor: 1) == "ADX —")
}

@Test func technicalDisplayUnitConvertsInternationalPricesWithoutGuessing() {
    #expect(TechnicalDisplayUnit.factor(basis: .domestic, usdCNY: nil) == 1)
    #expect(TechnicalDisplayUnit.factor(basis: .international, usdCNY: 7.2) == 7.2 / 31.1034768)
    #expect(TechnicalDisplayUnit.factor(basis: .international, usdCNY: nil) == 0)
    #expect(TechnicalDisplayUnit.factor(basis: .international, usdCNY: Double.nan) == 0)
    #expect(TechnicalDisplayUnit.factor(basis: .international, usdCNY: -1) == 0)
}

@Test func marketRegimePresentationTitlesHintsAndBands() throws {
    let cases: [(String, String, String, String?)] = [
        ("ranging", "high", "箱体震荡", "箱体震荡 · 参考度高"),
        ("transition", "medium", "方向过渡", "方向过渡 · 谨慎参考"),
        ("trending_up", "low", "单边偏强", "单边易钝化"),
        ("trending_down", "low", "单边偏弱", "单边易钝化"),
    ]
    for (state, suitability, title, hint) in cases {
        let presentation = try #require(MarketRegimePresentation(regime: makeRegime(state: state, suitability: suitability)))
        #expect(presentation.stateTitle == L10n.tr(title))
        #expect(presentation.currentBandID == state)
        #expect(presentation.oscillatorHint(for: .kdj) == hint.map { L10n.tr($0) })
        #expect(presentation.oscillatorHint(for: .rsi) == hint.map { L10n.tr($0) })
        #expect(presentation.oscillatorHint(for: .macd) == nil)
        #expect(presentation.oscillatorHint(for: .ma) == nil)
        #expect(presentation.oscillatorHint(for: .boll) == nil)
        #expect(presentation.windowTitle == L10n.fmt("近 %lld 日", Int64(20)))
    }
    let unknownSuitability = try #require(MarketRegimePresentation(regime: makeRegime(suitability: "extreme")))
    #expect(unknownSuitability.oscillatorBadge(for: .kdj) == nil)
    #expect(try MarketRegimePresentation(regime: makeRegime(suitability: "high"))?.oscillatorBadge(for: .kdj)?.tone == .favorable)
}

@Test func marketRegimeLiveExamplesUseRealNumbersAndDisplayUnits() throws {
    let presentation = try #require(MarketRegimePresentation(regime: makeRegime()))
    let domestic = presentation.liveExample(factor: 1)
    #expect(domestic.contains("16.4"))
    #expect(domestic.contains("18"))
    #expect(domestic.contains(685.2.moneyText) && domestic.contains(708.5.moneyText))
    #expect(presentation.bannerDetail(factor: 1) == "¥" + 685.2.moneyText + "–" + 708.5.moneyText)

    let factor = 7.2 / 31.1034768
    let international = presentation.liveExample(factor: factor)
    #expect(international.contains((685.2 * factor).moneyText))
    #expect(international.contains((708.5 * factor).moneyText))
    let box = try #require(presentation.boxPrices(factor: factor))
    #expect(abs(box.low - 685.2 * factor) < 1e-9 && abs(box.high - 708.5 * factor) < 1e-9)

    // 国际汇率不可用时不渲染价格、不补算。
    #expect(presentation.boxPrices(factor: 0)?.low == nil)
    let noFX = presentation.liveExample(factor: 0)
    #expect(!noFX.contains("¥"))
    #expect(noFX.contains("16.4"))
    #expect(presentation.bannerDetail(factor: 0) == "ADX 16.4")

    let kdj = presentation.kdjLiveExample(factor: 1)
    #expect(kdj.contains("KDJ") && kdj.contains("80") && kdj.contains(708.5.moneyText))
    let rsi = try #require(presentation.oscillatorLiveExample(for: .rsi, factor: 1))
    #expect(rsi.contains("RSI") && rsi.contains("70"))
    #expect(presentation.oscillatorLiveExample(for: .macd, factor: 1) == nil)
    let combined = try #require(presentation.oscillatorDynamicExample(for: .kdj, factor: 1, baseExample: "BASE"))
    #expect(combined.hasPrefix("BASE\n\n") && combined.hasSuffix(kdj))

    let breakout = try #require(MarketRegimePresentation(regime: makeRegime(state: "transition", suitability: "medium", breakout: "up")))
    #expect(breakout.liveExample(factor: 1).contains(L10n.tr("最新收盘已向上突破原箱体上沿，原箱体判断失效。")))
    #expect(breakout.bannerDetail(factor: 1) == L10n.tr("已向上突破箱体"))

    let forbidden = ["建议买入", "建议卖出", "立即抄底", "赶紧逃顶", "稳赚", "必涨", "必跌"]
    for state in ["ranging", "transition", "trending_up", "trending_down"] {
        for breakoutValue in ["none", "up", "down"] {
            let item = try #require(MarketRegimePresentation(regime: makeRegime(state: state, breakout: breakoutValue)))
            let texts = [item.liveExample(factor: 1), item.liveExample(factor: 0), item.kdjLiveExample(factor: 1),
                         item.oscillatorLiveExample(for: .rsi, factor: 0) ?? "", item.bannerDetail(factor: 1)]
            for text in texts {
                #expect(!text.isEmpty)
                for word in forbidden { #expect(!text.contains(word)) }
            }
        }
    }
}

@Test func marketRegimeBoxGeometryClipsToViewportOnLinearScale() throws {
    let presentation = try #require(MarketRegimePresentation(regime: makeRegime()))
    // 视口 2026-12-08 ~ 2026-12-28：箱体 11-21 ~ 12-18 被裁到左缘。
    let x = try day("2026-12-08")...day("2026-12-28")
    let geometry = try #require(presentation.boxOverlayGeometry(xDomain: x, priceDomain: 680...720, scale: .linear, factor: 1))
    #expect(geometry.startFraction == 0)
    #expect(abs(geometry.endFraction - 0.5) < 1e-9)
    #expect(abs(geometry.topFraction - (720 - 708.5) / 40) < 1e-9)
    #expect(abs(geometry.bottomFraction - (720 - 685.2) / 40) < 1e-9)
    #expect(geometry.highVisible && geometry.lowVisible)
    let rect = geometry.rect(in: CGSize(width: 200, height: 100))
    #expect(abs(rect.minX) < 1e-9 && abs(rect.maxX - 100) < 1e-9)
    #expect(abs(rect.minY - 28.75) < 1e-9 && abs(rect.maxY - 87) < 1e-9)

    // 上沿超出价格轴：仍绘制可见部分，但不画上沿线。
    let clipped = try #require(presentation.boxOverlayGeometry(xDomain: x, priceDomain: 680...700, scale: .linear, factor: 1))
    #expect(clipped.topFraction == 0 && !clipped.highVisible && clipped.lowVisible)

    // 时间无交集 / 非箱体 / 汇率缺失 / 价格区间无效 / 价格轴完全不相交时都不绘制。
    let past = try day("2026-10-01")...day("2026-11-01")
    #expect(presentation.boxOverlayGeometry(xDomain: past, priceDomain: 680...720, scale: .linear, factor: 1) == nil)
    #expect(presentation.boxOverlayGeometry(xDomain: x, priceDomain: 680...720, scale: .linear, factor: 0) == nil)
    #expect(presentation.boxOverlayGeometry(xDomain: x, priceDomain: 750...800, scale: .linear, factor: 1) == nil)
    let trending = try #require(MarketRegimePresentation(regime: makeRegime(state: "trending_up", suitability: "low")))
    #expect(trending.boxOverlayGeometry(xDomain: x, priceDomain: 680...720, scale: .linear, factor: 1) == nil)
    let inverted = try #require(MarketRegimePresentation(regime: makeRegime(low: 708.5, high: 685.2)))
    #expect(inverted.boxOverlayGeometry(xDomain: x, priceDomain: 680...720, scale: .linear, factor: 1) == nil)
    let badDates = try #require(MarketRegimePresentation(regime: makeRegime(start: "2026-12-18", end: "2026-11-21")))
    #expect(badDates.boxOverlayGeometry(xDomain: x, priceDomain: 680...720, scale: .linear, factor: 1) == nil)
}

@Test func marketRegimeBoxGeometrySupportsLogScaleAndInternationalUnits() throws {
    let presentation = try #require(MarketRegimePresentation(regime: makeRegime()))
    let x = try day("2026-11-01")...day("2026-12-18")
    let factor = 7.2 / 31.1034768
    let low = 685.2 * factor, high = 708.5 * factor
    let domain = log10(low * 0.95)...log10(high * 1.05)
    let geometry = try #require(presentation.boxOverlayGeometry(xDomain: x, priceDomain: domain, scale: .logarithmic, factor: factor))
    let span = domain.upperBound - domain.lowerBound
    #expect(abs(geometry.topFraction - (domain.upperBound - log10(high)) / span) < 1e-9)
    #expect(abs(geometry.bottomFraction - (domain.upperBound - log10(low)) / span) < 1e-9)
    #expect(geometry.endFraction == 1)
    #expect(geometry.startFraction > 0 && geometry.startFraction < 1)
    #expect(abs(geometry.low - low) < 1e-9 && abs(geometry.high - high) < 1e-9)
}

@Test func marketRegimeExpandsPriceDomainOnlyWhenBoxIsVisible() throws {
    let presentation = try #require(MarketRegimePresentation(regime: makeRegime()))
    let x = try day("2026-12-01")...day("2026-12-18")
    let expanded = presentation.expandedPriceDomain(690...700, xDomain: x, scale: .linear, factor: 1)
    #expect(expanded.lowerBound < 685.2 && expanded.upperBound > 708.5)
    let wide = presentation.expandedPriceDomain(600...800, xDomain: x, scale: .linear, factor: 1)
    #expect(wide == 600...800)
    let past = try day("2026-10-01")...day("2026-11-01")
    #expect(presentation.expandedPriceDomain(690...700, xDomain: past, scale: .linear, factor: 1) == 690...700)
    #expect(presentation.expandedPriceDomain(690...700, xDomain: x, scale: .linear, factor: 0) == 690...700)
    let logDomain = presentation.expandedPriceDomain(log10(690)...log10(700), xDomain: x, scale: .logarithmic, factor: 1)
    #expect(logDomain.lowerBound < log10(685.2) && logDomain.upperBound > log10(708.5))
}
