import Foundation

/// Actual observations in the viewport, independent of the chart's price scale.
struct ChartWindowStatistics: Equatable {
    private(set) var first: MarketChartPoint?
    private(set) var last: MarketChartPoint?
    private(set) var high: MarketChartPoint?
    private(set) var low: MarketChartPoint?
    private(set) var change: Double?
    private(set) var percent: Double?

    init(points: some Sequence<MarketChartPoint>) {
        var count = 0
        for point in points where point.price.isFinite && point.price > 0 {
            count += 1
            if first == nil || point.date < first!.date { first = point }
            if last == nil || point.date > last!.date { last = point }
            if high == nil || point.price > high!.price || (point.price == high!.price && point.date < high!.date) { high = point }
            if low == nil || point.price < low!.price || (point.price == low!.price && point.date < low!.date) { low = point }
        }
        if count >= 2, let first, let last {
            let amount = last.price - first.price
            let percentage = amount / first.price * 100
            if amount.isFinite && percentage.isFinite { change = amount; percent = percentage }
        }
    }
}

/// Keep chart extrema indicators inside the plot and apart, even near a clipped edge.
enum ChartExtremaLabelLayout {
    enum PointerSide: Equatable, Sendable {
        /// 标签在极值点右侧，左向箭头指向极值点：`←820.00`
        case trailingOfPoint
        /// 标签在极值点左侧，右向箭头指向极值点：`820.00→`
        case leadingOfPoint
    }

    struct PointerPlacement: Equatable, Sendable {
        let side: PointerSide
        let centerX: Double
        let centerY: Double
        let text: String
    }

    static func y(point: Double, other: Double?, height: Double, above: Bool) -> Double {
        func clamp(_ value: Double) -> Double { min(max(value, 21), max(21, height - 21)) }
        var position = clamp(point + (above ? -30 : 30))
        if let other {
            let otherPosition = clamp(other + (above ? 30 : -30))
            position = above ? min(position, otherPosition - 46) : max(position, otherPosition + 46)
        }
        return clamp(position)
    }

    /// 计算极简「箭头 + 价格」微标的落点与朝向（无底色卡片，紧贴极值点不遮挡曲线）。
    static func pointer(
        x: Double,
        y: Double,
        priceText: String,
        width: Double,
        height: Double,
        above: Bool,
        otherX: Double? = nil,
        otherY: Double? = nil,
        minYInset: Double = 8,
        maxYInset: Double = 8,
        avoidPoints: [(x: Double, y: Double)] = []
    ) -> PointerPlacement {
        let estimatedWidth = max(46.0, Double(priceText.count + 1) * 7.0 + 4.0)
        let halfWidth = estimatedWidth / 2.0
        let gap = 4.0
        let edgePad = 3.0

        func clampedY(_ raw: Double) -> Double {
            let top = minYInset
            let bottom = max(top, height - maxYInset)
            return min(max(raw, top), bottom)
        }

        var centerY = clampedY(y)
        if let otherY {
            let closeHorizontally = otherX.map { abs(x - $0) < estimatedWidth + 14 } ?? true
            if closeHorizontally, abs(centerY - clampedY(otherY)) < 16 {
                centerY = clampedY(above ? min(centerY, clampedY(otherY) - 16) : max(centerY, clampedY(otherY) + 16))
            }
        }

        let trailingCenterX = x + gap + halfWidth
        let leadingCenterX = x - gap - halfWidth
        let fitsTrailing = trailingCenterX + halfWidth <= width - edgePad
        let fitsLeading = leadingCenterX - halfWidth >= edgePad

        func hitsAvoid(_ cx: Double) -> Bool {
            avoidPoints.contains { pt in
                abs(pt.x - cx) <= halfWidth + 8 && abs(pt.y - centerY) <= 12
            }
        }

        let preferTrailing = x <= width * 0.5
        let side: PointerSide
        if preferTrailing {
            if fitsTrailing && (!hitsAvoid(trailingCenterX) || !fitsLeading || hitsAvoid(leadingCenterX)) {
                side = .trailingOfPoint
            } else if fitsLeading {
                side = .leadingOfPoint
            } else {
                side = .trailingOfPoint
            }
        } else {
            if fitsLeading && (!hitsAvoid(leadingCenterX) || !fitsTrailing || hitsAvoid(trailingCenterX)) {
                side = .leadingOfPoint
            } else if fitsTrailing {
                side = .trailingOfPoint
            } else {
                side = .leadingOfPoint
            }
        }

        let rawCenterX = side == .trailingOfPoint ? trailingCenterX : leadingCenterX
        let centerX = min(max(rawCenterX, edgePad + halfWidth), max(edgePad + halfWidth, width - edgePad - halfWidth))
        let text = side == .trailingOfPoint ? "←\(priceText)" : "\(priceText)→"
        return PointerPlacement(side: side, centerX: centerX, centerY: centerY, text: text)
    }
}
