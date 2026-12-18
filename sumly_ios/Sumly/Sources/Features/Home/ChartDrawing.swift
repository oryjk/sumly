import SwiftUI

struct DrawingAnchor: Codable, Equatable {
    var date: Date
    var price: Double
}

struct ChartDrawing: Codable, Identifiable, Equatable {
    var id = UUID()
    var start: DrawingAnchor
    var end: DrawingAnchor? // nil denotes an infinite horizontal line
}

struct DrawingProjection {
    let dates: ClosedRange<Date>
    let prices: ClosedRange<Double>
    let scale: ChartPriceScale
    let size: CGSize

    func point(_ anchor: DrawingAnchor) -> CGPoint {
        let fraction = anchor.date.timeIntervalSince(dates.lowerBound) / max(1, dates.upperBound.timeIntervalSince(dates.lowerBound))
        let value = scale.value(anchor.price) ?? prices.lowerBound
        return CGPoint(x: fraction * size.width,
                       y: (prices.upperBound - value) / (prices.upperBound - prices.lowerBound) * size.height)
    }

    func anchor(_ point: CGPoint) -> DrawingAnchor {
        let date = dates.lowerBound.addingTimeInterval(point.x / max(1, size.width) * dates.upperBound.timeIntervalSince(dates.lowerBound))
        let scaled = prices.upperBound - point.y / max(1, size.height) * (prices.upperBound - prices.lowerBound)
        return DrawingAnchor(date: date, price: scale == .linear ? max(0.01, scaled) : pow(10, scaled))
    }

    func hit(_ line: ChartDrawing, at position: CGPoint) -> DrawingEditor.Part? {
        let a = point(line.start)
        guard let end = line.end else { return abs(a.y - position.y) < 16 ? .body : nil }
        let b = point(end)
        if hypot(position.x-a.x, position.y-a.y) < 18 { return .start }
        if hypot(position.x-b.x, position.y-b.y) < 18 { return .end }
        let dx = b.x-a.x, dy = b.y-a.y
        let dot = (position.x-a.x)*dx + (position.y-a.y)*dy
        let t = min(1, max(0, dot / max(1, dx*dx + dy*dy)))
        return hypot(position.x-a.x-t*dx, position.y-a.y-t*dy) < 12 ? .body : nil
    }
}

@MainActor @Observable
final class DrawingEditor {
    enum Tool { case inspect, edit, trend, horizontal }
    enum Part { case start, end, body }
    var tool: Tool = .inspect
    var selected: UUID?
    var first: DrawingAnchor?
    var preview: ChartDrawing?
    private(set) var lines: [ChartDrawing] = []
    private var history: [[ChartDrawing]] = []
    private var drag: (ChartDrawing, Part)?
    private var key = ""
    private let defaults: UserDefaults
    var canUndo: Bool { first != nil || !history.isEmpty }

    init(defaults: UserDefaults = .standard) { self.defaults = defaults }

    func activate(_ basis: GoldMarketBasis) {
        choose(.inspect)
        let next = "chart.drawings.v1." + basis.rawValue
        guard next != key else { return }
        key = next
        history = []
        lines = defaults.data(forKey: key).flatMap { try? JSONDecoder().decode([ChartDrawing].self, from: $0) } ?? []
    }

    func choose(_ next: Tool) {
        tool = next
        selected = nil
        first = nil
        drag = nil
        preview = nil
    }

    private func save(_ new: [ChartDrawing], record: Bool = true) {
        guard new != lines else { return }
        if record {
            history.append(lines)
            if history.count > 30 { history.removeFirst() }
        }
        lines = new
        if !key.isEmpty, let data = try? JSONEncoder().encode(lines) { defaults.set(data, forKey: key) }
    }

    func undo() {
        let pending = first != nil
        choose(.edit)
        if !pending, let last = history.popLast() { save(last, record: false) }
    }

    func deleteSelected() {
        guard let selected else { return }
        save(lines.filter { $0.id != selected })
        choose(.edit)
    }

    func update(start: CGPoint, current: CGPoint, in plot: DrawingProjection, finished: Bool) {
        let here = CGPoint(x: min(plot.size.width, max(0, current.x)), y: min(plot.size.height, max(0, current.y)))
        let anchor = plot.anchor(here)
        switch tool {
        case .inspect: return
        case .horizontal:
            preview = ChartDrawing(start: anchor)
        case .trend:
            let origin = first ?? plot.anchor(start)
            let a = plot.point(origin)
            if hypot(a.x-here.x, a.y-here.y) < 6 {
                if finished { first = origin }
                preview = nil
                return
            }
            preview = ChartDrawing(start: origin, end: anchor)
        case .edit:
            if drag == nil {
                for line in lines.reversed() {
                    if let part = plot.hit(line, at: start) {
                        drag = (line, part)
                        break
                    }
                }
            }
            guard let (line, part) = drag else { selected = nil; return }
            selected = line.id
            if hypot(here.x-start.x, here.y-start.y) < 2 {
                preview = nil
                if finished { drag = nil }
                return
            }
            var changed = line
            switch part {
            case .start: changed.start = anchor
            case .end: changed.end = anchor
            case .body:
                func moved(_ a: DrawingAnchor) -> DrawingAnchor {
                    let p = plot.point(a)
                    return plot.anchor(CGPoint(x: p.x + here.x - start.x, y: p.y + here.y - start.y))
                }
                changed.start = moved(line.start)
                changed.end = line.end.map(moved)
            }
            preview = changed
        }
        if finished, let preview {
            if tool == .edit {
                save(lines.map { $0.id == preview.id ? preview : $0 })
            } else {
                save(lines + [preview])
            }
            choose(.edit)
            selected = preview.id
        }
    }
}

struct DrawingLayer: View {
    let editor: DrawingEditor
    let plot: DrawingProjection

    var body: some View {
        let active = editor.tool != .inspect
        let displayed = editor.lines.filter { $0.id != editor.preview?.id } + [editor.preview].compactMap { $0 }
        let selection = editor.preview?.id ?? editor.selected
        let first = editor.first
        Canvas { context, size in
            func handle(_ p: CGPoint) {
                let dot = Path(ellipseIn: CGRect(x: p.x-5, y: p.y-5, width: 10, height: 10))
                context.fill(dot, with: .color(GoldTheme.card))
                context.stroke(dot, with: .color(GoldTheme.goldSoft), lineWidth: 2)
            }
            for line in displayed {
                let start = plot.point(line.start)
                let a = line.end == nil ? CGPoint(x: 0, y: start.y) : start
                let b = line.end.map(plot.point) ?? CGPoint(x: size.width, y: start.y)
                var path = Path()
                path.move(to: a)
                path.addLine(to: b)
                let selected = selection == line.id
                context.stroke(path, with: .color(selected ? GoldTheme.goldSoft : GoldTheme.tempCool),
                               style: StrokeStyle(lineWidth: selected ? 2 : 1.6, dash: line.end == nil ? [6, 3] : []))
                if line.end == nil {
                    context.draw(Text(line.start.price.moneyText).font(.caption2.bold()).foregroundColor(GoldTheme.tempCool),
                                 at: CGPoint(x: size.width-3, y: max(10, a.y-9)), anchor: .trailing)
                }
                if selected {
                    if line.end != nil { handle(a); handle(b) }
                    else { handle(CGPoint(x: size.width / 2, y: a.y)) }
                }
            }
            if let first { handle(plot.point(first)) }
        }
        .clipped()
        .contentShape(Rectangle())
        .gesture(DragGesture(minimumDistance: 0)
            .onChanged { editor.update(start: $0.startLocation, current: $0.location, in: plot, finished: false) }
            .onEnded { editor.update(start: $0.startLocation, current: $0.location, in: plot, finished: true) })
        .allowsHitTesting(active)
        .accessibilityIdentifier("chart.drawings")
    }
}
