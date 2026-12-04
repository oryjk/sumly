import Foundation
import UniformTypeIdentifiers
import SwiftUI

/// 单条持仓的纯值 CSV 导出行模型（与 SwiftData 解耦，便于单元测试）。
struct HoldingsCSVRow: Equatable, Sendable {
    let bookName: String
    let assetType: String
    let disposition: String
    let brand: String
    let holder: String
    let grams: Double
    let purityPercent: Double
    let unitPriceCNY: Double
    let laborFeeCNY: Double
    let extraFeeCNY: Double
    let totalCostCNY: Double
    let purchaseDate: Date
    let channel: String
    let recoveryDeductionCNY: Double
    let recoveryDiscountPercent: Double
    let recoveryFixedFeeCNY: Double
    let disposedAt: Date?
    let disposalAmountCNY: Double
    let note: String
}

extension HoldingsCSVRow {
    @MainActor init(record: HoldingRecord) {
        self.bookName = HoldingRecord.localizedBookName(record.bookName)
        self.assetType = GoldAssetType(rawValue: record.assetType)?.displayName ?? record.assetType
        self.disposition = record.disposition
        self.brand = record.brand
        self.holder = record.holdingHolder?.displayName ?? ""
        self.grams = record.grams
        self.purityPercent = record.purity * 100.0
        self.unitPriceCNY = record.unitPriceCNY
        self.laborFeeCNY = record.laborFee
        self.extraFeeCNY = record.extraFee
        self.totalCostCNY = record.totalPurchaseCost
        self.purchaseDate = record.timestamp
        self.channel = record.purchaseChannel
        self.recoveryDeductionCNY = record.recoveryDeduction
        self.recoveryDiscountPercent = record.recoveryDiscount * 100.0
        self.recoveryFixedFeeCNY = record.recoveryFixedFee
        self.disposedAt = record.disposedAt
        self.disposalAmountCNY = record.disposalAmount
        self.note = record.note
    }
}

/// 纯函数持仓 CSV 导出器：遵循 RFC 4180 转义，附带 UTF-8 BOM 兼容 Excel 打开中文。
enum HoldingsCSVExporter {
    static let utf8BOM = "\u{FEFF}"

    static let headers: [String] = [
        "账本",
        "形态",
        "状态",
        "品牌",
        "保管人",
        "克重(g)",
        "纯度(%)",
        "购入单价(元/克)",
        "工费(元)",
        "其他费用(元)",
        "总投入(元)",
        "购入时间",
        "购买渠道",
        "回收每克扣减(元/克)",
        "回收折价(%)",
        "回收固定费用(元)",
        "处置时间",
        "处置金额(元)",
        "备注"
    ]

    static func exportCSV(rows: [HoldingsCSVRow], timeZone: TimeZone = .current) -> String {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = timeZone
        formatter.dateFormat = "yyyy-MM-dd HH:mm"

        var lines: [String] = []
        lines.reserveCapacity(rows.count + 1)
        lines.append(headers.map(escapeField).joined(separator: ","))

        for row in rows {
            let statusLabel: String
            switch row.disposition {
            case "holding": statusLabel = "持有中"
            case "sold": statusLabel = "已卖出"
            case "gift": statusLabel = "已赠出"
            default: statusLabel = row.disposition
            }

            let fields: [String] = [
                row.bookName,
                row.assetType,
                statusLabel,
                row.brand,
                row.holder,
                formatNumber(row.grams, maxFractionDigits: 4),
                formatNumber(row.purityPercent, maxFractionDigits: 2),
                formatNumber(row.unitPriceCNY, maxFractionDigits: 2),
                formatNumber(row.laborFeeCNY, maxFractionDigits: 2),
                formatNumber(row.extraFeeCNY, maxFractionDigits: 2),
                formatNumber(row.totalCostCNY, maxFractionDigits: 2),
                formatter.string(from: row.purchaseDate),
                row.channel,
                formatNumber(row.recoveryDeductionCNY, maxFractionDigits: 2),
                formatNumber(row.recoveryDiscountPercent, maxFractionDigits: 2),
                formatNumber(row.recoveryFixedFeeCNY, maxFractionDigits: 2),
                row.disposedAt.map { formatter.string(from: $0) } ?? "",
                row.disposedAt != nil ? formatNumber(row.disposalAmountCNY, maxFractionDigits: 2) : "",
                row.note
            ]
            lines.append(fields.map(escapeField).joined(separator: ","))
        }

        return utf8BOM + lines.joined(separator: "\r\n") + "\r\n"
    }

    static func exportData(rows: [HoldingsCSVRow], timeZone: TimeZone = .current) -> Data {
        Data(exportCSV(rows: rows, timeZone: timeZone).utf8)
    }

    static func suggestedFilename(now: Date = .now, timeZone: TimeZone = .current) -> String {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = timeZone
        formatter.dateFormat = "yyyyMMdd"
        return "sumly-holdings-\(formatter.string(from: now)).csv"
    }

    /// RFC 4180 转义并对潜在公式注入前缀（= / + / - / @）做安全处理（纯数值除外）。
    static func escapeField(_ raw: String) -> String {
        var value = raw
        if let first = value.first, "=+-@".contains(first), Double(value) == nil {
            value = "'" + value
        }
        let needsQuotes = value.unicodeScalars.contains { scalar in
            scalar == "," || scalar == "\"" || scalar == "\n" || scalar == "\r"
        }
        if !needsQuotes { return value }
        return "\"" + value.replacingOccurrences(of: "\"", with: "\"\"") + "\""
    }

    static func formatNumber(_ value: Double, maxFractionDigits: Int) -> String {
        guard value.isFinite else { return "0" }
        let safe = abs(value) < 1e-9 ? 0 : value
        return safe.formatted(
            .number
                .grouping(.never)
                .precision(.fractionLength(0...maxFractionDigits))
                .locale(Locale(identifier: "en_US_POSIX"))
        )
    }
}

/// 供 SwiftUI `ShareLink` 分享或保存至「文件」的 CSV 传输体。
struct HoldingsCSVShareFile: Transferable, Sendable {
    let data: Data
    let filename: String

    static var transferRepresentation: some TransferRepresentation {
        DataRepresentation(exportedContentType: .commaSeparatedText) { item in
            item.data
        }
        .suggestedFileName { item in
            item.filename
        }
    }
}
