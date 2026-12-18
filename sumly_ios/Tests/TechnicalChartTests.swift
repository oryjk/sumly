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
