import SwiftUI

enum TechnicalKind: String, Codable, CaseIterable, Identifiable {
    case ma = "MA", boll = "BOLL", macd = "MACD", rsi = "RSI", kdj = "KDJ"
    var id: String { rawValue }
    var overlay: Bool { self == .ma || self == .boll }
    var names: [String] {
        switch self {
        case .ma: ["MA5","MA10","MA20"]
        case .boll: ["UP","MID","LOW"]
        case .macd: ["DIF","DEA","MACD"]
        case .rsi: ["RSI14"]
        case .kdj: ["K","D","J"]
        }
    }
    var title: String {
        switch self {
        case .ma: L10n.tr("均线") + "  5 / 10 / 20"
        case .boll: L10n.tr("布林带") + "  20 / 2"
        case .macd: L10n.tr("平滑异同均线") + "  12 / 26 / 9"
        case .rsi: L10n.tr("相对强弱指标") + "  14"
        case .kdj: L10n.tr("随机指标") + "  9 / 3 / 3"
        }
    }
}

struct TechnicalSelection: Equatable, Codable {
    var main: TechnicalKind?
    var panels: [TechnicalKind] = []
    var count: Int { panels.count + (main == nil ? 0 : 1) }
    mutating func toggle(_ item: TechnicalKind) {
        if item.overlay { main = main == item ? nil : item }
        else if panels.contains(item) { panels.removeAll { $0 == item } }
        else if panels.count < 2 { panels.append(item) }
    }
}

struct TechnicalSeries: Decodable, Sendable {
    let instrument: String
    let points: [Point]
    /// 后端用全量已收盘日线计算的近 20 日走势形态；旧后端未返回或载荷异常时为 `nil`，不影响指标解码。
    let regime: MarketRegime?

    private enum CodingKeys: String, CodingKey { case instrument, points, regime }

    init(instrument: String, points: [Point], regime: MarketRegime? = nil) {
        self.instrument = instrument
        self.points = points
        self.regime = regime
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        instrument = try container.decode(String.self, forKey: .instrument)
        points = try container.decode([Point].self, forKey: .points)
        regime = try? container.decodeIfPresent(MarketRegime.self, forKey: .regime)
    }

    struct Point: Decodable, Sendable {
        let date: String
        let ma5, ma10, ma20, rsi: Double?
        let boll, macd, kdj: [Double]?
        func values(_ kind: TechnicalKind, factor: Double) -> [Double?] {
            switch kind {
            case .ma: return [ma5,ma10,ma20].map { $0.map { $0 * factor } }
            case .rsi: return [rsi]
            default:
                let triple = kind == .boll ? boll : (kind == .macd ? macd : kdj)
                guard let triple, triple.count == 3 else { return [nil,nil,nil] }
                // Use the same display unit conversion as the historical price curve.
                return triple.map { kind == .kdj ? $0 : $0 * factor }
            }
        }
    }
}

/// 指标与箱体价格的展示单位换算：国内为 1，国际按最新美元汇率折算成人民币/克；汇率不可用时返回 0，由调用方放弃渲染价格。
enum TechnicalDisplayUnit {
    static func factor(basis: GoldMarketBasis, usdCNY: Double?) -> Double {
        switch basis {
        case .domestic: return 1
        case .international:
            guard let usdCNY, usdCNY.isFinite, usdCNY > 0 else { return 0 }
            return usdCNY / 31.1034768
        }
    }
}

// MARK: - 走势形态（箱体震荡 / 单边 / 过渡）

/// `/technicals` 返回的近 N 日走势形态。所有枚举均对未知值安全回退为 `.unknown`，避免后端扩展枚举导致旧端解码失败。
struct MarketRegime: Decodable, Sendable, Equatable {
    enum StateKind: String, Sendable, Equatable {
        case ranging
        case trendingUp = "trending_up"
        case trendingDown = "trending_down"
        case transition
        case unknown
    }

    enum BreakoutDirection: String, Sendable, Equatable {
        /// 对应后端 `"none"`（避免与 `Optional.none` 混淆）。
        case contained = "none"
        case up
        case down
        case unknown
    }

    enum OscillatorSuitability: String, Sendable, Equatable {
        case high, medium, low, unknown
    }

    let state: StateKind
    let windowDays: Int
    let asOfDate: String?
    let adx14: Double?
    let plusDI14: Double?
    let minusDI14: Double?
    let efficiencyRatio: Double?
    let boxStartDate: String?
    let boxEndDate: String?
    let boxLow: Double?
    let boxHigh: Double?
    let boxWidthPct: Double?
    let breakoutDirection: BreakoutDirection
    let oscillatorSuitability: OscillatorSuitability
}

extension MarketRegime {
    private enum CodingKeys: String, CodingKey {
        case state
        case windowDays = "window_days"
        case asOfDate = "as_of_date"
        case adx14
        case plusDI14 = "plus_di14"
        case minusDI14 = "minus_di14"
        case efficiencyRatio = "efficiency_ratio"
        case boxStartDate = "box_start_date"
        case boxEndDate = "box_end_date"
        case boxLow = "box_low"
        case boxHigh = "box_high"
        case boxWidthPct = "box_width_pct"
        case breakoutDirection = "breakout_direction"
        case oscillatorSuitability = "oscillator_suitability"
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        func number(_ key: CodingKeys) -> Double? {
            guard let value = try? c.decodeIfPresent(Double.self, forKey: key), value.isFinite else { return nil }
            return value
        }
        func text(_ key: CodingKeys) -> String? {
            let raw: String? = try? c.decodeIfPresent(String.self, forKey: key)
            let value = raw?.trimmingCharacters(in: .whitespacesAndNewlines)
            return value?.isEmpty == false ? value : nil
        }
        state = text(.state).flatMap(StateKind.init(rawValue:)) ?? .unknown
        let days: Int? = try? c.decodeIfPresent(Int.self, forKey: .windowDays)
        windowDays = days.map { $0 > 0 ? $0 : 20 } ?? 20
        asOfDate = text(.asOfDate)
        adx14 = number(.adx14)
        plusDI14 = number(.plusDI14)
        minusDI14 = number(.minusDI14)
        efficiencyRatio = number(.efficiencyRatio)
        boxStartDate = text(.boxStartDate)
        boxEndDate = text(.boxEndDate)
        boxLow = number(.boxLow)
        boxHigh = number(.boxHigh)
        boxWidthPct = number(.boxWidthPct)
        breakoutDirection = text(.breakoutDirection).flatMap(BreakoutDirection.init(rawValue:)) ?? .unknown
        oscillatorSuitability = text(.oscillatorSuitability).flatMap(OscillatorSuitability.init(rawValue:)) ?? .unknown
    }
}

/// 副图图例最右侧的形态语境小标签。
struct MarketRegimeBadge: Sendable, Equatable {
    enum Tone: Sendable, Equatable { case favorable, caution, weak }
    let text: String
    let tone: Tone

    var color: Color {
        switch tone {
        case .favorable: GoldTheme.goldSoft
        case .caution: GoldTheme.tempWarm
        case .weak: GoldTheme.textSecondary
        }
    }
}

/// 箱体在当前可视窗口内的归一化几何（0...1，纵向 0 为顶部），与绘图尺寸无关，便于单测。
struct MarketRegimeBoxGeometry: Sendable, Equatable {
    /// 已乘展示单位的箱体下沿 / 上沿价格。
    let low: Double
    let high: Double
    let startFraction: Double
    let endFraction: Double
    let topFraction: Double
    let bottomFraction: Double
    let highVisible: Bool
    let lowVisible: Bool

    func rect(in size: CGSize) -> CGRect {
        let minX = size.width * startFraction
        let maxX = size.width * endFraction
        let minY = size.height * topFraction
        let maxY = size.height * bottomFraction
        return CGRect(x: minX, y: minY, width: max(0, maxX - minX), height: max(0, maxY - minY))
    }
}

/// 走势形态的纯展示逻辑（文案、语境提示、箱体投影），不依赖视图状态。
struct MarketRegimePresentation: Sendable, Equatable {
    let regime: MarketRegime

    /// 未知形态（后端新增枚举）不展示，避免误导。
    init?(regime: MarketRegime) {
        guard regime.state != .unknown else { return nil }
        self.regime = regime
    }

    var stateTitle: String {
        switch regime.state {
        case .ranging: L10n.tr("箱体震荡")
        case .trendingUp: L10n.tr("单边偏强")
        case .trendingDown: L10n.tr("单边偏弱")
        case .transition, .unknown: L10n.tr("方向过渡")
        }
    }

    var windowTitle: String { L10n.fmt("近 %lld 日", Int64(regime.windowDays)) }

    /// 与 `GoldKnowledgeCatalog` 中「箱体震荡与单边趋势」文章的 band id 一致。
    var currentBandID: String { regime.state.rawValue }

    var systemImage: String {
        switch regime.state {
        case .ranging: "arrow.left.and.right"
        case .trendingUp: "arrow.up.right"
        case .trendingDown: "arrow.down.right"
        case .transition, .unknown: "arrow.triangle.swap"
        }
    }

    var tint: Color {
        switch regime.state {
        case .ranging: GoldTheme.goldSoft
        case .trendingUp: GoldTheme.up
        case .trendingDown: GoldTheme.down
        case .transition, .unknown: GoldTheme.tempWarm
        }
    }

    var adxText: String { regime.adx14.map { String(format: "%.1f", $0) } ?? "—" }
    var efficiencyText: String { regime.efficiencyRatio.map { String(format: "%.0f", $0 * 100) } ?? "—" }

    /// 箱体上下沿的展示价格；汇率不可用（`factor <= 0`）或数据异常时返回 `nil`，不补算。
    func boxPrices(factor: Double) -> (low: Double, high: Double)? {
        guard factor.isFinite, factor > 0, let rawLow = regime.boxLow, let rawHigh = regime.boxHigh else { return nil }
        let low = rawLow * factor, high = rawHigh * factor
        guard low.isFinite, high.isFinite, low > 0, low < high else { return nil }
        return (low, high)
    }

    var boxDateInterval: ClosedRange<Date>? {
        guard let rawStart = regime.boxStartDate, let rawEnd = regime.boxEndDate,
              let start = GoldDailyPrice.parseDay(rawStart).map({ ChartViewport.noon($0) }),
              let end = GoldDailyPrice.parseDay(rawEnd).map({ ChartViewport.noon($0) }),
              start <= end else { return nil }
        return start...end
    }

    /// 胶囊栏右侧的简短数据：箱体区间 / 破箱 / ADX。
    func bannerDetail(factor: Double) -> String {
        switch regime.breakoutDirection {
        case .up: return L10n.tr("已向上突破箱体")
        case .down: return L10n.tr("已向下跌破箱体")
        case .contained, .unknown: break
        }
        if regime.state == .ranging, let box = boxPrices(factor: factor) {
            return "¥\(box.low.moneyText)–\(box.high.moneyText)"
        }
        return "ADX " + adxText
    }

    /// KDJ / RSI 副图的语境提示；其他指标或未知适用度返回 `nil`。
    func oscillatorHint(for kind: TechnicalKind) -> String? {
        oscillatorBadge(for: kind)?.text
    }

    func oscillatorBadge(for kind: TechnicalKind) -> MarketRegimeBadge? {
        guard kind == .kdj || kind == .rsi else { return nil }
        switch regime.oscillatorSuitability {
        case .high: return MarketRegimeBadge(text: L10n.tr("箱体震荡 · 参考度高"), tone: .favorable)
        case .medium: return MarketRegimeBadge(text: L10n.tr("方向过渡 · 谨慎参考"), tone: .caution)
        case .low: return MarketRegimeBadge(text: L10n.tr("单边易钝化"), tone: .weak)
        case .unknown: return nil
        }
    }

    private var breakoutSentence: String? {
        switch regime.breakoutDirection {
        case .up: L10n.tr("最新收盘已向上突破原箱体上沿，原箱体判断失效。")
        case .down: L10n.tr("最新收盘已向下跌破原箱体下沿，原箱体判断失效。")
        case .contained, .unknown: nil
        }
    }

    /// 「箱体震荡与单边趋势」科普弹窗的实时数字解读。
    func liveExample(factor: Double) -> String {
        let days = Int64(regime.windowDays)
        let adxText = Self.strong(self.adxText), efficiencyText = Self.strong(self.efficiencyText)
        let body: String
        switch regime.state {
        case .ranging:
            if let box = boxPrices(factor: factor) {
                body = L10n.fmt("当前：近 %lld 日 ADX 14 为 %@、效率比 %@%%，金价在 ¥%@–¥%@ 之间来回运行，处于箱体震荡，KDJ/RSI 的高低位读数参考度较高；若收盘有效突破上沿或跌破下沿，箱体判断即失效。",
                                days, adxText, efficiencyText, Self.strong(box.low.moneyText), Self.strong(box.high.moneyText))
            } else {
                body = L10n.fmt("当前：近 %lld 日 ADX 14 为 %@、效率比 %@%%，价格来回折返、净位移很小，处于箱体震荡，KDJ/RSI 的高低位读数参考度较高。",
                                days, adxText, efficiencyText)
            }
        case .trendingUp:
            body = L10n.fmt("当前：近 %lld 日 ADX 14 为 %@、效率比 %@%%，+DI 高于 −DI，走势单边偏强，KDJ/RSI 容易在高位钝化，超买读数的参考度下降。",
                            days, adxText, efficiencyText)
        case .trendingDown:
            body = L10n.fmt("当前：近 %lld 日 ADX 14 为 %@、效率比 %@%%，−DI 高于 +DI，走势单边偏弱，KDJ/RSI 容易在低位钝化，超卖读数的参考度下降。",
                            days, adxText, efficiencyText)
        case .transition, .unknown:
            body = L10n.fmt("当前：近 %lld 日 ADX 14 为 %@、效率比 %@%%，趋势强度与净位移介于震荡和单边之间，处于方向过渡，KDJ/RSI 需谨慎参考。",
                            days, adxText, efficiencyText)
        }
        return [body, breakoutSentence].compactMap { $0 }.joined(separator: "\n\n")
    }

    /// KDJ / RSI 科普弹窗结合当前形态的动态例子；其他指标返回 `nil`。
    func oscillatorLiveExample(for kind: TechnicalKind, factor: Double) -> String? {
        let labels: (name: String, upper: String, lower: String)
        switch kind {
        case .kdj: labels = ("KDJ", "80", "20")
        case .rsi: labels = ("RSI", "70", "30")
        default: return nil
        }
        let name = labels.name, upper = labels.upper, lower = labels.lower
        let days = Int64(regime.windowDays)
        let adxText = Self.strong(self.adxText), efficiencyText = Self.strong(self.efficiencyText)
        let body: String
        switch regime.state {
        case .ranging:
            if let box = boxPrices(factor: factor) {
                body = L10n.fmt("结合当前：近 %lld 日金价在 ¥%@–¥%@ 箱体内来回运行（ADX %@），%@ 升到 %@ 上方多对应接近箱体上沿、降到 %@ 下方多对应接近下沿，这类高低位读数的参考度较高。",
                                days, Self.strong(box.low.moneyText), Self.strong(box.high.moneyText), adxText, name, upper, lower)
            } else {
                body = L10n.fmt("结合当前：近 %lld 日处于箱体震荡（ADX %@、效率比 %@%%），%@ 在 %@ 上方或 %@ 下方的高低位读数参考度较高。",
                                days, adxText, efficiencyText, name, upper, lower)
            }
        case .trendingUp:
            body = L10n.fmt("结合当前：近 %lld 日走势单边偏强（ADX %@、效率比 %@%%），%@ 可能在 %@ 上方反复粘合钝化，高位读数不宜单独作为转向依据。",
                            days, adxText, efficiencyText, name, upper)
        case .trendingDown:
            body = L10n.fmt("结合当前：近 %lld 日走势单边偏弱（ADX %@、效率比 %@%%），%@ 可能在 %@ 下方反复粘合钝化，低位读数不宜单独作为转向依据。",
                            days, adxText, efficiencyText, name, lower)
        case .transition, .unknown:
            body = L10n.fmt("结合当前：近 %lld 日处于方向过渡（ADX %@、效率比 %@%%），%@ 的高低位读数需结合价格是否突破区间谨慎参考。",
                            days, adxText, efficiencyText, name)
        }
        return [body, breakoutSentence].compactMap { $0 }.joined(separator: "\n\n")
    }

    func kdjLiveExample(factor: Double) -> String {
        oscillatorLiveExample(for: .kdj, factor: factor) ?? ""
    }

    /// 指标科普弹窗的完整例子：保留原有教学例子，再以 Markdown 引用块追加当前真实形态解读。
    func oscillatorDynamicExample(for kind: TechnicalKind, factor: Double, baseExample: String) -> String? {
        guard let live = oscillatorLiveExample(for: kind, factor: factor) else { return nil }
        return baseExample + "\n\n> " + live.replacingOccurrences(of: "\n", with: "\n> ")
    }

    /// Markdown 加粗当下关键数字（只包裹参数，不改动 L10n key）。
    static func strong(_ value: String) -> String { "**\(value)**" }

    private func boxVisibleIn(_ xDomain: ClosedRange<Date>, factor: Double) -> (dates: ClosedRange<Date>, low: Double, high: Double)? {
        guard regime.state == .ranging, let box = boxPrices(factor: factor), let interval = boxDateInterval,
              xDomain.upperBound > xDomain.lowerBound else { return nil }
        let start = max(interval.lowerBound, xDomain.lowerBound)
        let end = min(interval.upperBound, xDomain.upperBound)
        guard start <= end else { return nil }
        return (start...end, box.low, box.high)
    }

    /// 箱体在可视窗口内时把上下沿纳入价格轴，避免被裁切；否则原样返回。
    func expandedPriceDomain(_ domain: ClosedRange<Double>, xDomain: ClosedRange<Date>,
                             scale: ChartPriceScale, factor: Double) -> ClosedRange<Double> {
        guard let box = boxVisibleIn(xDomain, factor: factor),
              let scaledLow = scale.value(box.low), let scaledHigh = scale.value(box.high) else { return domain }
        let padding = (scaledHigh - scaledLow) * 0.12
        return min(domain.lowerBound, scaledLow - padding)...max(domain.upperBound, scaledHigh + padding)
    }

    /// 把箱体日期与价格投影到当前视口；仅箱体震荡、时间有交集、汇率可用且价格区间有效时返回。
    func boxOverlayGeometry(xDomain: ClosedRange<Date>, priceDomain: ClosedRange<Double>,
                            scale: ChartPriceScale, factor: Double) -> MarketRegimeBoxGeometry? {
        guard let box = boxVisibleIn(xDomain, factor: factor),
              let scaledLow = scale.value(box.low), let scaledHigh = scale.value(box.high) else { return nil }
        let priceSpan = priceDomain.upperBound - priceDomain.lowerBound
        guard priceSpan > 0, scaledHigh > priceDomain.lowerBound, scaledLow < priceDomain.upperBound else { return nil }
        let timeSpan = xDomain.upperBound.timeIntervalSince(xDomain.lowerBound)
        func clamp(_ value: Double) -> Double { min(1, max(0, value)) }
        return MarketRegimeBoxGeometry(
            low: box.low,
            high: box.high,
            startFraction: clamp(box.dates.lowerBound.timeIntervalSince(xDomain.lowerBound) / timeSpan),
            endFraction: clamp(box.dates.upperBound.timeIntervalSince(xDomain.lowerBound) / timeSpan),
            topFraction: clamp((priceDomain.upperBound - scaledHigh) / priceSpan),
            bottomFraction: clamp((priceDomain.upperBound - scaledLow) / priceSpan),
            highVisible: priceDomain.contains(scaledHigh),
            lowVisible: priceDomain.contains(scaledLow)
        )
    }
}

struct TechnicalRequest: Equatable {
    let basis: GoldMarketBasis
    let limit: Int
    let last: Date?
    var retry = 0
    var instrument: String { basis.instrumentID ?? "xauusd" }
}

@MainActor @Observable
final class TechnicalChartState {
    static let key = "market.technical.selection.v1"
    static let regimeBoxKey = "market.regime.box.visible.v1"
    let editor = DrawingEditor()
    var selection = UserDefaults.standard.data(forKey: key).flatMap { try? JSONDecoder().decode(TechnicalSelection.self, from: $0) } ?? TechnicalSelection()
    var showSettings = false
    var retry = 0
    private(set) var failed = false
    private(set) var loading = false
    private(set) var request: TechnicalRequest?
    private(set) var values: [Date: TechnicalSeries.Point] = [:]
    /// 最近一次成功请求返回的走势形态；同一标的仅调整 `limit` 重新加载时保留，避免胶囊栏闪烁。
    private(set) var regime: MarketRegime?
    private(set) var regimeInstrument: String?
    private(set) var showRegimeBox = UserDefaults.standard.object(forKey: regimeBoxKey) as? Bool ?? true
    func apply(_ choice: TechnicalSelection) {
        selection = choice
        if let data = try? JSONEncoder().encode(choice) { UserDefaults.standard.set(data, forKey: Self.key) }
    }
    func toggleRegimeBox() {
        showRegimeBox.toggle()
        UserDefaults.standard.set(showRegimeBox, forKey: Self.regimeBoxKey)
    }
    /// 仅当形态属于当前请求的标的时返回，避免切换国内/国际的瞬间串用上一标的的箱体。
    func currentRegime(for request: TechnicalRequest?) -> MarketRegime? {
        guard let request, request.instrument == regimeInstrument else { return nil }
        return regime
    }
    func load(_ next: TechnicalRequest?, service: BackendGoldPriceService = BackendGoldPriceService()) async {
        failed = false
        loading = false
        request = next
        values = [:]
        if next?.instrument != regimeInstrument {
            regime = nil
            regimeInstrument = nil
        }
        guard let next else { return }
        loading = true
        defer { if !Task.isCancelled { loading = false } }
        do {
            let result = try await service.fetchTechnicals(next)
            guard !Task.isCancelled, next == request else { return }
            guard result.instrument == next.instrument else { throw BackendGoldPriceService.ServiceError.malformedPayload }
            var mapped: [Date: TechnicalSeries.Point] = [:]
            for point in result.points {
                if let date = GoldDailyPrice.parseDay(point.date) { mapped[ChartViewport.noon(date)] = point }
            }
            values = mapped
            regime = result.regime
            regimeInstrument = next.instrument
        } catch {
            if !Task.isCancelled && request == next {
                failed = true
                regime = nil
                regimeInstrument = nil
            }
        }
    }
}

struct TechnicalPicker: View {
    @State var draft: TechnicalSelection
    let apply: (TechnicalSelection) -> Void
    var regime: MarketRegime? = nil
    var factor: Double = 1
    @Environment(\.dismiss) private var dismiss
    @State private var guideKind: TechnicalKind?

    private var presentation: MarketRegimePresentation? {
        regime.flatMap { MarketRegimePresentation(regime: $0) }
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    options([.ma,.boll])
                } header: {
                    TechnicalPickerSectionHeader(title: L10n.tr("主图叠加 · 单选"))
                }
                Section {
                    options([.macd,.rsi,.kdj])
                } header: {
                    TechnicalPickerSectionHeader(title: L10n.tr("副图指标 · 最多两个"))
                } footer: {
                    if let presentation {
                        Text(L10n.fmt("当前走势：%@ · %@", presentation.windowTitle, presentation.stateTitle))
                            .font(.footnote)
                            .foregroundStyle(GoldTheme.textSecondary)
                            .lineSpacing(3)
                            .padding(.top, 4)
                    }
                }
                Text(L10n.tr("按已收盘日线计算，切换区间不改变指标周期。"))
                    .font(.footnote)
                    .foregroundStyle(GoldTheme.textSecondary)
                    .lineSpacing(3)
                    .listRowBackground(Color.clear)
            }
            .scrollContentBackground(.hidden)
            .background(GoldTheme.background)
            .navigationTitle(L10n.tr("技术指标"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(L10n.tr("全部关闭")) { draft = TechnicalSelection() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(L10n.tr("完成")) { apply(draft); dismiss() }
                }
            }
        }
        .tint(GoldTheme.gold)
        .preferredColorScheme(.dark)
        .presentationDetents([.fraction(0.78), .large])
        .presentationDragIndicator(.visible)
        .sheet(item: $guideKind) { kind in
            TechnicalGuideSheet(kind: kind, regime: regime, factor: factor)
        }
    }

    private func options(_ choices: [TechnicalKind]) -> some View {
        ForEach(choices) { item in
            let on = draft.main == item || draft.panels.contains(item)
            let disabled = !item.overlay && !on && draft.panels.count >= 2
            let badge = presentation?.oscillatorBadge(for: item)
            HStack(spacing: 8) {
                Button { draft.toggle(item) } label: {
                    HStack(spacing: 10) {
                        Text(item.rawValue)
                            .font(.body.weight(.semibold))
                            .lineLimit(1)
                            .minimumScaleFactor(0.8)
                            .frame(width: 64, alignment: .leading)
                        VStack(alignment: .leading, spacing: 5) {
                            Text(item.title)
                                .font(.subheadline)
                                .foregroundStyle(GoldTheme.text.opacity(0.82))
                                .fixedSize(horizontal: false, vertical: true)
                            if let badge {
                                MarketRegimeBadgeLabel(badge: badge)
                            }
                        }
                        Spacer(minLength: 4)
                        Image(systemName: on ? "checkmark.circle.fill" : "circle")
                            .font(.title3)
                            .foregroundStyle(on ? GoldTheme.gold : GoldTheme.textFaint)
                    }
                    .padding(.vertical, 4)
                    .foregroundStyle(GoldTheme.text)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .disabled(disabled).opacity(disabled ? 0.58 : 1)
                .accessibilityIdentifier("technical." + item.rawValue)

                Button {
                    guideKind = item
                } label: {
                    Image(systemName: "questionmark.circle")
                        .font(.body)
                        .foregroundStyle(GoldTheme.textSecondary)
                        .frame(minWidth: 32, minHeight: 36)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(L10n.fmt("了解 %@", item.rawValue))
                .accessibilityIdentifier("technical.guide." + item.rawValue)
            }
            .listRowBackground(GoldTheme.card)
        }
    }
}

/// 技术指标弹窗分组标题：15pt 半粗，避免系统默认小号灰字。
private struct TechnicalPickerSectionHeader: View {
    let title: String

    var body: some View {
        Text(title)
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(GoldTheme.textSecondary)
            .textCase(nil)
            .padding(.bottom, 2)
    }
}

/// 指标科普弹窗；KDJ / RSI 在有走势形态时追加结合当前真实数字的动态例子。
struct TechnicalGuideSheet: View {
    let kind: TechnicalKind
    var regime: MarketRegime? = nil
    var factor: Double = 1

    var body: some View {
        let article = GoldKnowledgeStore.shared.article(for: kind)
        let presentation = regime.flatMap { MarketRegimePresentation(regime: $0) }
        GoldKnowledgeSheet(
            article: article,
            dynamicExample: presentation?.oscillatorDynamicExample(for: kind, factor: factor, baseExample: article.defaultExample)
        )
    }
}

struct TechnicalTools: View {
    @Bindable var state: TechnicalChartState
    let model: MarketHomeViewModel
    @State private var guideKind: TechnicalKind?
    private var editor: DrawingEditor { state.editor }

    private var activeGuideKind: TechnicalKind? {
        state.selection.panels.first ?? state.selection.main
    }

    private var factor: Double {
        TechnicalDisplayUnit.factor(basis: model.basis, usdCNY: model.quote?.usdCNY)
    }

    private var regime: MarketRegime? {
        state.currentRegime(for: state.request)
    }

    var body: some View {
        HStack(spacing: 12) {
            if editor.tool == .inspect {
                Button { state.showSettings = true } label: {
                    Label(L10n.tr("指标") + (state.selection.count > 0 ? " · \(state.selection.count)" : ""), systemImage: "slider.horizontal.3")
                }.accessibilityIdentifier("technical.choose")
                Button { model.selectedDate = nil; editor.choose(.trend) } label: {
                    Label(L10n.tr("画线"), systemImage: "pencil.tip")
                }.accessibilityIdentifier("drawing.begin")
                Spacer()
                // 未选指标时仅为走势形态做轻量请求，不打扰用户展示加载/重试。
                if state.selection.count > 0 {
                    if state.loading { ProgressView().controlSize(.small) }
                    if state.failed {
                        Button(L10n.tr("重试")) { state.retry += 1 }
                    }
                    Text(L10n.tr("日线收盘")).foregroundStyle(GoldTheme.textSecondary)
                    if let kind = activeGuideKind {
                        Button {
                            guideKind = kind
                        } label: {
                            Image(systemName: "questionmark.circle")
                        }
                        .buttonStyle(.plain)
                        .foregroundStyle(GoldTheme.textSecondary)
                        .accessibilityLabel(L10n.fmt("了解 %@", kind.rawValue))
                        .accessibilityIdentifier("technical.toolbar.guide")
                    }
                }
            } else {
                tool(.edit, "hand.point.up.left", L10n.tr("编辑"))
                tool(.trend, "line.diagonal", L10n.tr("趋势线"))
                tool(.horizontal, "minus", L10n.tr("水平线"))
                Spacer()
                Button { editor.undo() } label: { Image(systemName: "arrow.uturn.backward") }
                    .disabled(!editor.canUndo).accessibilityLabel(L10n.tr("撤销"))
                Button { editor.deleteSelected() } label: { Image(systemName: "trash") }
                    .disabled(editor.selected == nil).accessibilityLabel(L10n.tr("删除"))
                Button(L10n.tr("完成")) { editor.choose(.inspect) }
            }
        }
        .font(.footnote.weight(.semibold))
        .lineLimit(1)
        .minimumScaleFactor(0.85)
        .buttonStyle(.bordered).tint(GoldTheme.gold)
        .controlSize(.small)
        .sheet(isPresented: $state.showSettings) {
            TechnicalPicker(draft: state.selection, apply: state.apply, regime: regime, factor: factor)
        }
        .sheet(item: $guideKind) { kind in
            TechnicalGuideSheet(kind: kind, regime: regime, factor: factor)
        }
    }

    private func tool(_ tool: DrawingEditor.Tool, _ icon: String, _ title: String) -> some View {
        Button { editor.choose(tool) } label: {
            Image(systemName: icon).frame(minWidth: 16, minHeight: 16)
                .foregroundStyle(editor.tool == tool ? GoldTheme.gold : GoldTheme.textSecondary)
        }
        .accessibilityLabel(title)
    }
}

/// 形态语境小标签（副图图例右侧 / 指标选择行）。
struct MarketRegimeBadgeLabel: View {
    let badge: MarketRegimeBadge

    var body: some View {
        Text(badge.text)
            .font(.system(.caption, design: .rounded).weight(.semibold))
            .foregroundStyle(badge.color)
            .lineLimit(1)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(badge.color.opacity(0.12), in: GoldTheme.capsuleShape)
            .fixedSize()
    }
}

/// 历史日线区的走势形态胶囊栏：`近 20 日 · 箱体震荡` + 区间/ADX，点击查看科普，箱体震荡时可切换箱体线。
struct MarketRegimeBanner: View {
    let presentation: MarketRegimePresentation
    let factor: Double
    let showsBox: Bool
    let boxInViewport: Bool
    let toggleBox: () -> Void
    @State private var showingGuide = false

    private var canShowBox: Bool {
        presentation.regime.state == .ranging && presentation.boxPrices(factor: factor) != nil
    }

    var body: some View {
        let detail: String = presentation.bannerDetail(factor: factor)
        let heading: String = "\(presentation.windowTitle) · \(presentation.stateTitle)"
        let accessibilityText: String = "\(presentation.windowTitle) \(presentation.stateTitle) \(detail)"
        HStack(spacing: 6) {
            Button { showingGuide = true } label: {
                HStack(spacing: 5) {
                    Image(systemName: presentation.systemImage)
                        .font(.caption.weight(.bold))
                        .foregroundStyle(presentation.tint)
                    Text(heading)
                        .font(.system(.footnote, design: .rounded).weight(.semibold))
                        .foregroundStyle(GoldTheme.text)
                    Text(detail)
                        .font(.system(.caption, design: .rounded).weight(.medium))
                        .monospacedDigit()
                        .foregroundStyle(GoldTheme.textSecondary)
                    Image(systemName: "questionmark.circle")
                        .font(.footnote)
                        .foregroundStyle(GoldTheme.textSecondary)
                }
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(accessibilityText)
            .accessibilityHint(L10n.fmt("了解 %@", presentation.stateTitle))
            .accessibilityAddTraits(.isButton)
            .accessibilityIdentifier("chart.regime.guide")

            Spacer(minLength: 4)

            if canShowBox {
                MarketRegimeBoxToggle(isOn: showsBox, dimmed: showsBox && !boxInViewport, action: toggleBox)
            }
        }
        .padding(.leading, 10)
        .padding(.trailing, canShowBox ? 3 : 10)
        .frame(minHeight: 34)
        .background(GoldTheme.card, in: GoldTheme.capsuleShape)
        .overlay(GoldTheme.capsuleShape.strokeBorder(GoldTheme.cardStroke, lineWidth: 1))
        .sheet(isPresented: $showingGuide) {
            GoldKnowledgeSheet(
                article: GoldKnowledgeCatalog.marketRegimeArticle,
                dynamicExample: presentation.liveExample(factor: factor),
                currentBandID: presentation.currentBandID
            )
        }
    }
}

/// 箱体线显隐小开关。
struct MarketRegimeBoxToggle: View {
    let isOn: Bool
    let dimmed: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 3) {
                Image(systemName: isOn ? "checkmark.circle.fill" : "circle")
                    .font(.caption)
                Text(L10n.tr("箱体线"))
                    .font(.system(.caption, design: .rounded).weight(.semibold))
            }
            .lineLimit(1)
            .padding(.horizontal, 9)
            .frame(minHeight: 28)
            .foregroundStyle(isOn ? GoldTheme.onGold : GoldTheme.goldSoft)
            .background(isOn ? GoldTheme.gold : GoldTheme.background, in: GoldTheme.capsuleShape)
            .opacity(dimmed ? 0.6 : 1)
            .contentShape(GoldTheme.capsuleShape)
        }
        .buttonStyle(.plain)
        .fixedSize()
        .accessibilityLabel(L10n.tr("在走势图显示箱体上下沿"))
        .accessibilityValue(isOn ? L10n.tr("已开启") : L10n.tr("已关闭"))
        .accessibilityIdentifier("chart.regime.box")
    }
}

/// 主图上的近 20 日箱体震荡带：极淡填充 + 上下沿虚线 + 克制价格小标，不参与手势命中。
struct MarketRegimeBoxOverlay: View {
    let geometry: MarketRegimeBoxGeometry

    var body: some View {
        let highLabel = L10n.fmt("箱体上沿 ¥%@", geometry.high.moneyText)
        let lowLabel = L10n.fmt("箱体下沿 ¥%@", geometry.low.moneyText)
        Canvas { context, size in
            let rect = geometry.rect(in: size)
            guard rect.width > 0 || rect.height > 0 else { return }
            if rect.width > 0, rect.height > 0 {
                context.fill(Path(rect), with: .color(GoldTheme.gold.opacity(0.06)))
            }
            let dash = StrokeStyle(lineWidth: 0.8, dash: [4, 3])
            let lineColor = GoldTheme.goldSoft.opacity(0.70)
            func edge(_ y: CGFloat) {
                var path = Path()
                path.move(to: CGPoint(x: rect.minX, y: y))
                path.addLine(to: CGPoint(x: rect.maxX, y: y))
                context.stroke(path, with: .color(lineColor), style: dash)
            }
            func label(_ text: String, edgeY: CGFloat, above: Bool) {
                let resolved = context.resolve(
                    Text(text)
                        .font(.system(.caption2, design: .rounded).weight(.medium))
                        .foregroundStyle(GoldTheme.goldSoft.opacity(0.85))
                )
                let measured = resolved.measure(in: size)
                let x = min(size.width - 2, max(rect.maxX - 3, measured.width + 2))
                let y = above
                    ? max(measured.height, edgeY - 1)
                    : min(size.height - measured.height, edgeY + 1)
                context.draw(resolved, at: CGPoint(x: x, y: y), anchor: above ? .bottomTrailing : .topTrailing)
            }
            if geometry.highVisible {
                edge(rect.minY)
                label(highLabel, edgeY: rect.minY, above: true)
            }
            if geometry.lowVisible {
                edge(rect.maxY)
                label(lowLabel, edgeY: rect.maxY, above: false)
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

struct IndicatorPlot {
    let kind: TechnicalKind
    let rows: [(Date, [Double?])]
    let dates: ClosedRange<Date>
    let cursor: Date?
    /// KDJ / RSI 副图图例最右侧的走势形态语境提示。
    var regimeBadge: MarketRegimeBadge? = nil
    static let colors = [GoldTheme.chartSecondary, GoldTheme.chartTertiary, GoldTheme.tempCool]
    var prices: [Double] { rows.flatMap { $0.1.compactMap { $0 } } }
    var legend: some View {
        let selected = cursor.flatMap { date in rows.first { $0.0 == date } }
        let values = (cursor == nil ? rows.last { dates.contains($0.0) } : selected)?.1
        return HStack(spacing: 8) {
            if !kind.overlay && kind != .rsi { Text(kind.rawValue).bold().foregroundStyle(GoldTheme.text) }
            ForEach(kind.names.indices, id: \.self) { j in
                let v = values?[j]
                Text(kind.names[j] + " " + (v?.moneyText ?? "—"))
                    .foregroundStyle(kind == .macd && j == 2 ? ((v ?? 0) >= 0 ? GoldTheme.up : GoldTheme.down) : Self.colors[j])
            }
            if let badge = regimeBadge {
                Spacer(minLength: 4)
                MarketRegimeBadgeLabel(badge: badge)
            }
        }
        .font(.system(.caption, design: .rounded).weight(.medium))
        .monospacedDigit().lineLimit(1).minimumScaleFactor(0.7)
    }

    func canvas(priceDomain: ClosedRange<Double>? = nil, scale: ChartPriceScale = .linear) -> some View {
        let values = priceDomain == nil ? prices : []
        let minValue = min(values.min() ?? 0, 0)
        let maxValue = max(values.max() ?? 0, kind == .macd ? 0 : 100)
        let bounds = priceDomain ?? minValue...max(minValue + 0.0001, maxValue)
        return Canvas { context, size in
            func x(_ date: Date) -> CGFloat {
                size.width * date.timeIntervalSince(dates.lowerBound) / max(1, dates.upperBound.timeIntervalSince(dates.lowerBound))
            }
            func y(_ v: Double) -> CGFloat {
                let raw = priceDomain == nil ? v : (scale.value(v) ?? bounds.lowerBound)
                return size.height * (bounds.upperBound-raw) / (bounds.upperBound-bounds.lowerBound)
            }
            if !kind.overlay {
                for level in (kind == .macd ? [0.0] : (kind == .kdj ? [20.0,80] : [30.0,70])) {
                    var path = Path()
                    path.move(to: CGPoint(x: 0, y: y(level)))
                    path.addLine(to: CGPoint(x: size.width, y: y(level)))
                    context.stroke(path, with: .color(GoldTheme.textFaint.opacity(0.55)), style: StrokeStyle(lineWidth: 0.6, dash: [3,3]))
                }
                if let cursor {
                    var path = Path()
                    path.move(to: CGPoint(x: x(cursor), y: 0))
                    path.addLine(to: CGPoint(x: x(cursor), y: size.height))
                    context.stroke(path, with: .color(GoldTheme.goldSoft), lineWidth: 0.7)
                }
            }
            if kind == .macd {
                for (date, row) in rows {
                    guard let v = row[2] else { continue }
                    var bar = Path()
                    bar.move(to: CGPoint(x: x(date), y: y(0)))
                    bar.addLine(to: CGPoint(x: x(date), y: y(v)))
                    context.stroke(bar, with: .color(v >= 0 ? GoldTheme.up : GoldTheme.down),
                                   lineWidth: min(4, max(0.6, size.width / CGFloat(max(1, rows.count)) * 0.52)))
                }
            }
            for j in 0..<(kind == .macd ? 2 : kind.names.count) {
                var path = Path()
                var connected = false
                for (date, row) in rows {
                    guard let value = row[j] else { connected = false; continue }
                    let p = CGPoint(x: x(date), y: y(value))
                    if connected { path.addLine(to: p) } else { path.move(to: p) }
                    connected = true
                    if date == cursor {
                        context.fill(Path(ellipseIn: CGRect(x: p.x-3, y: p.y-3, width: 6, height: 6)), with: .color(Self.colors[j]))
                    }
                }
                context.stroke(path, with: .color(Self.colors[j]), lineWidth: 1.35)
            }
        }.clipped().allowsHitTesting(false)
    }
}
