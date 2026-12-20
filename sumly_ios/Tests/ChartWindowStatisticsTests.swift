import Foundation
import Testing
@testable import Sumly

@Test func visibleStatisticsUseChronologicalEndpointsAndActualExtrema() {
    let date = Date(timeIntervalSince1970: 1_800_000_000)
    let points = [100.0, 140, 80, 110].enumerated().map {
        MarketChartPoint(date: date.addingTimeInterval(Double($0.offset) * 86400), price: $0.element)
    }
    let stats = ChartWindowStatistics(points: points.reversed())
    #expect(stats.change == 10)
    #expect(abs(stats.percent! - 10) < 0.000001)
    #expect(stats.high?.price == 140)
    #expect(stats.low?.price == 80)
    let slice = ChartWindowStatistics(points: Array(points[1...2]))
    #expect(slice.change == -60)
    #expect(abs(slice.percent! + 42.857142857) < 0.000001)
}

@Test func visibleStatisticsHandleEmptySingleFlatAndInvalidPrices() {
    let date = Date.now
    #expect(ChartWindowStatistics(points: []).high == nil)
    let single = ChartWindowStatistics(points: [MarketChartPoint(date: date, price: 123)])
    #expect(single.change == nil)
    #expect(single.high == single.low)
    let flat = ChartWindowStatistics(points: [MarketChartPoint(date: date, price: 123), MarketChartPoint(date: date.addingTimeInterval(1), price: 123)])
    #expect(flat.change == 0)
    #expect(flat.percent == 0)
    let invalid = ChartWindowStatistics(points: [MarketChartPoint(date: date, price: .nan), MarketChartPoint(date: date, price: -1)])
    #expect(invalid.low == nil)
}

@Test func extremeLabelsStaySeparatedWhenPricesClusterNearPlotEdges() {
    for y in [0.0, 1, 100, 199, 200] {
        let high = ChartExtremaLabelLayout.y(point: y, other: y, height: 200, above: true)
        let low = ChartExtremaLabelLayout.y(point: y, other: y, height: 200, above: false)
        #expect(high >= 21)
        #expect(low <= 179)
        #expect(low - high >= 46)
    }
}

@Test func pointerExtremaLabelsPointTowardPeakAndStayInsidePlot() {
    let leftPeak = ChartExtremaLabelLayout.pointer(
        x: 40, y: 12, priceText: "820.00", width: 320, height: 200, above: true
    )
    #expect(leftPeak.side == .trailingOfPoint)
    #expect(leftPeak.text == "←820.00")
    #expect(leftPeak.centerX > 40)

    let rightLow = ChartExtremaLabelLayout.pointer(
        x: 295, y: 188, priceText: "736.51", width: 320, height: 200, above: false
    )
    #expect(rightLow.side == .leadingOfPoint)
    #expect(rightLow.text == "736.51→")
    #expect(rightLow.centerX < 295)

    // 紧挨一起的高低点自动纵向错开，避免重叠。
    let clusteredHigh = ChartExtremaLabelLayout.pointer(
        x: 120, y: 100, priceText: "700.00", width: 320, height: 200, above: true, otherX: 122, otherY: 102
    )
    let clusteredLow = ChartExtremaLabelLayout.pointer(
        x: 122, y: 102, priceText: "699.50", width: 320, height: 200, above: false, otherX: 120, otherY: 100
    )
    #expect(clusteredLow.centerY - clusteredHigh.centerY >= 16)

    // 右侧紧挨买入红点时自动翻转至左侧避让。
    let flipped = ChartExtremaLabelLayout.pointer(
        x: 120, y: 50, priceText: "800.00", width: 320, height: 200, above: true,
        avoidPoints: [(x: 145, y: 50)]
    )
    #expect(flipped.side == .leadingOfPoint)
    #expect(flipped.text == "800.00→")
}
