import Foundation

/// sumly_go 后端行情接口适配（`/api/v1/app/market/gold/*`）。
/// 行情抓取与缓存由后端负责；这里只消费 `{ code, message, data }` envelope。
struct BackendGoldPriceService: GoldPriceServicing, GoldQuoteServicing, GoldIntradayServicing, GoldRealtimeServicing, GoldHistoryServicing {
    /// 默认走公网 Sumly 入口；
    /// 本地联调可在 Info.plist 用 SUMLY_API_BASE_URL 覆盖（如 http://127.0.0.1:18090/api/v1）。
    static let defaultBaseURL: URL = {
        #if DEBUG
        if let raw = ProcessInfo.processInfo.environment["SUMLY_LOCAL_API_BASE_URL"],
           let url = URL(string: raw), url.scheme == "http",
           ["localhost", "127.0.0.1"].contains(url.host ?? "") {
            return url
        }
        if let raw = Bundle.main.object(forInfoDictionaryKey: "SUMLY_API_BASE_URL") as? String,
           !raw.isEmpty, let url = URL(string: raw) {
            return url
        }
        #endif
        return SumlyProductionEndpoints.apiBaseURL
    }()

    var instrumentID: String? = nil
    var baseURL: URL = BackendGoldPriceService.defaultBaseURL
    var session: URLSession = .shared

    enum ServiceError: Error, Equatable {
        case badResponse
        case httpStatus(Int)
        case envelope(Int, String)
        case emptyData
        case malformedPayload
    }

    private struct Envelope<T: Decodable>: Decodable {
        let code: Int
        let message: String
        let data: T?
    }

    struct QuoteDTO: Decodable {
        let symbol: String
        let price: Double
        let open: Double
        let high: Double
        let low: Double
        let prevClose: Double
        let usdCNY: Double
        let cnyPerGram: Double
        let display: QuoteDisplay?
        let asOf: String

        enum CodingKeys: String, CodingKey {
            case symbol, price, open, high, low, display
            case prevClose = "prev_close"
            case usdCNY = "usd_cny"
            case cnyPerGram = "cny_per_gram"
            case asOf = "as_of"
        }
    }

    struct DailyDTO: Decodable {
        let symbol: String
        let bars: [BarDTO]
    }

    struct BarDTO: Decodable {
        let date: String
        let open: Double
        let high: Double
        let low: Double
        let close: Double
    }

    // MARK: - GoldPriceServicing

    private var cacheSeries: String { instrumentID ?? "xauusd" }
    private var cacheScope: String { SumlyProductionEndpoints.marketCacheScope(for: baseURL) }
    private func synchronizedPoints() async throws -> [MarketSyncPoint] {
        try await MarketHistoryCache.shared.sync(scope: cacheScope, series: cacheSeries,
            transport: BackendMarketSyncTransport(baseURL: baseURL, session: session))
    }
    private func dailyPoints(_ points: [MarketSyncPoint]) -> [GoldDailyPrice] {
        points.filter { $0.granularity == .daily }.compactMap {
            guard let date = GoldDailyPrice.parseDay($0.date) else { return nil }
            return GoldDailyPrice(date: date, open: $0.open, high: $0.high, low: $0.low, close: $0.close)
        }
    }
    private func historicalPoints(_ points: [MarketSyncPoint]) -> [GoldHistoryPoint] {
        points.filter { point in
            if cacheSeries == "xauusd" {
                return point.granularity == .annual || (point.granularity == .daily && point.date >= "2016-01-01")
            }
            return point.granularity == .daily
        }.compactMap {
            guard let date = GoldDailyPrice.parseDay($0.date) else { return nil }
            return GoldHistoryPoint(date: date, price: $0.close, granularity: $0.granularity, source: $0.source)
        }
    }
    func cachedDailyPrices() async -> [GoldDailyPrice]? {
        guard let points = await MarketHistoryCache.shared.cached(scope: cacheScope, series: cacheSeries) else { return nil }
        return dailyPoints(points)
    }
    func cachedHistory() async -> [GoldHistoryPoint]? {
        guard let points = await MarketHistoryCache.shared.cached(scope: cacheScope, series: cacheSeries) else { return nil }
        return historicalPoints(points)
    }
    func fetchDailyPrices() async throws -> [GoldDailyPrice] {
        dailyPoints(try await synchronizedPoints())
    }

    struct HistoryDTO: Decodable {
        let unit: String
        let points: [HistoryPointDTO]
    }
    struct HistoryPointDTO: Decodable {
        let date: String
        let price: Double
        let granularity: GoldPointGranularity
        let source: String
    }
    func fetchHistory() async throws -> [GoldHistoryPoint] {
        historicalPoints(try await synchronizedPoints())
    }
    static func decodeHistory(_ dto: HistoryDTO) throws -> [GoldHistoryPoint] {
        guard dto.unit == "USD/troy_oz" else { throw ServiceError.malformedPayload }
        var dates = Set<Date>()
        let points = try dto.points.map { point in
            guard let date = GoldDailyPrice.parseDay(point.date), point.price.isFinite, point.price > 0,
                  dates.insert(date).inserted,
                  (point.granularity == .annual && point.date >= "1900-01-01" && point.date < "2016-01-01") ||
                  (point.granularity == .daily && point.date >= "2016-01-01") else {
                throw ServiceError.malformedPayload
            }
            return GoldHistoryPoint(date: date, price: point.price, granularity: point.granularity, source: point.source)
        }.sorted { $0.date < $1.date }
        guard !points.isEmpty else { throw ServiceError.emptyData }
        return points
    }

    // MARK: - GoldQuoteServicing

    func cachedQuote() async -> GoldQuote? {
        await MarketHistoryCache.shared.cachedQuote(scope: cacheScope, series: cacheSeries)
    }
    func fetchQuote() async throws -> GoldQuote {
        let generation = await MarketHistoryCache.shared.token()
        let path = instrumentID.map { "app/market/gold/instruments/\($0)/quote" } ?? "app/market/gold/quote"
        let dto: QuoteDTO = try await get(path)
        let quote = try Self.decodeQuote(dto)
        // Disk pressure must not prevent a live quote from being shown.
        try? await MarketHistoryCache.shared.saveQuote(quote, scope: cacheScope, series: cacheSeries, generation: generation)
        return quote
    }

    struct IntradayDTO: Decodable {
        struct Point: Decodable { let time: String; let price: Double }
        let points: [Point]
    }

    func fetchIntraday() async throws -> [MarketChartPoint] {
        let dto: IntradayDTO = try await get("app/market/gold/intraday")
        let points = dto.points.compactMap { point -> MarketChartPoint? in
            guard let date = Self.parseRFC3339(point.time), point.price.isFinite, point.price > 0 else { return nil }
            return MarketChartPoint(date: date, price: point.price)
        }.sorted { $0.date < $1.date }
        guard !points.isEmpty else { throw ServiceError.emptyData }
        return points
    }

    struct RealtimeDTO: Decodable {
        let unit: String
        let intervalSeconds: Int
        let windowSeconds: Int
        let points: [IntradayDTO.Point]
        enum CodingKeys: String, CodingKey {
            case unit, points
            case intervalSeconds = "interval_seconds"
            case windowSeconds = "window_seconds"
        }
    }

    static func realtimePath(instrumentID: String?) -> String {
        instrumentID.map { "app/market/gold/instruments/\($0)/realtime?window=session" } ?? "app/market/gold/realtime?window=session"
    }

    static func realtimeDayPath(instrumentID: String?) -> String {
        instrumentID.map { "app/market/gold/instruments/\($0)/realtime?window=day" } ?? "app/market/gold/realtime?window=day"
    }

    static func requestURL(baseURL: URL, path: String) -> URL {
        guard let queryIndex = path.firstIndex(of: "?") else {
            return baseURL.appending(path: path)
        }
        let cleanPath = String(path[..<queryIndex])
        let query = String(path[path.index(after: queryIndex)...])
        var components = URLComponents(url: baseURL.appending(path: cleanPath), resolvingAgainstBaseURL: false)
        components?.percentEncodedQuery = query
        return components?.url ?? baseURL.appending(path: cleanPath)
    }

    func fetchRealtime() async throws -> [MarketChartPoint] {
        do {
            let dto: RealtimeDTO = try await get(Self.realtimeDayPath(instrumentID: instrumentID))
            return try Self.decodeRealtime(dto, instrumentID: instrumentID)
        } catch ServiceError.httpStatus(400), ServiceError.httpStatus(422) {
            // 兼容尚未升级 window=day 的线上旧后端：
            // 国际金价自动拉取全天 /intraday + 实时汇率 + /realtime?window=session 尾点拼出完整当日分时；
            // 国内金价平滑回退至 /realtime?window=session。
            if instrumentID == nil, let assembled = try? await fetchInternationalDayFallback() {
                return assembled
            }
            let dto: RealtimeDTO = try await get(Self.realtimePath(instrumentID: instrumentID))
            return try Self.decodeRealtime(dto, instrumentID: instrumentID)
        }
    }

    /// 旧后端回退合成：复用线上已有的完整全天 USD 分钟线 + 实时汇率 + 最近实时尾点，确保国际当日大涨走势立即完整可见。
    private func fetchInternationalDayFallback() async throws -> [MarketChartPoint] {
        async let intradayFetch = fetchIntraday()
        async let quoteFetch = fetchQuote()
        async let sessionFetch: RealtimeDTO? = try? get(Self.realtimePath(instrumentID: nil))

        let usdMinutes = try await intradayFetch
        let quote = try await quoteFetch
        guard quote.usdCNY.isFinite, quote.usdCNY > 0 else { throw ServiceError.malformedPayload }
        let factor = quote.usdCNY / 31.1034768

        var combined: [MarketChartPoint] = usdMinutes.compactMap { p in
            let cny = p.price * factor
            guard cny.isFinite, cny > 0 else { return nil }
            return MarketChartPoint(date: p.date, price: cny, granularity: .realtime, intervalSeconds: 60)
        }
        if let sessionDTO = await sessionFetch,
           let sessionPoints = try? Self.decodeRealtime(sessionDTO, instrumentID: nil) {
            let lastMinute = combined.last?.date ?? .distantPast
            combined.append(contentsOf: sessionPoints.filter { $0.date > lastMinute })
        }
        if quote.cnyPerGram.isFinite, quote.cnyPerGram > 0,
           let lastDate = combined.last?.date, quote.asOf > lastDate {
            combined.append(MarketChartPoint(date: quote.asOf, price: quote.cnyPerGram, granularity: .realtime, intervalSeconds: 60))
        }
        guard !combined.isEmpty else { throw ServiceError.emptyData }
        return combined.sorted { $0.date < $1.date }
    }

    static func decodeRealtime(_ dto: RealtimeDTO, instrumentID: String?) throws -> [MarketChartPoint] {
        let expectedUnit = instrumentID == nil || instrumentID == "au9999" ? "CNY/g" : "USD/troy_oz"
        guard dto.unit == expectedUnit,
              [5, 60].contains(dto.intervalSeconds),
              (1200...86400).contains(dto.windowSeconds) else {
            throw ServiceError.malformedPayload
        }
        // 后端明确标记五秒采样或真实分钟回退；客户端不生成缺失点。
        return dto.points.compactMap { point -> MarketChartPoint? in
            guard let date = Self.parseRFC3339(point.time), point.price.isFinite, point.price > 0 else { return nil }
            return MarketChartPoint(date: date, price: point.price, intervalSeconds: dto.intervalSeconds)
        }.sorted { $0.date < $1.date }
    }

    // MARK: - 解析（纯函数，供单测）

    static func decodeDailyBars(_ bars: [BarDTO]) throws -> [GoldDailyPrice] {
        let prices = bars.compactMap { bar -> GoldDailyPrice? in
            guard let date = GoldDailyPrice.parseDay(bar.date) else { return nil }
            return GoldDailyPrice(date: date, open: bar.open, high: bar.high, low: bar.low, close: bar.close)
        }.sorted { $0.date < $1.date }
        guard !prices.isEmpty else { throw ServiceError.emptyData }
        return prices
    }

    static func decodeQuote(_ dto: QuoteDTO) throws -> GoldQuote {
        guard let asOf = Self.parseRFC3339(dto.asOf) else { throw ServiceError.malformedPayload }
        return GoldQuote(
            symbol: dto.symbol,
            price: dto.price,
            open: dto.open,
            high: dto.high,
            low: dto.low,
            prevClose: dto.prevClose,
            usdCNY: dto.usdCNY,
            cnyPerGram: dto.cnyPerGram,
            asOf: asOf,
            display: dto.display
        )
    }

    static func parseRFC3339(_ raw: String) -> Date? {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime]
        if let date = formatter.date(from: raw) { return date }
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter.date(from: raw)
    }

    // MARK: - 请求

    func fetchTechnicals(_ request: TechnicalRequest) async throws -> TechnicalSeries {
        try await get("app/market/gold/instruments/\(request.instrument)/technicals?limit=\(request.limit)")
    }

    private func get<T: Decodable>(_ path: String) async throws -> T {
        var request = URLRequest(url: Self.requestURL(baseURL: baseURL, path: path))
        request.timeoutInterval = 10
        let (data, response) = try await session.sumlyData(for: request, baseURL: baseURL)
        guard let http = response as? HTTPURLResponse else { throw ServiceError.badResponse }
        guard (200..<300).contains(http.statusCode) else { throw ServiceError.httpStatus(http.statusCode) }
        let envelope = try JSONDecoder().decode(Envelope<T>.self, from: data)
        guard envelope.code == 0, let payload = envelope.data else {
            throw ServiceError.envelope(envelope.code, envelope.message)
        }
        return payload
    }
}
