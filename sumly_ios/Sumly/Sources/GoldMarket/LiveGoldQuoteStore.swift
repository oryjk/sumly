import Foundation
import Observation

/// 单口径盘口展示模型（全部折算为人民币/克，供行情页盘口卡片与涨跌胶囊使用）。
struct MarketQuoteSnapshot: Equatable, Sendable {
    let basis: GoldMarketBasis
    let cnyPerGram: Double
    let changeCNY: Double?
    let changePercent: Double?
    let openCNY: Double?
    let highCNY: Double?
    let lowCNY: Double?
    let prevCloseCNY: Double?
    let usdPerOz: Double?
    let usdCNY: Double?
    let asOf: Date

    static func make(
        from quote: GoldQuote,
        basis: GoldMarketBasis,
        fullDay: Bool = false
    ) -> MarketQuoteSnapshot? {
        guard quote.cnyPerGram.isFinite, quote.cnyPerGram > 0 else { return nil }
        let display = quote.display
        let move = fullDay ? display?.day : display?.session
        return MarketQuoteSnapshot(
            basis: basis,
            cnyPerGram: quote.cnyPerGram,
            changeCNY: move?.change,
            changePercent: move?.percent,
            openCNY: display?.open,
            highCNY: display?.high,
            lowCNY: display?.low,
            prevCloseCNY: move?.close,
            usdPerOz: basis == .international && quote.price.isFinite && quote.price > 0 ? quote.price : nil,
            usdCNY: quote.usdCNY.isFinite && quote.usdCNY > 0 ? quote.usdCNY : nil,
            asOf: quote.asOf
        )
    }
}

/// 国内 Au99.99 相对国际伦敦金折算价的实时价差（溢价）。
struct GoldMarketSpread: Equatable, Sendable {
    let domesticCNY: Double
    let internationalCNY: Double
    /// 国内 - 国际（正值代表国内溢价，负值代表国内折价）。
    let spreadCNY: Double
    let spreadPercent: Double

    static func snapshot(domestic: GoldQuote?) -> GoldMarketSpread? {
        guard let domestic, let display = domestic.display,
              let london = display.international, let spread = display.spread,
              let percent = display.spreadPct else { return nil }
        return GoldMarketSpread(domesticCNY: domestic.cnyPerGram, internationalCNY: london,
                                spreadCNY: spread, spreadPercent: percent)
    }
}

/// 全局共享实时行情报价中心：统一维护国内/国际双口径最新报价，
/// 避免各 Tab 与弹窗各自轮询、切页丢失参考价，并为记一笔秒填金价与溢价计算提供单一数据源。
@MainActor
@Observable
final class LiveGoldQuoteStore {
    private(set) var domesticQuote: GoldQuote?
    private(set) var internationalQuote: GoldQuote?
    private(set) var domesticFailed = false
    private(set) var internationalFailed = false

    @ObservationIgnored private let serviceFactory: (GoldMarketBasis) -> any GoldQuoteServicing
    @ObservationIgnored private var pollingTask: Task<Void, Never>?

    init(serviceFactory: @escaping (GoldMarketBasis) -> any GoldQuoteServicing = {
        BackendGoldPriceService(instrumentID: $0.instrumentID)
    }) {
        self.serviceFactory = serviceFactory
    }

    var quotes: [GoldMarketBasis: GoldQuote] {
        var result: [GoldMarketBasis: GoldQuote] = [:]
        if let domesticQuote { result[.domestic] = domesticQuote }
        if let internationalQuote { result[.international] = internationalQuote }
        return result
    }

    var failedBases: Set<GoldMarketBasis> {
        var result: Set<GoldMarketBasis> = []
        if domesticFailed { result.insert(.domestic) }
        if internationalFailed { result.insert(.international) }
        return result
    }

    func quote(for basis: GoldMarketBasis) -> GoldQuote? {
        switch basis {
        case .domestic: domesticQuote
        case .international: internationalQuote
        }
    }

    func isFailed(for basis: GoldMarketBasis) -> Bool {
        switch basis {
        case .domestic: domesticFailed
        case .international: internationalFailed
        }
    }

    func snapshot(for basis: GoldMarketBasis) -> MarketQuoteSnapshot? {
        quote(for: basis).flatMap { MarketQuoteSnapshot.make(from: $0, basis: basis) }
    }

    var spread: GoldMarketSpread? {
        GoldMarketSpread.snapshot(domestic: domesticQuote)
    }

    /// 由其他页面（如行情主视图）拉到最新报价时回写，保持全局一致。
    func ingest(_ quote: GoldQuote, for basis: GoldMarketBasis) {
        guard quote.cnyPerGram.isFinite, quote.cnyPerGram > 0 else { return }
        if let existing = self.quote(for: basis) {
            if existing.asOf > quote.asOf { return }
            if existing == quote {
                setFailed(false, for: basis)
                return
            }
        }
        setQuote(quote, for: basis)
        setFailed(false, for: basis)
    }

    func clearCache() {
        setQuote(nil, for: .domestic)
        setQuote(nil, for: .international)
        setFailed(false, for: .domestic)
        setFailed(false, for: .international)
    }

    func start(
        primaryBasis: @escaping @MainActor () -> GoldMarketBasis,
        shouldRefreshSecondary: @escaping @MainActor () -> Bool = { true }
    ) async {
        await loadCachedQuotes()
        var tick = 0
        while !Task.isCancelled {
            let primary = primaryBasis()
            await refresh(basis: primary)
            if tick % 3 == 0, shouldRefreshSecondary() {
                let secondary: GoldMarketBasis = primary == .domestic ? .international : .domestic
                await refresh(basis: secondary)
            }
            tick &+= 1
            do { try await Task.sleep(for: .seconds(5)) } catch { return }
        }
    }

    func refreshAll() async {
        async let d: Void = refresh(basis: .domestic)
        async let i: Void = refresh(basis: .international)
        _ = await (d, i)
    }

    func refresh(basis: GoldMarketBasis) async {
        let service = serviceFactory(basis)
        if quote(for: basis) == nil, let cached = await service.cachedQuote() {
            if !Task.isCancelled, cached.cnyPerGram.isFinite, cached.cnyPerGram > 0 {
                setQuote(cached, for: basis)
            }
        }
        do {
            let fetched = try await service.fetchQuote()
            guard !Task.isCancelled else { return }
            guard fetched.cnyPerGram.isFinite, fetched.cnyPerGram > 0 else {
                setFailed(true, for: basis)
                return
            }
            setQuote(fetched, for: basis)
            setFailed(false, for: basis)
        } catch {
            if !Task.isCancelled {
                setFailed(true, for: basis)
            }
        }
    }

    private func loadCachedQuotes() async {
        for basis in GoldMarketBasis.allCases {
            if quote(for: basis) == nil, let cached = await serviceFactory(basis).cachedQuote(),
               cached.cnyPerGram.isFinite, cached.cnyPerGram > 0 {
                setQuote(cached, for: basis)
            }
        }
    }

    private func setQuote(_ incoming: GoldQuote?, for basis: GoldMarketBasis) {
        switch basis {
        case .domestic:
            guard domesticQuote != incoming else { return }
            domesticQuote = incoming
        case .international:
            guard internationalQuote != incoming else { return }
            internationalQuote = incoming
        }
    }

    private func setFailed(_ failed: Bool, for basis: GoldMarketBasis) {
        switch basis {
        case .domestic:
            guard domesticFailed != failed else { return }
            domesticFailed = failed
        case .international:
            guard internationalFailed != failed else { return }
            internationalFailed = failed
        }
    }
}
