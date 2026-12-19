import SwiftUI

enum TechnicalKind: String, Codable, CaseIterable, Identifiable {
    case ma = "MA", boll = "BOLL", macd = "MACD", rsi = "RSI", kdj = "KDJ"
    var id: String { rawValue }
    var overlay: Bool { self == .ma || self == .boll }
    var names: [String] {
        switch self {
        case .ma: ["MA5","MA10","MA20"]
        case .boll: ["UP","MID","LOW"]
        case .macd: ["DIF","DEA","MACD"]
        case .rsi: ["RSI14"]
        case .kdj: ["K","D","J"]
        }
    }
    var title: String {
        switch self {
        case .ma: L10n.tr("均线") + "  5 / 10 / 20"
        case .boll: L10n.tr("布林带") + "  20 / 2"
        case .macd: L10n.tr("平滑异同均线") + "  12 / 26 / 9"
        case .rsi: L10n.tr("相对强弱指标") + "  14"
        case .kdj: L10n.tr("随机指标") + "  9 / 3 / 3"
        }
    }
}

struct TechnicalSelection: Equatable, Codable {
    var main: TechnicalKind?
    var panels: [TechnicalKind] = []
    var count: Int { panels.count + (main == nil ? 0 : 1) }
    mutating func toggle(_ item: TechnicalKind) {
        if item.overlay { main = main == item ? nil : item }
        else if panels.contains(item) { panels.removeAll { $0 == item } }
        else if panels.count < 2 { panels.append(item) }
    }
}

struct TechnicalSeries: Decodable, Sendable {
    let instrument: String
    let points: [Point]
    struct Point: Decodable, Sendable {
        let date: String
        let ma5, ma10, ma20, rsi: Double?
        let boll, macd, kdj: [Double]?
        func values(_ kind: TechnicalKind, factor: Double) -> [Double?] {
            switch kind {
            case .ma: return [ma5,ma10,ma20].map { $0.map { $0 * factor } }
            case .rsi: return [rsi]
            default:
                let triple = kind == .boll ? boll : (kind == .macd ? macd : kdj)
                guard let triple, triple.count == 3 else { return [nil,nil,nil] }
                // Use the same display unit conversion as the historical price curve.
                return triple.map { kind == .kdj ? $0 : $0 * factor }
            }
        }
    }
}

struct TechnicalRequest: Equatable {
    let basis: GoldMarketBasis
    let limit: Int
    let last: Date?
    var retry = 0
    var instrument: String { basis.instrumentID ?? "xauusd" }
}

@MainActor @Observable
final class TechnicalChartState {
    static let key = "market.technical.selection.v1"
    let editor = DrawingEditor()
    var selection = UserDefaults.standard.data(forKey: key).flatMap { try? JSONDecoder().decode(TechnicalSelection.self, from: $0) } ?? TechnicalSelection()
    var showSettings = false
    var retry = 0
    private(set) var failed = false
    private(set) var loading = false
    private(set) var request: TechnicalRequest?
    private(set) var values: [Date: TechnicalSeries.Point] = [:]
    func apply(_ choice: TechnicalSelection) {
        selection = choice
        if let data = try? JSONEncoder().encode(choice) { UserDefaults.standard.set(data, forKey: Self.key) }
    }
    func load(_ next: TechnicalRequest?, service: BackendGoldPriceService = BackendGoldPriceService()) async {
        failed = false
        loading = false
        request = next
        values = [:]
        guard let next else { return }
        loading = true
        defer { if !Task.isCancelled { loading = false } }
        do {
            let result = try await service.fetchTechnicals(next)
            guard !Task.isCancelled, next == request else { return }
            guard result.instrument == next.instrument else { throw BackendGoldPriceService.ServiceError.malformedPayload }
            var mapped: [Date: TechnicalSeries.Point] = [:]
            for point in result.points {
                if let date = GoldDailyPrice.parseDay(point.date) { mapped[ChartViewport.noon(date)] = point }
            }
            values = mapped
        } catch {
            if !Task.isCancelled && request == next { failed = true }
        }
    }
}

struct TechnicalPicker: View {
    @State var draft: TechnicalSelection
    let apply: (TechnicalSelection) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var guideArticle: GoldKnowledgeArticle?

    var body: some View {
        NavigationStack {
            List {
                Section(L10n.tr("主图叠加 · 单选")) { options([.ma,.boll]) }
                Section(L10n.tr("副图指标 · 最多两个")) { options([.macd,.rsi,.kdj]) }
                Text(L10n.tr("按已收盘日线计算，切换区间不改变指标周期。"))
                    .font(.caption).foregroundStyle(GoldTheme.textSecondary).listRowBackground(Color.clear)
            }
            .scrollContentBackground(.hidden)
            .background(GoldTheme.background)
            .navigationTitle(L10n.tr("技术指标"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(L10n.tr("全部关闭")) { draft = TechnicalSelection() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(L10n.tr("完成")) { apply(draft); dismiss() }
                }
            }
        }
        .tint(GoldTheme.gold)
        .preferredColorScheme(.dark)
        .presentationDetents([.fraction(0.74),.large])
        .presentationDragIndicator(.visible)
        .sheet(item: $guideArticle) { article in
            GoldKnowledgeSheet(article: article)
        }
    }

    private func options(_ choices: [TechnicalKind]) -> some View {
        ForEach(choices) { item in
            let on = draft.main == item || draft.panels.contains(item)
            let disabled = !item.overlay && !on && draft.panels.count >= 2
            HStack(spacing: 8) {
                Button { draft.toggle(item) } label: {
                    HStack {
                        Text(item.rawValue).bold().frame(width: 56, alignment: .leading)
                        Text(item.title).font(.caption).foregroundStyle(GoldTheme.textSecondary)
                        Spacer()
                        Image(systemName: on ? "checkmark.circle.fill" : "circle")
                            .foregroundStyle(on ? GoldTheme.gold : GoldTheme.textFaint)
                    }
                    .foregroundStyle(GoldTheme.text)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .disabled(disabled).opacity(disabled ? 0.45 : 1)
                .accessibilityIdentifier("technical." + item.rawValue)

                Button {
                    guideArticle = GoldKnowledgeCatalog.article(for: item)
                } label: {
                    Image(systemName: "questionmark.circle")
                        .font(.subheadline)
                        .foregroundStyle(GoldTheme.textSecondary)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(L10n.fmt("了解 %@", item.rawValue))
                .accessibilityIdentifier("technical.guide." + item.rawValue)
            }
            .listRowBackground(GoldTheme.card)
        }
    }
}

struct TechnicalTools: View {
    @Bindable var state: TechnicalChartState
    let model: MarketHomeViewModel
    @State private var guideArticle: GoldKnowledgeArticle?
    private var editor: DrawingEditor { state.editor }

    private var activeGuideKind: TechnicalKind? {
        state.selection.panels.first ?? state.selection.main
    }

    var body: some View {
        HStack(spacing: 12) {
            if editor.tool == .inspect {
                Button { state.showSettings = true } label: {
                    Label(L10n.tr("指标") + (state.selection.count > 0 ? " · \(state.selection.count)" : ""), systemImage: "slider.horizontal.3")
                }.accessibilityIdentifier("technical.choose")
                Button { model.selectedDate = nil; editor.choose(.trend) } label: {
                    Label(L10n.tr("画线"), systemImage: "pencil.tip")
                }.accessibilityIdentifier("drawing.begin")
                Spacer()
                if state.loading { ProgressView().controlSize(.small) }
                if state.failed {
                    Button(L10n.tr("重试")) { state.retry += 1 }
                }
                if state.selection.count > 0 {
                    Text(L10n.tr("日线收盘")).foregroundStyle(GoldTheme.textSecondary)
                    if let kind = activeGuideKind {
                        Button {
                            guideArticle = GoldKnowledgeCatalog.article(for: kind)
                        } label: {
                            Image(systemName: "questionmark.circle")
                        }
                        .buttonStyle(.plain)
                        .foregroundStyle(GoldTheme.textSecondary)
                        .accessibilityLabel(L10n.fmt("了解 %@", kind.rawValue))
                        .accessibilityIdentifier("technical.toolbar.guide")
                    }
                }
            } else {
                tool(.edit, "hand.point.up.left", L10n.tr("编辑"))
                tool(.trend, "line.diagonal", L10n.tr("趋势线"))
                tool(.horizontal, "minus", L10n.tr("水平线"))
                Spacer()
                Button { editor.undo() } label: { Image(systemName: "arrow.uturn.backward") }
                    .disabled(!editor.canUndo).accessibilityLabel(L10n.tr("撤销"))
                Button { editor.deleteSelected() } label: { Image(systemName: "trash") }
                    .disabled(editor.selected == nil).accessibilityLabel(L10n.tr("删除"))
                Button(L10n.tr("完成")) { editor.choose(.inspect) }
            }
        }
        .font(.caption.weight(.semibold))
        .buttonStyle(.bordered).tint(GoldTheme.gold)
        .controlSize(.small)
        .sheet(isPresented: $state.showSettings) {
            TechnicalPicker(draft: state.selection, apply: state.apply)
        }
        .sheet(item: $guideArticle) { article in
            GoldKnowledgeSheet(article: article)
        }
    }

    private func tool(_ tool: DrawingEditor.Tool, _ icon: String, _ title: String) -> some View {
        Button { editor.choose(tool) } label: {
            Image(systemName: icon).frame(minWidth: 16, minHeight: 16)
                .foregroundStyle(editor.tool == tool ? GoldTheme.gold : GoldTheme.textSecondary)
        }
        .accessibilityLabel(title)
    }
}

struct IndicatorPlot {
    let kind: TechnicalKind
    let rows: [(Date, [Double?])]
    let dates: ClosedRange<Date>
    let cursor: Date?
    static let colors = [GoldTheme.chartSecondary, GoldTheme.chartTertiary, GoldTheme.tempCool]
    var prices: [Double] { rows.flatMap { $0.1.compactMap { $0 } } }
    var legend: some View {
        let selected = cursor.flatMap { date in rows.first { $0.0 == date } }
        let values = (cursor == nil ? rows.last { dates.contains($0.0) } : selected)?.1
        return HStack(spacing: 8) {
            if !kind.overlay && kind != .rsi { Text(kind.rawValue).bold().foregroundStyle(GoldTheme.text) }
            ForEach(kind.names.indices, id: \.self) { j in
                let v = values?[j]
                Text(kind.names[j] + " " + (v?.moneyText ?? "—"))
                    .foregroundStyle(kind == .macd && j == 2 ? ((v ?? 0) >= 0 ? GoldTheme.up : GoldTheme.down) : Self.colors[j])
            }
        }
        .font(.system(size: 11, weight: .medium, design: .rounded))
        .monospacedDigit().lineLimit(1).minimumScaleFactor(0.7)
    }

    func canvas(priceDomain: ClosedRange<Double>? = nil, scale: ChartPriceScale = .linear) -> some View {
        let values = priceDomain == nil ? prices : []
        let minValue = min(values.min() ?? 0, 0)
        let maxValue = max(values.max() ?? 0, kind == .macd ? 0 : 100)
        let bounds = priceDomain ?? minValue...max(minValue + 0.0001, maxValue)
        return Canvas { context, size in
            func x(_ date: Date) -> CGFloat {
                size.width * date.timeIntervalSince(dates.lowerBound) / max(1, dates.upperBound.timeIntervalSince(dates.lowerBound))
            }
            func y(_ v: Double) -> CGFloat {
                let raw = priceDomain == nil ? v : (scale.value(v) ?? bounds.lowerBound)
                return size.height * (bounds.upperBound-raw) / (bounds.upperBound-bounds.lowerBound)
            }
            if !kind.overlay {
                for level in (kind == .macd ? [0.0] : (kind == .kdj ? [20.0,80] : [30.0,70])) {
                    var path = Path()
                    path.move(to: CGPoint(x: 0, y: y(level)))
                    path.addLine(to: CGPoint(x: size.width, y: y(level)))
                    context.stroke(path, with: .color(GoldTheme.textFaint.opacity(0.55)), style: StrokeStyle(lineWidth: 0.6, dash: [3,3]))
                }
                if let cursor {
                    var path = Path()
                    path.move(to: CGPoint(x: x(cursor), y: 0))
                    path.addLine(to: CGPoint(x: x(cursor), y: size.height))
                    context.stroke(path, with: .color(GoldTheme.goldSoft), lineWidth: 0.7)
                }
            }
            if kind == .macd {
                for (date, row) in rows {
                    guard let v = row[2] else { continue }
                    var bar = Path()
                    bar.move(to: CGPoint(x: x(date), y: y(0)))
                    bar.addLine(to: CGPoint(x: x(date), y: y(v)))
                    context.stroke(bar, with: .color(v >= 0 ? GoldTheme.up : GoldTheme.down),
                                   lineWidth: min(4, max(0.6, size.width / CGFloat(max(1, rows.count)) * 0.52)))
                }
            }
            for j in 0..<(kind == .macd ? 2 : kind.names.count) {
                var path = Path()
                var connected = false
                for (date, row) in rows {
                    guard let value = row[j] else { connected = false; continue }
                    let p = CGPoint(x: x(date), y: y(value))
                    if connected { path.addLine(to: p) } else { path.move(to: p) }
                    connected = true
                    if date == cursor {
                        context.fill(Path(ellipseIn: CGRect(x: p.x-3, y: p.y-3, width: 6, height: 6)), with: .color(Self.colors[j]))
                    }
                }
                context.stroke(path, with: .color(Self.colors[j]), lineWidth: 1.35)
            }
        }.clipped().allowsHitTesting(false)
    }
}
