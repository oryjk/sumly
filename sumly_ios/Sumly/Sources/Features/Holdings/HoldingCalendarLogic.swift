import Foundation

enum HoldingCalendarPeriod: String, CaseIterable {
    case day = "日", month = "月", year = "年", all = "全部"
    var localizedTitle: String {
        switch self {
        case .day: L10n.tr("日")
        case .month: L10n.tr("月")
        case .year: L10n.tr("年")
        case .all: L10n.tr("全部")
        }
    }
}
struct HoldingCalendarFilter: Equatable {
    var keyword = ""
    var kind = "all"
    var book: String? = nil
}
struct HoldingCalendarEvent: Identifiable {
    var id: String
    var purchaseID: UUID
    var date: Date
    var kind: String
    var grams: Double
    var cost: Double
    var fees: Double
    var proceeds: Double
    var title: String
}
struct HoldingCalendarCategorySummary {
    var count: Int
    var grams: Double
    var fees: Double
    var cost: Double
    var average: Double
    var proceeds: Double
    var saleAverage: Double
    var value: Double?
    var profit: Double?
    var profitPercent: Double?
}
struct HoldingCalendarSummary {
    var purchases: HoldingCalendarCategorySummary
    var sales: HoldingCalendarCategorySummary
    var gifts: HoldingCalendarCategorySummary
}
struct HoldingCalendarDayBucket: Equatable, Sendable {
    var purchaseGrams: Double = 0
    var saleGrams: Double = 0
    var giftGrams: Double = 0
    var hasAny: Bool { purchaseGrams > 0 || saleGrams > 0 || giftGrams > 0 }
}

/// 日历按事件日期汇总；拆分持仓共享购入编号，购入件数不会因赠卖增加。
enum HoldingCalendarLogic {
    /// 一次性按自然日（startOfDay）聚合克重，供 42 格日历 O(1) 查表，避免 42×N 重复遍历。
    static func dayBuckets(_ events: [HoldingCalendarEvent], calendar: Calendar = .current) -> [Date: HoldingCalendarDayBucket] {
        var result: [Date: HoldingCalendarDayBucket] = [:]
        for event in events {
            let day = calendar.startOfDay(for: event.date)
            var bucket = result[day] ?? HoldingCalendarDayBucket()
            switch event.kind {
            case "buy": bucket.purchaseGrams += event.grams
            case "sold": bucket.saleGrams += event.grams
            case "gift": bucket.giftGrams += event.grams
            default: break
            }
            result[day] = bucket
        }
        return result
    }

    static func events(_ records: [HoldingRecord], filter: HoldingCalendarFilter) -> [HoldingCalendarEvent] {
        var result: [HoldingCalendarEvent] = []
        for r in records {
            guard filter.book == nil || r.bookName == filter.book else { continue }
            let keyword = filter.keyword.trimmingCharacters(in: .whitespacesAndNewlines)
            guard keyword.isEmpty || [r.brand, r.note, r.purchaseChannel, r.counterparty].contains(where: { $0.localizedCaseInsensitiveContains(keyword) }) else { continue }
            let purchase = r.purchaseID ?? r.id
            let title = r.brand.isEmpty ? L10n.tr("未知") : r.brand
            if filter.kind == "all" || (filter.kind == "holding" && r.disposition == "holding") {
                result.append(.init(id: "buy-\(r.id)", purchaseID: purchase, date: r.timestamp, kind: "buy", grams: r.grams, cost: r.totalPurchaseCost, fees: r.extraFee + r.laborFee, proceeds: 0, title: title))
            }
            if r.disposition != "holding", let date = r.disposedAt, filter.kind == "all" || filter.kind == r.disposition {
                result.append(.init(id: "dispose-\(r.id)", purchaseID: purchase, date: date, kind: r.disposition, grams: r.grams, cost: r.totalPurchaseCost, fees: r.extraFee + r.laborFee, proceeds: r.disposalAmount, title: title))
            }
        }
        return result.sorted { $0.date > $1.date }
    }
    static func select(_ events: [HoldingCalendarEvent], period: HoldingCalendarPeriod, date: Date, calendar: Calendar = .current) -> [HoldingCalendarEvent] {
        guard period != .all else { return events }
        let component: Calendar.Component = period == .day ? .day : period == .month ? .month : .year
        guard let interval = calendar.dateInterval(of: component, for: date) else { return [] }
        return events.filter { $0.date >= interval.start && $0.date < interval.end }
    }
    static func cumulativeProfit(_ dailyValues: [Double?]) -> [Double] {
        var total = 0.0
        return dailyValues.compactMap { value in
            guard let value, value.isFinite else { return nil }
            total += value
            return total
        }
    }
    /// The monthly tab uses Monday as its first column, including six-week months.
    static func monthGrid(_ date: Date, calendar: Calendar = .current) -> (offset: Int, days: [Date]) {
        guard let month = calendar.dateInterval(of: .month, for: date) else { return (0, []) }
        let offset = (calendar.component(.weekday, from: month.start) + 5) % 7
        return (offset, days(in: date, calendar: calendar).filter(month.contains))
    }
    static func days(in date: Date, calendar: Calendar = .current) -> [Date] {
        guard let month = calendar.dateInterval(of: .month, for: date)?.start,
              let start = calendar.date(byAdding: .day, value: 1 - calendar.component(.weekday, from: month), to: month) else { return [] }
        return (0..<42).compactMap { offset in
            calendar.date(byAdding: .day, value: offset, to: start).flatMap { calendar.date(bySettingHour: 12, minute: 0, second: 0, of: $0) }
        }
    }
    static func stats(_ events: [HoldingCalendarEvent], quote: Double?) -> HoldingCalendarSummary {
        .init(purchases: categoryStats(events, kind: "buy", quote: quote),
              sales: categoryStats(events, kind: "sold", quote: quote),
              gifts: categoryStats(events, kind: "gift", quote: quote))
    }
    private static func categoryStats(_ events: [HoldingCalendarEvent], kind: String, quote: Double?) -> HoldingCalendarCategorySummary {
        let matching = events.filter { $0.kind == kind }
        let grams = matching.reduce(0) { $0 + $1.grams }
        let cost = matching.reduce(0) { $0 + $1.cost }
        let fees = matching.reduce(0) { $0 + $1.fees }
        let proceeds = matching.reduce(0) { $0 + $1.proceeds }
        let value = quote.flatMap { $0.isFinite && $0 > 0 && grams > 0 ? grams * $0 : nil }
        // 卖出收益按实际收入计算，不受当前金价影响；赠送不计算投资收益。
        let profit: Double? = matching.isEmpty || kind == "gift" ? nil : kind == "sold" ? proceeds - cost : value.map { $0 - cost }
        let percent = profit.flatMap { cost > 0 ? $0 / cost * 100 : nil }
        return .init(count: kind == "buy" ? Set(matching.map(\.purchaseID)).count : matching.count,
                     grams: grams, fees: fees, cost: cost, average: grams > 0 ? (cost - fees) / grams : 0,
                     proceeds: proceeds, saleAverage: grams > 0 ? proceeds / grams : 0,
                     value: value, profit: profit, profitPercent: percent)
    }
    static func lunar(_ date: Date) -> String {
        guard AppLanguage.resolvedLanguageCode == AppLanguage.zhHans.rawValue else { return "" }
        let calendar = Calendar(identifier: .chinese)
        let day = calendar.component(.day, from: date)
        if day == 1 {
            let months = ["正月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "冬月", "腊月"]
            return (calendar.dateComponents([.isLeapMonth], from: date).isLeapMonth == true ? "闰" : "") + months[calendar.component(.month, from: date) - 1]
        }
        let digits = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"]
        if day <= 10 { return "初" + digits[day - 1] }
        if day < 20 { return "十" + digits[day - 11] }
        if day == 20 { return "二十" }
        if day < 30 { return "廿" + digits[day - 21] }
        return "三十"
    }
}
