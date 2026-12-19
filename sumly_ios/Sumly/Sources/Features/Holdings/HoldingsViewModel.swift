import Foundation
import Observation

/// 持仓页状态：实时「元/克」价轮询与汇总统计。
/// 记录的增删走 SwiftData（视图持有 modelContext），这里只负责行情与计算。
@MainActor
@Observable
final class HoldingsViewModel {
    /// 实时报价轮询间隔，与行情页一致。
    static let quotePollInterval: Duration = .seconds(3)

    private(set) var quote: GoldQuote?
    private(set) var quoteFailed = false

    private let quoteService: (any GoldQuoteServicing)?

    init(quoteService: (any GoldQuoteServicing)? = BackendGoldPriceService(instrumentID: "au9999")) {
        self.quoteService = quoteService
    }

    convenience init(basis: GoldMarketBasis) {
        self.init(quoteService: BackendGoldPriceService(instrumentID: basis.instrumentID))
    }

    /// 页面入口：立即取一次报价，随后每 3 秒轮询；视图销毁自动取消。
    func start() async {
        await pollQuote()
        guard quoteService != nil else { return }
        while !Task.isCancelled {
            try? await Task.sleep(for: Self.quotePollInterval)
            guard !Task.isCancelled else { return }
            await pollQuote()
        }
    }

    /// 同步外部共享报价源，避免多个 Tab 重复轮询同一接口。
    func applyExternalQuote(_ externalQuote: GoldQuote?, failed: Bool) {
        if let externalQuote, GoldReturnCalculator.validPrice(externalQuote.cnyPerGram) != nil {
            if quote != externalQuote {
                quote = externalQuote
            }
            if quoteFailed {
                quoteFailed = false
            }
        } else if failed {
            if !quoteFailed {
                quoteFailed = true
            }
        }
    }

    /// 拉一次实时报价；失败静默保留旧值。
    func pollQuote() async {
        guard let quoteService else { return }
        do {
            let fetched = try await quoteService.fetchQuote()
            guard GoldReturnCalculator.validPrice(fetched.cnyPerGram) != nil else {
                if !quoteFailed { quoteFailed = true }
                return
            }
            guard !Task.isCancelled else { return }
            if quote != fetched { quote = fetched }
            if quoteFailed { quoteFailed = false }
        } catch {
            if !quoteFailed { quoteFailed = true }
        }
    }

    func returns(for records: [HoldingRecord]) -> GoldPortfolioReturn? {
        let previous = quote.flatMap(Self.resolvePreviousCNYPerGram(for:))
        return GoldReturnCalculator.aggregate(records.filter { $0.disposition == "holding" }.map(\.returnInput),
                                              referencePrice: quote?.cnyPerGram, previousPrice: previous)
    }

    /// 解析用于个人持仓「今日变化」试算的昨收人民币/克价格。
    /// 优先直接消费后端统一提供的 `quote.display`；仅在旧接口/旧缓存缺 `display` 时走最小兼容降级（登记于 `docs/compatibility.md`）。
    static func resolvePreviousCNYPerGram(for quote: GoldQuote) -> Double? {
        if let display = quote.display {
            let close = display.day?.close ?? display.session?.close
            return close.flatMap(GoldReturnCalculator.validPrice)
        }
        // 旧接口/旧缓存缺 `display` 时的最小兼容降级（登记于 docs/compatibility.md）。
        guard quote.price.isFinite, quote.price > 0,
              quote.prevClose.isFinite, quote.prevClose > 0,
              quote.cnyPerGram.isFinite, quote.cnyPerGram > 0 else {
            return nil
        }
        return GoldReturnCalculator.validPrice(quote.cnyPerGram * quote.prevClose / quote.price)
    }

    func stats(for records: [HoldingRecord]) -> HoldingsStats {
        guard let result = returns(for: records) else { return .empty }
        return .init(totalGrams: result.grams, totalCost: result.totalCost, totalValue: result.bookValue ?? 0,
                     profit: result.profit ?? 0, profitPercent: result.profitPercent ?? 0, hasValuation: result.proceeds != nil)
    }
    func recordProfit(_ record: HoldingRecord) -> Double? {
        GoldReturnCalculator.calculate(record.returnInput, referencePrice: quote?.cnyPerGram)?.profit
    }
}
