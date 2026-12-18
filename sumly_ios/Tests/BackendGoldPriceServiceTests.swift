import Testing
import Foundation
@testable import Sumly

@Test func productionAppAndWidgetUsePrimarySumlyOrigin() {
    let expected = "https://oryjk.cn/sumly/api/v1"
    #expect(BackendGoldPriceService.defaultBaseURL.absoluteString == expected)
    #expect(GoldWidgetAPIClient.defaultBaseURL.absoluteString == expected)
}

@Test func decodesQuoteEnvelope() throws {
    // envelope 外层 {code,message,data} 在 get() 中剥开，这里测 data 部分
    let json = """
    {"symbol":"XAUUSD","price":4288.66,"open":4288.66,
    "high":4318.02,"low":4257.40,"prev_close":4263.94,"change":24.72,"change_percent":0.58,
    "display":{"session":{"change":5.33,"percent":0.58}},
    "usd_cny":6.7084,"cny_per_gram":925.93,
    "as_of":"2026-09-17T13:19:00+08:00"}
    """
    let dto = try JSONDecoder().decode(BackendGoldPriceService.QuoteDTO.self, from: Data(json.utf8))
    let quote = try BackendGoldPriceService.decodeQuote(dto)

    #expect(quote.symbol == "XAUUSD")
    #expect(quote.price == 4288.66)
    #expect(quote.prevClose == 4263.94)
    #expect(quote.usdCNY == 6.7084)
    #expect(quote.cnyPerGram == 925.93)
    #expect(quote.display?.session?.change == 5.33)
    #expect(quote.display?.session?.percent == 0.58)

    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = TimeZone(identifier: "Asia/Shanghai")!
    let parts = calendar.dateComponents([.year, .month, .day, .hour, .minute], from: quote.asOf)
    #expect(parts.year == 2026 && parts.month == 9 && parts.day == 17)
    #expect(parts.hour == 13 && parts.minute == 19)
}

@Test func decodesDailyEnvelope() throws {
    let json = """
    {"symbol":"XAUUSD","bars":[
    {"date":"2026-09-15","open":3850.1,"high":3871.2,"low":3841.5,"close":3860.8},
    {"date":"bad-date","open":1,"high":1,"low":1,"close":1},
    {"date":"2026-09-16","open":3860.8,"high":3882.4,"low":3855.1,"close":3875.25}]}
    """
    let dto = try JSONDecoder().decode(BackendGoldPriceService.DailyDTO.self, from: Data(json.utf8))
    let prices = try BackendGoldPriceService.decodeDailyBars(dto.bars)

    #expect(prices.count == 2)
    #expect(prices.map(\.close) == [3860.8, 3875.25]) // 升序，坏行跳过
}

@Test func emptyDailyBarsThrow() {
    #expect(throws: BackendGoldPriceService.ServiceError.emptyData) {
        try BackendGoldPriceService.decodeDailyBars([])
    }
}

@Test func malformedQuoteTimeThrows() throws {
    let dto = try JSONDecoder().decode(
        BackendGoldPriceService.QuoteDTO.self,
        from: Data(#"{"symbol":"XAUUSD","price":1,"open":1,"high":1,"low":1,"prev_close":1,"usd_cny":6.7,"cny_per_gram":920,"as_of":"not-a-date"}"#.utf8)
    )
    #expect(throws: BackendGoldPriceService.ServiceError.malformedPayload) {
        try BackendGoldPriceService.decodeQuote(dto)
    }
}

@Test func historyDecodesAnnualAndDailyPointsWithoutInventingOHLC() throws {
    let json = #"{"unit":"USD/troy_oz","points":[{"date":"1900-07-01","price":18.94,"granularity":"annual","source":"usgs-ds140"},{"date":"2015-07-01","price":1163,"granularity":"annual","source":"usgs-ds140"},{"date":"2016-01-04","price":1074,"granularity":"daily","source":"sina-xauusd"}]}"#
    let dto = try JSONDecoder().decode(BackendGoldPriceService.HistoryDTO.self, from: Data(json.utf8))
    let values = try BackendGoldPriceService.decodeHistory(dto)
    #expect(values.count == 3)
    #expect(values.first?.granularity == .annual)
    #expect(values.last?.granularity == .daily)
    #expect(values.first?.source == "usgs-ds140")
}

@Test func historyRejectsWrongUnitsAndOverlappingGranularities() throws {
    for (unit, date, granularity) in [("CNY/g", "1900-07-01", "annual"), ("USD/troy_oz", "2016-07-01", "annual"), ("USD/troy_oz", "2015-12-31", "daily")] {
        let json = "{\"unit\":\"\(unit)\",\"points\":[{\"date\":\"\(date)\",\"price\":10,\"granularity\":\"\(granularity)\",\"source\":\"test\"}]}"
        let dto = try JSONDecoder().decode(BackendGoldPriceService.HistoryDTO.self, from: Data(json.utf8))
        #expect(throws: BackendGoldPriceService.ServiceError.malformedPayload) { try BackendGoldPriceService.decodeHistory(dto) }
    }
}

@Test func marketBasisUsesDomesticAndInternationalUserFacingNames() {
    #expect(GoldMarketBasis.domestic.title == "国内")
    #expect(GoldMarketBasis.domestic.instrumentID == "au9999")
    #expect(GoldMarketBasis.international.title == "国际")
    #expect(GoldMarketBasis.international.instrumentID == nil)
}

@Test func realtimeEndpointFollowsSelectedMarketBasis() {
    let domesticPath = BackendGoldPriceService.realtimePath(instrumentID: "au9999")
    let internationalPath = BackendGoldPriceService.realtimePath(instrumentID: nil)
    #expect(domesticPath == "app/market/gold/instruments/au9999/realtime?window=session")
    #expect(internationalPath == "app/market/gold/realtime?window=session")

    let baseURL = URL(string: "https://oryjk.cn/sumly/api/v1")!
    let domesticURL = BackendGoldPriceService.requestURL(baseURL: baseURL, path: domesticPath)
    let internationalURL = BackendGoldPriceService.requestURL(baseURL: baseURL, path: internationalPath)
    #expect(domesticURL.absoluteString == "https://oryjk.cn/sumly/api/v1/app/market/gold/instruments/au9999/realtime?window=session")
    #expect(internationalURL.absoluteString == "https://oryjk.cn/sumly/api/v1/app/market/gold/realtime?window=session")
    #expect(URLComponents(url: domesticURL, resolvingAgainstBaseURL: false)?.queryItems == [URLQueryItem(name: "window", value: "session")])
    #expect(URLComponents(url: internationalURL, resolvingAgainstBaseURL: false)?.queryItems == [URLQueryItem(name: "window", value: "session")])

    #expect(BackendGoldPriceService.realtimeDayPath(instrumentID: "au9999") == "app/market/gold/instruments/au9999/realtime?window=day")
    #expect(BackendGoldPriceService.realtimeDayPath(instrumentID: nil) == "app/market/gold/realtime?window=day")
}

@Test func realtimeDecodePreservesCadenceAndValidatesContract() throws {
    func dto(interval: Int, unit: String = "CNY/g", window: Int = 1200) throws -> BackendGoldPriceService.RealtimeDTO {
        let json = """
        {"unit":"\(unit)","interval_seconds":\(interval),"window_seconds":\(window),"points":[
        {"time":"2026-10-01T15:05:00+08:00","price":907.61},
        {"time":"invalid","price":100},
        {"time":"2026-10-01T15:04:00+08:00","price":907.5}]}
        """
        return try JSONDecoder().decode(BackendGoldPriceService.RealtimeDTO.self, from: Data(json.utf8))
    }
    for cadence in [5, 60] {
        let values = try BackendGoldPriceService.decodeRealtime(dto(interval: cadence), instrumentID: "au9999")
        #expect(values.map(\.intervalSeconds) == [cadence, cadence])
        #expect(values.map(\.price) == [907.5, 907.61])
    }
    for acceptedWindow in [1200, 21600, 23400, 86400] {
        let domestic = try BackendGoldPriceService.decodeRealtime(dto(interval: 60, window: acceptedWindow), instrumentID: "au9999")
        let international = try BackendGoldPriceService.decodeRealtime(dto(interval: 60, window: acceptedWindow), instrumentID: nil)
        #expect(domestic.count == 2)
        #expect(international.count == 2)
    }
    for invalid in [
        try dto(interval: 10),
        try dto(interval: 5, unit: "USD/troy_oz"),
        try dto(interval: 5, window: 600),
        try dto(interval: 60, window: 1199),
        try dto(interval: 60, window: 86401)
    ] {
        #expect(throws: BackendGoldPriceService.ServiceError.malformedPayload) {
            try BackendGoldPriceService.decodeRealtime(invalid, instrumentID: nil)
        }
    }
    #expect(try BackendGoldPriceService.decodeRealtime(dto(interval: 5, unit: "USD/troy_oz", window: 21600), instrumentID: "xauusd").count == 2)
}
