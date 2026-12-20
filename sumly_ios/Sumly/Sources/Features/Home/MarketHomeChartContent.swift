import SwiftUI
import Charts

/// One complete pricing basis, used by both the live and frozen outgoing layer.
struct MarketHomeChartContent: View {
    @Bindable var model: MarketHomeViewModel
    let availableHeight: CGFloat
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @Binding var showingHistorySources: Bool
    @Binding var showingDates: Bool
    var holdingOverlay: MarketHoldingOverlay? = nil
    var showHoldingOverlay: Bool = false
    var hideAmounts: Bool = false
    var highlightedMarkerID: Date? = nil
    var onToggleHoldingOverlay: (() -> Void)? = nil
    var onSelectPurchaseMarker: ((ChartHoldingMarkerResolver.ResolvedMarker) -> Void)? = nil
    @State private var markerTapFeedbackTrigger = 0

    @State private var technical = TechnicalChartState()

    private var technicalRequest: TechnicalRequest? {
        guard model.range != .realtime,
              let last = model.points.last, last.granularity == .daily else { return nil }
        // 未选指标时也做一次 `limit = 1` 的轻量请求：后端在截断前用全量日线计算 `regime`（不足 28 根时省略），
        // 用户无需先选 KDJ 即可看到当前是否处于箱体震荡。
        let limit = technical.selection.count > 0 ? min(10000, model.points.count + 7) : 1
        return TechnicalRequest(basis: model.basis, limit: limit, last: last.date, retry: technical.retry)
    }

    private var displayFactor: Double {
        TechnicalDisplayUnit.factor(basis: model.basis, usdCNY: model.quote?.usdCNY)
    }

    private func plot(_ kind: TechnicalKind, data: [MarketChartPoint], regime: MarketRegimePresentation? = nil) -> IndicatorPlot {
        let factor = model.basis == .international ? (model.quote?.usdCNY ?? 0) / 31.1034768 : 1
        let empty = [Double?](repeating: nil, count: kind.names.count)
        let rows = data.map { point in
            let source = point.granularity == .daily ? technical.values[point.date] : nil
            return (point.date, source?.values(kind, factor: factor) ?? empty)
        }
        return IndicatorPlot(kind: kind, rows: rows, dates: model.xDomain, cursor: model.selectedPoint?.date,
                             regimeBadge: regime?.oscillatorBadge(for: kind))
    }

    private static let quickRanges: [MarketRange] = [.realtime, .month, .quarter, .year, .fiveYears]

    private var quoteSnapshot: MarketQuoteSnapshot? {
        model.quoteSnapshot
    }

    var body: some View {
        let visibleData = model.visiblePoints
        let request = technicalRequest
        let ready = request != nil && technical.request == request && !technical.values.isEmpty && technical.selection.count > 0
        let factor = displayFactor
        let regime: MarketRegimePresentation? = technical.currentRegime(for: request).flatMap { MarketRegimePresentation(regime: $0) }
        let showsBox = technical.showRegimeBox && regime?.regime.state == .ranging
        let indicator = ready ? technical.selection.main.map { plot($0, data: visibleData) } : nil
        let panels = ready ? technical.selection.panels.map { plot($0, data: visibleData, regime: regime) } : []
        let baseDomain: ClosedRange<Double> = {
            guard showHoldingOverlay, let overlay = holdingOverlay, model.range != .realtime else {
                return model.priceScale.domain(visibleData.map(\.price))
            }
            return ChartHoldingMarkerResolver.expandedPriceDomain(
                curvePoints: visibleData,
                markers: overlay.markers,
                xDomain: model.xDomain,
                scale: model.priceScale
            )
        }()
        let overlayPrices = indicator?.prices ?? []
        let extra = overlayPrices.isEmpty ? baseDomain : model.priceScale.domain(overlayPrices)
        let combinedDomain = min(baseDomain.lowerBound, extra.lowerBound)...max(baseDomain.upperBound, extra.upperBound)
        let priceDomain: ClosedRange<Double> = {
            guard showsBox, let regime else { return combinedDomain }
            return regime.expandedPriceDomain(combinedDomain, xDomain: model.xDomain, scale: model.priceScale, factor: factor)
        }()
        let boxGeometry: MarketRegimeBoxGeometry? = showsBox
            ? regime?.boxOverlayGeometry(xDomain: model.xDomain, priceDomain: priceDomain, scale: model.priceScale, factor: factor)
            : nil
        let resolvedMarkers: [ChartHoldingMarkerResolver.ResolvedMarker] = {
            guard showHoldingOverlay, let overlay = holdingOverlay, model.range != .realtime else { return [] }
            return ChartHoldingMarkerResolver.resolve(
                markers: overlay.markers,
                curvePoints: visibleData,
                scale: model.priceScale,
                domain: priceDomain,
                xDomain: model.xDomain
            )
        }()
        let outOfViewportPurchaseCount: Int = {
            guard showHoldingOverlay, let overlay = holdingOverlay, model.range != .realtime else { return 0 }
            return ChartHoldingMarkerResolver.outOfViewportPurchaseCount(
                allMarkers: overlay.markers,
                resolvedMarkers: resolvedMarkers
            )
        }()
        MarketDashboardLayout(availableHeight: availableHeight, minimumChartHeight: panels.isEmpty ? 140 : 195) {
            quoteHeader
            chartControls
            VStack(alignment: .leading, spacing: 6) {
                if model.range != .realtime {
                    TechnicalTools(state: technical, model: model)
                    if let regime {
                        MarketRegimeBanner(
                            presentation: regime,
                            factor: factor,
                            showsBox: technical.showRegimeBox,
                            boxInViewport: boxGeometry != nil,
                            toggleBox: { technical.toggleRegimeBox() }
                        )
                    }
                    indicator?.legend
                    if ready { dailyReadout }
                }
                chartCaption
                HStack(spacing: 6) {
                    if model.range == .realtime, !model.canReset,
                       let ref = model.realtimeReferenceClose,
                       let latestPrice = model.windowPoints.last?.price {
                        let diff = latestPrice - ref
                        let pct = diff / ref * 100
                        let roundedDiff = (diff * 100).rounded() / 100
                        let roundedPct = (pct * 100).rounded() / 100
                        let diffText = (roundedDiff > 0 ? "+" : "") + String(format: "%.2f", roundedDiff == 0 ? 0 : roundedDiff)
                        let pctText = (roundedPct > 0 ? "+" : "") + String(format: "%.2f", roundedPct == 0 ? 0 : roundedPct)
                        Text(L10n.fmt("较昨收 %@ 元/克（%@%%）", diffText, pctText))
                            .font(.system(size: 13, weight: .semibold)).monospacedDigit()
                            .foregroundStyle(diff > 0 ? GoldTheme.up : diff < 0 ? GoldTheme.down : GoldTheme.textSecondary)
                            .fixedSize(horizontal: true, vertical: false)
                            .accessibilityIdentifier("chart.windowChange")
                    } else {
                        ChartWindowSummary(statistics: model.windowStatistics)
                    }
                    if showHoldingOverlay, let breakEven = holdingOverlay?.breakEvenPrice {
                        Text(L10n.fmt("· 保本 ¥%@", breakEven.moneyText))
                            .font(.system(size: 12, weight: .medium)).monospacedDigit()
                            .foregroundStyle(GoldTheme.goldSoft)
                            .lineLimit(1)
                    }
                    if showHoldingOverlay, !resolvedMarkers.isEmpty {
                        HStack(spacing: 4) {
                            Text("·")
                                .foregroundStyle(GoldTheme.textSecondary)
                            Circle()
                                .fill(GoldTheme.up)
                                .frame(width: 6, height: 6)
                            Text(L10n.tr("买入点"))
                                .foregroundStyle(GoldTheme.textSecondary)
                        }
                        .font(.system(size: 11, weight: .medium))
                        .lineLimit(1)
                        .accessibilityElement(children: .combine)
                        .accessibilityLabel(L10n.tr("红点代表历史买入成本"))
                    } else if showHoldingOverlay, model.range != .realtime, outOfViewportPurchaseCount > 0 {
                        Text(L10n.fmt("· 视口外有 %lld 笔买入", Int64(outOfViewportPurchaseCount)))
                            .font(.system(size: 11, weight: .medium))
                            .monospacedDigit()
                            .foregroundStyle(GoldTheme.textSecondary)
                            .lineLimit(1)
                            .accessibilityLabel(L10n.fmt("当前视口外有 %lld 笔历史买入记录", Int64(outOfViewportPurchaseCount)))
                    }
                }
                .minimumScaleFactor(0.82)
            }.frame(maxWidth: .infinity, alignment: .leading)

            if model.range == .realtime {
                realtimeIntradayChart
                    .accessibilityLabel(L10n.fmt("%@黄金价格走势图，当前区间%lld个行情点", rangeTitle(model.range), Int64(model.windowPoints.count)))
            } else if model.range.dateBounds() != nil {
                trendChart(data: visibleData, domain: priceDomain, indicator: indicator, boxGeometry: boxGeometry, resolvedMarkers: resolvedMarkers)
                    .accessibilityLabel(L10n.fmt("%@黄金价格走势图，当前区间%lld个行情点", rangeTitle(model.range), Int64(model.windowPoints.count)))
            } else {
                Text(L10n.tr("今年暂无已收盘数据，首个交易日收盘后更新"))
                    .font(.subheadline).foregroundStyle(GoldTheme.textSecondary)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            VStack(alignment: .leading, spacing: 8) {
                ForEach(panels, id: \.kind) { panel in
                    Divider()
                    panel.legend
                    panel.canvas().frame(height: 80)
                        .overlay {
                            ChartGestureSurface(begin: model.beginChartGesture, transform: model.transformChart,
                                                end: model.endChartGesture, select: model.selectChart, reset: model.resetViewport)
                        }
                }
                navigator
            }
        }
        .task(id: request) { await technical.load(request) }
        .onChange(of: model.basis, initial: true) { technical.editor.activate(model.basis) }
        .onChange(of: model.range) { technical.editor.choose(.inspect) }
        .sensoryFeedback(.selection, trigger: model.selectedPoint?.date)
        .sensoryFeedback(.selection, trigger: model.range)
        .sensoryFeedback(.selection, trigger: model.priceScale)
        .sensoryFeedback(.impact(weight: .light), trigger: markerTapFeedbackTrigger)
    }

    @ViewBuilder private var dailyReadout: some View {
        if let point = model.selectedPoint ?? model.windowPoints.last, point.granularity == .daily,
           let bar = model.daily.last(where: { $0.date == point.date }) {
            let factor = model.basis == .international ? (model.quote?.usdCNY ?? 0) / 31.1034768 : 1
            HStack(spacing: 8) {
                Text("O " + (bar.open * factor).moneyText)
                Text("H " + (bar.high * factor).moneyText)
                Text("L " + (bar.low * factor).moneyText)
                Text("C " + (bar.close * factor).moneyText)
            }
            .font(.caption2.monospacedDigit()).lineLimit(1).minimumScaleFactor(0.75)
            .foregroundStyle(GoldTheme.textSecondary)
        }
    }

    private var quoteHeader: some View {
        VStack(spacing: 4) {
            Text(L10n.tr("黄金价格"))
                .font(.caption.weight(.medium)).foregroundStyle(GoldTheme.goldSoft)
                .frame(maxWidth: .infinity)
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text(model.price.map { $0.formatted(.number.precision(.fractionLength(2)).grouping(.never)) } ?? "—")
                    .font(.system(size: 42, weight: .bold, design: .rounded))
                    .monospacedDigit()
                    .contentTransition(.numericText())
                    .animation(.easeOut(duration: 0.2), value: model.price)
                Text(L10n.tr("元/克")).font(.caption)
            }.foregroundStyle(GoldTheme.gold)
                .lineLimit(1).minimumScaleFactor(0.75)
                .padding(.horizontal, 44)
                .frame(maxWidth: .infinity)
                .accessibilityLabel(L10n.fmt("黄金价格，%@ 元每克", model.price.map { String(format: "%.2f", $0) } ?? L10n.tr("暂无报价")))
            if let snapshot = quoteSnapshot, let change = snapshot.changeCNY, let percent = snapshot.changePercent {
                let isUp = change >= 0
                let tintColor = change == 0 ? GoldTheme.textSecondary : (isUp ? GoldTheme.up : GoldTheme.down)
                HStack(spacing: 6) {
                    Text(L10n.fmt("今日 %@", change.signedMoneyText))
                    Text("(\(percent.signedMoneyText)%)")
                }
                .font(.system(size: 12, weight: .semibold, design: .rounded))
                .monospacedDigit()
                .foregroundStyle(tintColor)
                .padding(.horizontal, 10)
                .padding(.vertical, 3)
                .background(tintColor.opacity(0.12), in: GoldTheme.capsuleShape)
            }
            ZStack {
                if let message = model.message {
                    Button(message) { Task { await model.refresh() } }
                        .font(.caption).foregroundStyle(GoldTheme.textSecondary)
                        .lineLimit(dynamicTypeSize.isAccessibilitySize ? nil : 1).minimumScaleFactor(0.8)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }.frame(maxWidth: .infinity, minHeight: 18, maxHeight: dynamicTypeSize.isAccessibilitySize ? nil : 18)
        }
    }

    @ViewBuilder private var chartControls: some View {
        VStack(spacing: 8) {
            quickRangeBar
            if dynamicTypeSize.isAccessibilitySize {
                VStack(spacing: 8) {
                    rangeMenu
                        .padding(3)
                        .background(GoldTheme.card, in: GoldTheme.capsuleShape)
                        .overlay(GoldTheme.capsuleShape.strokeBorder(GoldTheme.cardStroke, lineWidth: 1))
                    HStack(spacing: 6) {
                        scalePicker
                        Spacer(minLength: 0)
                        holdingOverlayToggle
                        resetButton
                    }
                    .padding(3)
                    .background(GoldTheme.card, in: GoldTheme.capsuleShape)
                    .overlay(GoldTheme.capsuleShape.strokeBorder(GoldTheme.cardStroke, lineWidth: 1))
                }
            } else {
                HStack(spacing: 4) {
                    rangeMenu
                    Rectangle().fill(GoldTheme.cardStroke).frame(width: 1, height: 16)
                        .accessibilityHidden(true)
                    scalePicker
                    holdingOverlayToggle
                    resetButton
                }
                .padding(3)
                .background(GoldTheme.card, in: GoldTheme.capsuleShape)
                .overlay(GoldTheme.capsuleShape.strokeBorder(GoldTheme.cardStroke, lineWidth: 1))
            }
        }
    }

    private var quickRangeBar: some View {
        HStack(spacing: 6) {
            ForEach(Self.quickRanges, id: \.self) { range in
                let isSelected = model.range == range
                Button {
                    withAnimation(.easeInOut(duration: 0.18)) {
                        model.range = range
                    }
                } label: {
                    Text(rangeTitle(range))
                        .font(.system(size: 13, weight: isSelected ? .bold : .medium, design: .rounded))
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                        .foregroundStyle(isSelected ? GoldTheme.onGold : GoldTheme.textSecondary)
                        .frame(maxWidth: .infinity)
                        .frame(minHeight: 34, maxHeight: dynamicTypeSize.isAccessibilitySize ? nil : 34)
                        .background(isSelected ? GoldTheme.gold : GoldTheme.card, in: GoldTheme.capsuleShape)
                        .overlay(GoldTheme.capsuleShape.strokeBorder(isSelected ? Color.clear : GoldTheme.cardStroke, lineWidth: 1))
                }
                .buttonStyle(.plain)
            }
        }
    }

    @ViewBuilder private var holdingOverlayToggle: some View {
        if holdingOverlay != nil, let onToggleHoldingOverlay {
            Button(action: onToggleHoldingOverlay) {
                HStack(spacing: 3) {
                    Image(systemName: showHoldingOverlay ? "checkmark.circle.fill" : "circle")
                        .font(.caption2)
                    Text(L10n.tr("持仓"))
                        .font(.system(.caption, design: .rounded).weight(.semibold))
                }
                .lineLimit(1)
                .padding(.horizontal, 8)
                .frame(minHeight: 30)
                .foregroundStyle(showHoldingOverlay ? GoldTheme.onGold : GoldTheme.goldSoft)
                .background(showHoldingOverlay ? GoldTheme.gold : GoldTheme.background, in: GoldTheme.capsuleShape)
            }
            .buttonStyle(.plain)
            .fixedSize()
            .accessibilityLabel(L10n.tr("在走势图叠加持仓保本线与买入点"))
            .accessibilityValue(showHoldingOverlay ? L10n.tr("已开启") : L10n.tr("已关闭"))
        }
    }

    private var rangeMenu: some View {
        Menu {
            Picker(L10n.tr("时间区间"), selection: $model.range) {
                ForEach(MarketRange.allCases, id: \.self) { range in
                    Text(rangeTitle(range)).tag(range)
                }
            }
        } label: {
            let isQuick = Self.quickRanges.contains(model.range)
            HStack(spacing: 4) {
                Text(isQuick ? L10n.tr("更多区间") : rangeTitle(model.range))
                    .font(.system(.caption, design: .rounded).weight(.semibold))
                Image(systemName: "chevron.down").font(.caption2.weight(.bold))
            }
            .foregroundStyle(isQuick ? GoldTheme.textSecondary : GoldTheme.goldSoft)
            .lineLimit(1).minimumScaleFactor(0.75)
            .padding(.horizontal, 8)
            .frame(maxWidth: .infinity, minHeight: 30)
            .contentShape(GoldTheme.capsuleShape)
        }
        .accessibilityLabel(L10n.tr("时间区间"))
        .accessibilityValue(rangeTitle(model.range))
        .accessibilityIdentifier("chart.range")
    }

    private var scalePicker: some View {
        HStack(spacing: 2) {
            ForEach(ChartPriceScale.allCases, id: \.self) { scale in
                let isSelected = model.priceScale == scale
                Button { model.priceScale = scale } label: {
                    Text(scale.localizedTitle)
                        .font(.system(.caption, design: .rounded).weight(.semibold))
                        .lineLimit(1)
                        .padding(.horizontal, 7)
                        .frame(minWidth: 38, minHeight: 30)
                        .foregroundStyle(isSelected ? GoldTheme.onGold : GoldTheme.textSecondary)
                        .background(isSelected ? GoldTheme.gold : Color.clear, in: GoldTheme.capsuleShape)
                        .contentShape(GoldTheme.capsuleShape)
                }.buttonStyle(.plain)
                    .accessibilityLabel(L10n.fmt("%@价格刻度", scale.localizedTitle))
                    .accessibilityAddTraits(isSelected ? .isSelected : [])
                    .accessibilityIdentifier(scale == .linear ? "chart.scale.linear" : "chart.scale.log")
            }
        }
        .background(GoldTheme.background, in: GoldTheme.capsuleShape)
        .fixedSize()
    }

    private var resetButton: some View {
        Button { model.resetViewport() } label: {
            HStack(spacing: 3) {
                Image(systemName: "arrow.counterclockwise")
                    .font(.caption2.weight(.semibold))
                Text(L10n.tr("复位"))
                    .font(.system(.caption, design: .rounded).weight(.semibold))
            }
            .lineLimit(1)
            .padding(.horizontal, 7)
            .frame(minHeight: 30)
            .foregroundStyle(model.canReset ? GoldTheme.goldSoft : GoldTheme.textFaint)
            .contentShape(GoldTheme.capsuleShape)
        }.buttonStyle(.plain).disabled(!model.canReset)
            .fixedSize().accessibilityIdentifier("chart.reset")
    }

    private var navigator: some View {
        VStack(spacing: 6) {
            if model.range == .realtime {
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 8) {
                        realtimeWindowText.fixedSize()
                        Spacer(minLength: 0)
                        pointCount.fixedSize()
                    }
                    VStack(alignment: .leading, spacing: 4) {
                        realtimeWindowText.fixedSize(horizontal: false, vertical: true)
                        pointCount
                    }.frame(maxWidth: .infinity, alignment: .leading)
                }
            } else {
                HStack(spacing: 4) {
                    Button { showingDates = true } label: {
                        HStack(spacing: 4) {
                            Image(systemName: "calendar")
                            Text(windowLabel).monospacedDigit()
                            Image(systemName: "chevron.down").font(.system(size: 9, weight: .bold))
                        }.font(.system(size: 12, weight: .medium)).foregroundStyle(GoldTheme.goldSoft)
                            .frame(minHeight: 44)
                    }.accessibilityIdentifier("chart.dates")
                    Spacer(minLength: 0)
                    pointCount
                }.lineLimit(1).minimumScaleFactor(0.8)
            }
            ChartRangeNavigator(points: model.points, bounds: model.fullDomain, window: model.xDomain,
                                scale: model.priceScale, daily: model.range != .realtime,
                                begin: model.beginNavigatorGesture, move: model.moveNavigator, end: model.endChartGesture)
                .disabled(model.points.isEmpty)
            HStack {
                Text(overviewLabel(model.fullDomain.lowerBound))
                Spacer()
                Text(overviewLabel(model.fullDomain.upperBound))
            }.font(.system(size: 10)).foregroundStyle(GoldTheme.textFaint)
            Text(drawingHint)
                .font(.system(size: 11)).foregroundStyle(GoldTheme.textSecondary)
                .lineLimit(1).minimumScaleFactor(0.8)
        }
    }

    private var drawingHint: String {
        switch technical.editor.tool {
        case .inspect: L10n.tr("区间内拖动浏览 · 两端缩放 · 主图单指查价")
        case .trend: L10n.tr("在主图点两次或拖动绘制趋势线")
        case .horizontal: L10n.tr("点选价格位置绘制水平线")
        case .edit: L10n.tr("点选线条 · 拖动线条或端点调整")
        }
    }

    private var realtimeWindowText: some View {
        Text(windowLabel).font(.caption.monospacedDigit()).foregroundStyle(GoldTheme.text)
    }

    private var pointCount: some View {
        Text(L10n.fmt("%lld 个点", Int64(model.windowPoints.count))).font(.caption).foregroundStyle(GoldTheme.textSecondary)
    }

    private func rangeTitle(_ range: MarketRange) -> String {
        if model.basis == .domestic, range == .history { return L10n.tr("全部历史") }
        return range.localizedTitle
    }

    private var windowLabel: String {
        let window = model.xDomain
        if model.range == .realtime {
            return model.realtimeTiming.windowLabel(window)
        }
        let format = Date.FormatStyle.dateTime.year().month(.twoDigits).day(.twoDigits).locale(AppLanguage.currentLocale)
        return window.lowerBound.formatted(format) + " — " + window.upperBound.formatted(format)
    }

    private var chartCaption: some View {
        HStack(spacing: 8) {
            VStack(alignment: .leading, spacing: 4) {
                if model.range == .realtime {
                    Text(model.basis == .domestic ? L10n.tr("国内 Au99.99 · 元/克") : L10n.tr("国际伦敦金 · 人民币折算 / 克"))
                    Text(model.realtimeTiming.caption)
                        .foregroundStyle(model.realtimeTiming.state == .paused ? GoldTheme.goldSoft : GoldTheme.textSecondary)
                } else {
                    Text(model.basis == .domestic ? L10n.tr("截至昨天 · 元/克 · Au99.99") : L10n.tr("截至昨天 · 元/克 · 按最新汇率折算"))
                }
            }
            Button { showingHistorySources = true } label: {
                Image(systemName: "info.circle").foregroundStyle(GoldTheme.goldSoft)
            }.accessibilityLabel(L10n.tr("行情数据说明"))
        }.font(.system(size: 11)).foregroundStyle(GoldTheme.textSecondary)
            .fixedSize(horizontal: false, vertical: true)
    }

    private var realtimeIntradayChart: some View {
        let projected = model.realtimeProjectedPoints
        let axis = model.realtimeIntradayAxis
        let selectedProjected: ProjectedIntradayPoint? = {
            guard let sel = model.selectedPoint else { return nil }
            let slot = axis.slot(for: sel.date)
            return RealtimeIntradayAxis.nearestPoint(in: projected, toSlot: slot)
        }()
        return ZStack {
            RealtimeIntradayChartView(
                points: projected,
                axis: axis,
                referenceClose: model.realtimeReferenceClose,
                priceScale: model.priceScale,
                isZoomed: model.canReset,
                isLive: model.realtimeTiming.state == .live,
                selectedPoint: selectedProjected,
                breakEvenPrice: showHoldingOverlay ? holdingOverlay?.breakEvenPrice : nil,
                onBeginGesture: model.beginChartGesture,
                onTransform: model.transformChart,
                onEndGesture: model.endChartGesture,
                onSelectSlotFraction: model.selectChart,
                onReset: model.resetViewport,
                pointTimeLabel: { date in
                    model.realtimeTiming.timestamp(date)
                }
            )
            if projected.isEmpty {
                Text(model.chartLoading ? L10n.tr("正在加载走势…") : L10n.tr("暂无最新走势"))
                    .font(.caption)
                    .foregroundStyle(GoldTheme.textSecondary)
            }
        }
    }

    private func trendChart(
        data: [MarketChartPoint],
        domain: ClosedRange<Double>,
        indicator: IndicatorPlot?,
        boxGeometry: MarketRegimeBoxGeometry? = nil,
        resolvedMarkers: [ChartHoldingMarkerResolver.ResolvedMarker]
    ) -> some View {
        let baseline = domain.lowerBound
        let statistics = model.windowStatistics
        let inspectedMarkerMatch: ChartHoldingMarkerResolver.MatchedInspectionMarker? = {
            guard showHoldingOverlay, let point = model.selectedPoint, !resolvedMarkers.isEmpty else { return nil }
            return ChartHoldingMarkerResolver.matchForInspection(
                selectedDate: point.date,
                curvePoints: data,
                resolvedMarkers: resolvedMarkers
            )
        }()
        let activeMarkerID = highlightedMarkerID ?? inspectedMarkerMatch?.resolved.id

        let timeAxisLabel = L10n.tr("时间")
        let baselineAxisLabel = L10n.tr("基线")
        let priceScaleAxisLabel = L10n.tr("价格刻度")
        let breakEvenAxisLabel = L10n.tr("保本价")

        return ZStack {
            Chart {
                ForEach(data, id: \.date) { point in
                    AreaMark(x: .value(timeAxisLabel, point.date),
                             yStart: .value(baselineAxisLabel, baseline),
                             yEnd: .value(priceScaleAxisLabel, model.priceScale.value(point.price) ?? domain.lowerBound))
                        .foregroundStyle(LinearGradient(
                            colors: [GoldTheme.chartFill, GoldTheme.gold.opacity(0)],
                            startPoint: .top, endPoint: .bottom))
                        .interpolationMethod(.monotone)
                    LineMark(x: .value(timeAxisLabel, point.date), y: .value(priceScaleAxisLabel, model.priceScale.value(point.price) ?? domain.lowerBound))
                        .foregroundStyle(GoldTheme.gold)
                        .lineStyle(StrokeStyle(lineWidth: 1.8, lineCap: .round, lineJoin: .round))
                        .interpolationMethod(.monotone)
                    if data.count == 1 {
                        PointMark(x: .value(timeAxisLabel, point.date), y: .value(priceScaleAxisLabel, model.priceScale.value(point.price) ?? domain.lowerBound))
                            .foregroundStyle(GoldTheme.gold)
                    }
                }
                if let high = statistics.high {
                    PointMark(x: .value(timeAxisLabel, high.date), y: .value(priceScaleAxisLabel, model.priceScale.value(high.price) ?? baseline))
                        .foregroundStyle(GoldTheme.goldSoft).symbolSize(24)
                }
                if let low = statistics.low, low.price != statistics.high?.price {
                    PointMark(x: .value(timeAxisLabel, low.date), y: .value(priceScaleAxisLabel, model.priceScale.value(low.price) ?? baseline))
                        .foregroundStyle(GoldTheme.goldSoft).symbolSize(24)
                }
                if showHoldingOverlay, let overlay = holdingOverlay {
                    if let breakEven = overlay.breakEvenPrice,
                       let scaled = model.priceScale.value(breakEven),
                       domain.contains(scaled) {
                        RuleMark(y: .value(breakEvenAxisLabel, scaled))
                            .foregroundStyle(GoldTheme.goldSoft.opacity(0.75))
                            .lineStyle(StrokeStyle(lineWidth: 1, dash: [4, 4]))
                            .annotation(position: .top, alignment: .leading) {
                                Text(L10n.fmt("保本 ¥%@", breakEven.moneyText))
                                    .font(.system(size: 10, weight: .semibold, design: .rounded))
                                    .monospacedDigit()
                                    .foregroundStyle(GoldTheme.onGold)
                                    .padding(.horizontal, 6)
                                    .padding(.vertical, 2)
                                    .background(GoldTheme.goldSoft.opacity(0.92), in: GoldTheme.rangeShape)
                            }
                    }
                    ForEach(resolvedMarkers) { item in
                        let isActive = item.id == activeMarkerID
                        if let range = item.connectorRange, let anchor = item.scaledMarketAnchor {
                            RuleMark(
                                x: .value(timeAxisLabel, item.plotDate),
                                yStart: .value(priceScaleAxisLabel, range.lowerBound),
                                yEnd: .value(priceScaleAxisLabel, range.upperBound)
                            )
                            .foregroundStyle(GoldTheme.up.opacity(isActive ? 0.9 : 0.45))
                            .lineStyle(StrokeStyle(
                                lineWidth: isActive ? 1.8 : 1,
                                dash: isActive ? [3, 2.5] : [2.5, 2.5]
                            ))

                            PointMark(
                                x: .value(timeAxisLabel, item.plotDate),
                                y: .value(priceScaleAxisLabel, anchor)
                            )
                            .foregroundStyle(GoldTheme.up.opacity(isActive ? 0.92 : 0.55))
                            .symbolSize(isActive ? 28 : 16)
                        }
                    }
                }
                if let point = model.selectedPoint {
                    RuleMark(x: .value(timeAxisLabel, point.date))
                        .foregroundStyle(GoldTheme.gold.opacity(0.6))
                        .lineStyle(StrokeStyle(lineWidth: 0.6))
                    PointMark(x: .value(timeAxisLabel, point.date), y: .value(priceScaleAxisLabel, model.priceScale.value(point.price) ?? domain.lowerBound))
                        .foregroundStyle(GoldTheme.gold)
                        .symbolSize(32)
                }
            }
            .chartYScale(domain: domain)
            .chartYScale(range: .plotDimension(startPadding: 0, endPadding: 0))
            .chartXScale(domain: model.xDomain)
            .chartXScale(range: .plotDimension(startPadding: 0, endPadding: 0))
            .chartXAxis {
                AxisMarks(values: model.axisDates) { value in
                    AxisValueLabel(anchor: value.index == 0 ? .topLeading : (value.index == model.axisDates.count - 1 ? .topTrailing : .top)) {
                        if let date = value.as(Date.self) {
                            Text(axisLabel(date))
                                .font(.system(size: 10))
                                .monospacedDigit()
                                .multilineTextAlignment(value.index == 0 ? .leading : (value.index == model.axisDates.count - 1 ? .trailing : .center))
                                .foregroundStyle(GoldTheme.textSecondary)
                        }
                    }
                }
            }
            .chartYAxis(.hidden)
            .chartPlotStyle { plot in plot.clipped() }
            .chartOverlay { proxy in
                GeometryReader { geometry in
                    if let plotFrame = proxy.plotFrame {
                        let frame = geometry[plotFrame]
                        if let boxGeometry {
                            MarketRegimeBoxOverlay(geometry: boxGeometry)
                                .frame(width: frame.width, height: frame.height)
                                .position(x: frame.midX, y: frame.midY)
                        }
                        indicator?.canvas(priceDomain: domain, scale: model.priceScale)
                            .frame(width: frame.width, height: frame.height)
                            .position(x: frame.midX, y: frame.midY)
                        let markerScreenPoints: [ChartHoldingMarkerResolver.MarkerScreenPoint] = resolvedMarkers.compactMap { item in
                            guard let x = proxy.position(forX: item.plotDate),
                                  let y = proxy.position(forY: item.scaledCost),
                                  x >= -0.5, x <= frame.width + 0.5,
                                  y >= -0.5, y <= frame.height + 0.5 else {
                                return nil
                            }
                            return ChartHoldingMarkerResolver.MarkerScreenPoint(
                                resolved: item,
                                point: CGPoint(
                                    x: min(max(x, 0), frame.width),
                                    y: min(max(y, 0), frame.height)
                                )
                            )
                        }

                        if model.selectedPoint == nil {
                            if let high = statistics.high {
                                extremumLabel(high, title: high.price == statistics.low?.price ? L10n.tr("最高 / 最低") : L10n.tr("最高"), above: true, other: high.price == statistics.low?.price ? nil : statistics.low, markerPoints: markerScreenPoints, proxy: proxy, frame: frame)
                            }
                            if let low = statistics.low, low.price != statistics.high?.price {
                                extremumLabel(low, title: L10n.tr("最低"), above: false, other: statistics.high, markerPoints: markerScreenPoints, proxy: proxy, frame: frame)
                            }
                        }

                        ForEach(markerScreenPoints, id: \.resolved.id) { screenPoint in
                            let isActive = screenPoint.resolved.id == activeMarkerID
                            purchaseMarkerSymbol(
                                count: screenPoint.resolved.marker.count,
                                isActive: isActive,
                                isPendingClose: screenPoint.resolved.isPendingCloseAnchor
                            )
                            .position(
                                x: frame.minX + screenPoint.point.x,
                                y: frame.minY + screenPoint.point.y
                            )
                            .allowsHitTesting(false)
                        }

                        ForEach(markerScreenPoints, id: \.resolved.id) { screenPoint in
                            if let badge = ChartPurchaseMarkerPresentation.badgeText(for: screenPoint.resolved.marker.count) {
                                let isActive = screenPoint.resolved.id == activeMarkerID
                                let badgeCenterX = min(max(frame.minX + screenPoint.point.x + 10, frame.minX + 10), frame.maxX - 10)
                                let badgeCenterY = min(max(frame.minY + screenPoint.point.y - 10, frame.minY + 9), frame.maxY - 9)
                                Text(badge)
                                    .font(.system(size: 9, weight: .bold, design: .rounded))
                                    .monospacedDigit()
                                    .foregroundStyle(isActive ? GoldTheme.onGold : GoldTheme.text)
                                    .padding(.horizontal, badge.count > 1 ? 4 : 0)
                                    .frame(minWidth: 15, minHeight: 15)
                                    .background(isActive ? GoldTheme.goldSoft : GoldTheme.card, in: GoldTheme.capsuleShape)
                                    .overlay(GoldTheme.capsuleShape.strokeBorder(isActive ? GoldTheme.gold : GoldTheme.up, lineWidth: 1))
                                    .position(x: badgeCenterX, y: badgeCenterY)
                                    .allowsHitTesting(false)
                            }
                        }

                        ChartGestureSurface(
                            begin: model.beginChartGesture,
                            transform: model.transformChart,
                            end: model.endChartGesture,
                            select: model.selectChart,
                            reset: model.resetViewport,
                            tapPoint: { location in
                                guard onSelectPurchaseMarker != nil,
                                      let hit = ChartHoldingMarkerResolver.hitTest(
                                          tapPoint: location,
                                          markerPoints: markerScreenPoints
                                      ) else {
                                    return false
                                }
                                markerTapFeedbackTrigger &+= 1
                                onSelectPurchaseMarker?(hit)
                                return true
                            }
                        )
                            .frame(width: frame.width, height: frame.height)
                            .position(x: frame.midX, y: frame.midY)
                            .accessibilityLabel(L10n.tr("走势图时间轴"))
                            .accessibilityValue(L10n.fmt("%@至%@", axisLabel(model.xDomain.lowerBound), axisLabel(model.xDomain.upperBound)))
                            .accessibilityAction(named: L10n.tr("放大")) { model.accessibleZoom(2) }
                            .accessibilityAction(named: L10n.tr("缩小")) { model.accessibleZoom(0.5) }
                            .accessibilityAction(named: L10n.tr("复位")) { model.resetViewport() }
                            .allowsHitTesting(technical.editor.tool == .inspect)
                        DrawingLayer(editor: technical.editor, plot: DrawingProjection(
                            dates: model.xDomain, prices: domain, scale: model.priceScale, size: frame.size))
                            .frame(width: frame.width, height: frame.height)
                            .position(x: frame.midX, y: frame.midY)
                    }
                    if let point = model.selectedPoint, let x = proxy.position(forX: point.date) {
                        inspectionTooltip(
                            for: point,
                            markerMatch: inspectedMarkerMatch,
                            pointXInPlot: x,
                            plotMinX: proxy.plotFrame.map { geometry[$0].minX } ?? 0,
                            containerSize: geometry.size
                        )
                    }
                }
            }
            if data.isEmpty {
                Text(model.chartLoading ? L10n.tr("正在加载走势…") : (model.range == .realtime ? L10n.tr("暂无最新走势") : L10n.tr("暂无走势数据")))
                    .font(.caption)
                    .foregroundStyle(GoldTheme.textSecondary)
            }
        }
    }

    @ViewBuilder
    private func purchaseMarkerSymbol(count: Int, isActive: Bool, isPendingClose: Bool = false) -> some View {
        let isMultiple = count >= 2
        let coreSize: CGFloat = isMultiple ? (isActive ? 11 : 9) : (isActive ? 10 : 7.5)
        let pendingRingSize: CGFloat = isMultiple ? (coreSize + 9.5) : (coreSize + 7.5)
        ZStack {
            if isActive {
                Circle()
                    .fill(GoldTheme.up.opacity(0.28))
                    .frame(width: coreSize + 10, height: coreSize + 10)
            }
            if isPendingClose {
                Circle()
                    .stroke(
                        GoldTheme.goldSoft,
                        style: StrokeStyle(lineWidth: 1.1, dash: [2.5, 2])
                    )
                    .frame(width: pendingRingSize, height: pendingRingSize)
            }
            if isMultiple {
                Circle()
                    .fill(GoldTheme.background)
                    .frame(width: coreSize + 4.5, height: coreSize + 4.5)
                Circle()
                    .strokeBorder(isActive ? GoldTheme.gold : GoldTheme.goldSoft, lineWidth: isActive ? 1.5 : 1.2)
                    .frame(width: coreSize + 4.5, height: coreSize + 4.5)
            } else if isActive {
                Circle()
                    .strokeBorder(GoldTheme.text.opacity(0.9), lineWidth: 1.3)
                    .frame(width: coreSize + 2.5, height: coreSize + 2.5)
            }
            Circle()
                .fill(GoldTheme.up)
                .frame(width: coreSize, height: coreSize)
        }
    }

    @ViewBuilder
    private func inspectionTooltip(
        for point: MarketChartPoint,
        markerMatch: ChartHoldingMarkerResolver.MatchedInspectionMarker?,
        pointXInPlot: CGFloat,
        plotMinX: CGFloat,
        containerSize: CGSize
    ) -> some View {
        let tooltipContent = markerMatch.map {
            ChartPurchaseMarkerPresentation.inspectionTooltip(
                match: $0,
                selectedPoint: point,
                hideAmounts: hideAmounts
            )
        }
        let targetWidth: CGFloat = tooltipContent == nil ? 162 : min(204, max(172, containerSize.width - 12))
        let anchorX = plotMinX + pointXInPlot
        let preferredLeft: CGFloat = {
            let rightCandidate = anchorX + 10
            if rightCandidate + targetWidth <= containerSize.width - 4 {
                return rightCandidate
            }
            return anchorX - 10 - targetWidth
        }()
        let clampedLeft = min(max(preferredLeft, 4), max(4, containerSize.width - targetWidth - 4))

        VStack(alignment: .leading, spacing: 4) {
            Text("¥ " + point.price.formatted(.number.precision(.fractionLength(2))))
                .font(.system(size: 14, weight: .semibold))
                .monospacedDigit()
                .foregroundStyle(GoldTheme.gold)
            Text(pointLabel(point))
                .font(.system(size: 11))
                .foregroundStyle(GoldTheme.goldSoft)
                .lineLimit(1)

            if let tooltipContent {
                GoldTheme.cardStroke.frame(height: 1)
                    .padding(.vertical, 2)

                if let dateBadge = tooltipContent.dateBadge {
                    Text(dateBadge)
                        .font(.system(size: 10, weight: .medium))
                        .foregroundStyle(GoldTheme.goldSoft)
                        .lineLimit(1)
                }

                HStack(spacing: 5) {
                    Circle()
                        .fill(GoldTheme.up)
                        .frame(width: 6, height: 6)
                    Text(tooltipContent.headline)
                        .font(.system(size: 11, weight: .semibold))
                        .monospacedDigit()
                        .foregroundStyle(GoldTheme.text)
                        .lineLimit(1)
                        .minimumScaleFactor(0.85)
                }

                HStack(spacing: 6) {
                    Text(tooltipContent.primaryMetric)
                        .font(.system(size: 11, weight: .semibold, design: .rounded))
                        .monospacedDigit()
                        .foregroundStyle(GoldTheme.text)
                        .lineLimit(1)
                        .minimumScaleFactor(0.85)
                    if let spread = tooltipContent.spread {
                        Text(spread.compactText)
                            .font(.system(size: 10, weight: .semibold, design: .rounded))
                            .monospacedDigit()
                            .foregroundStyle(spread.sentiment.color)
                            .lineLimit(1)
                            .minimumScaleFactor(0.85)
                    }
                }

                if let secondary = tooltipContent.secondaryMetric {
                    Text(secondary)
                        .font(.system(size: 10))
                        .monospacedDigit()
                        .foregroundStyle(GoldTheme.textSecondary)
                        .lineLimit(1)
                        .minimumScaleFactor(0.85)
                }

                if let footerHint = tooltipContent.footerHint {
                    HStack(spacing: 3) {
                        Text(footerHint)
                        Image(systemName: "chevron.right")
                            .font(.system(size: 8, weight: .bold))
                    }
                    .font(.system(size: 10, weight: .medium))
                    .foregroundStyle(GoldTheme.goldSoft)
                }
            }
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 8)
        .frame(width: targetWidth, alignment: .leading)
        .background(GoldTheme.card.opacity(0.96), in: GoldTheme.rangeShape)
        .overlay(GoldTheme.rangeShape.strokeBorder(GoldTheme.cardStroke, lineWidth: 1))
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .offset(x: clampedLeft, y: 4)
        .allowsHitTesting(false)
    }
    @ViewBuilder
    private func extremumLabel(
        _ point: MarketChartPoint,
        title: String,
        above: Bool,
        other: MarketChartPoint?,
        markerPoints: [ChartHoldingMarkerResolver.MarkerScreenPoint],
        proxy: ChartProxy,
        frame: CGRect
    ) -> some View {
        if let value = model.priceScale.value(point.price),
           let x = proxy.position(forX: point.date), let y = proxy.position(forY: value) {
            let width = min(126.0, frame.width)
            let labelHeight: CGFloat = 40
            let baseCenterX = min(max(frame.minX + x, frame.minX + width / 2), frame.maxX - width / 2)
            let otherY = other.flatMap { model.priceScale.value($0.price) }.flatMap { proxy.position(forY: $0) }
            let centerY = frame.minY + ChartExtremaLabelLayout.y(point: y, other: otherY.map { Double($0) }, height: frame.height, above: above)
            let centerX: CGFloat = {
                let clearance: CGFloat = 15
                let proposedRect = CGRect(
                    x: baseCenterX - width / 2,
                    y: centerY - labelHeight / 2,
                    width: width,
                    height: labelHeight
                )
                let overlapping = markerPoints.filter { mp in
                    let markerCenter = CGPoint(x: frame.minX + mp.point.x, y: frame.minY + mp.point.y)
                    return proposedRect.insetBy(dx: -clearance, dy: -clearance).contains(markerCenter)
                }
                guard !overlapping.isEmpty else { return baseCenterX }
                if let minMarkerX = overlapping.map({ frame.minX + $0.point.x }).min() {
                    let leftCandidate = minMarkerX - clearance - width / 2
                    if leftCandidate >= frame.minX + width / 2 {
                        return leftCandidate
                    }
                }
                if let maxMarkerX = overlapping.map({ frame.minX + $0.point.x }).max() {
                    let rightCandidate = maxMarkerX + clearance + width / 2
                    if rightCandidate <= frame.maxX - width / 2 {
                        return rightCandidate
                    }
                }
                return baseCenterX
            }()
            VStack(spacing: 3) {
                Text(L10n.fmt("%@ ¥%@", title, point.price.formatted(.number.precision(.fractionLength(2)))))
                    .font(.system(size: 11, weight: .medium)).foregroundStyle(GoldTheme.goldSoft)
                Text(pointLabel(point))
                    .font(.system(size: 9)).foregroundStyle(GoldTheme.textSecondary)
            }
                .monospacedDigit().lineLimit(1).minimumScaleFactor(0.75)
                .frame(width: width, height: labelHeight)
                .background(GoldTheme.card.opacity(0.95), in: GoldTheme.rangeShape)
                .position(x: centerX, y: centerY)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(L10n.fmt("%@ %@ 元每克，%@", title, point.price.formatted(.number.precision(.fractionLength(2))), pointLabel(point)))
                .allowsHitTesting(false)
        }
    }

    private func overviewLabel(_ date: Date) -> String {
        if model.range != .realtime {
            return date.formatted(.dateTime.year().month(.twoDigits).day(.twoDigits).locale(AppLanguage.currentLocale))
        }
        return model.realtimeTiming.boundaryLabel(date, window: model.fullDomain)
    }
    private func axisLabel(_ date: Date) -> String {
        let span = model.xDomain.upperBound.timeIntervalSince(model.xDomain.lowerBound)
        if span > 730 * 86400 { return date.formatted(.dateTime.year().locale(AppLanguage.currentLocale)) }
        if model.range != .realtime {
            return date.formatted(.dateTime.year(.twoDigits).month(.twoDigits).day(.twoDigits).locale(AppLanguage.currentLocale))
        }
        return model.realtimeTiming.axisLabel(date, window: model.xDomain)
    }
    private func pointLabel(_ point: MarketChartPoint) -> String {
        switch point.granularity {
        case .annual:
            return L10n.fmt("%@ · 年均价参考", point.date.formatted(.dateTime.year().locale(AppLanguage.currentLocale)))
        case .daily:
            return L10n.fmt("%@ · 收盘", point.date.formatted(.dateTime.year().month(.twoDigits).day(.twoDigits).locale(AppLanguage.currentLocale)))
        case .realtime:
            return point.date.formatted(.dateTime.month(.twoDigits).day(.twoDigits).hour(.twoDigits(amPM: .omitted)).minute(.twoDigits).second(.twoDigits).locale(AppLanguage.currentLocale))
        }
    }

}

/// Measure fixed controls first, then give the chart the actual remaining height.
/// Large accessibility text can exceed the screen and use the parent scroll view.
private struct MarketDashboardLayout: Layout {
    let availableHeight: CGFloat
    private let spacing: CGFloat = 10
    let minimumChartHeight: CGFloat

    private func measurements(width: CGFloat, subviews: Subviews) -> (heights: [CGFloat], total: CGFloat) {
        let proposal = ProposedViewSize(width: width, height: nil)
        var heights = subviews.enumerated().map { index, view in
            index == 3 ? 0 : view.sizeThatFits(proposal).height
        }
        let fixedHeight = heights.reduce(0, +) + spacing * CGFloat(max(0, subviews.count - 1))
        if heights.indices.contains(3) {
            heights[3] = max(minimumChartHeight, availableHeight - fixedHeight)
        }
        return (heights, heights.reduce(0, +) + spacing * CGFloat(max(0, subviews.count - 1)))
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.width ?? 320
        return CGSize(width: width, height: measurements(width: width, subviews: subviews).total)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let heights = measurements(width: bounds.width, subviews: subviews).heights
        var y = bounds.minY
        for (index, view) in subviews.enumerated() {
            view.place(at: CGPoint(x: bounds.minX, y: y), anchor: .topLeading,
                       proposal: ProposedViewSize(width: bounds.width, height: heights[index]))
            y += heights[index] + spacing
        }
    }
}

/// 走势图买入红点与当日大盘曲线落点的纯计算逻辑（Sendable，独立可测）。
enum ChartHoldingMarkerResolver: Sendable {
    struct ResolvedMarker: Identifiable, Equatable, Sendable {
        let marker: MarketHoldingOverlay.PurchaseMarker
        /// 实际在图表 X 轴上绘制与命中的日期；已收盘历史点等于 `marker.date`，休市/待收盘暂挂靠点等于最近交易日 `lastCurveDate`。
        let plotDate: Date
        /// 真实买入综合均价在当前价格刻度下的纵坐标。
        let scaledCost: Double
        /// 匹配到的当日/区间大盘参考金价（人民币/克，未做刻度映射）。
        let marketAnchorPrice: Double?
        /// 大盘参考金价在当前价格刻度下的纵坐标（仅当落在 domain 内时有效）。
        let scaledMarketAnchor: Double?
        /// 当日是否为非交易日（周末/休市），大盘参考价由临近交易日插值或回退得出。
        let isInterpolatedMarketAnchor: Bool
        /// 是否为买入日尚未产生收盘日线（周末休市/长假/盘中），临时挂靠在曲线最右端交易日上的红点。
        let isPendingCloseAnchor: Bool

        init(
            marker: MarketHoldingOverlay.PurchaseMarker,
            plotDate: Date? = nil,
            scaledCost: Double,
            marketAnchorPrice: Double?,
            scaledMarketAnchor: Double?,
            isInterpolatedMarketAnchor: Bool = false,
            isPendingCloseAnchor: Bool = false
        ) {
            self.marker = marker
            self.plotDate = plotDate ?? marker.date
            self.scaledCost = scaledCost
            self.marketAnchorPrice = marketAnchorPrice
            self.scaledMarketAnchor = scaledMarketAnchor
            self.isInterpolatedMarketAnchor = isInterpolatedMarketAnchor
            self.isPendingCloseAnchor = isPendingCloseAnchor
        }

        var id: Date { marker.id }

        /// 垂直细虚线连接范围（保证 lowerBound < upperBound 且两端均在 domain 内）。
        var connectorRange: ClosedRange<Double>? {
            guard let anchor = scaledMarketAnchor else { return nil }
            let low = min(scaledCost, anchor)
            let high = max(scaledCost, anchor)
            guard high - low > 1e-9 else { return nil }
            return low...high
        }
    }

    struct MatchedInspectionMarker: Equatable, Sendable {
        let resolved: ResolvedMarker
        /// 是否精确匹配同一自然日；false 表示买入日为休市/周末并吸附到了临近交易日，或待收盘暂挂靠在末端交易日。
        let isSameDay: Bool
        /// 与当前滑动查价日期相差的自然日数（同日为 0，临近吸附或长假待收盘挂靠为实际日差）。
        let dayDistance: Int
    }

    struct MarkerScreenPoint: Equatable, Sendable {
        let resolved: ResolvedMarker
        /// 相对于图表 plotFrame 左上角的坐标点。
        let point: CGPoint
    }

    /// 44pt 隐形命中热区半径（直径 44pt）。
    static let defaultHitRadius: CGFloat = 22

    private struct MarkerPlacement {
        let plotDate: Date
        let isPendingCloseAnchor: Bool
        let trailingAnchorPrice: Double?
    }

    /// 为指定买入日期匹配大盘金价：
    /// 1. 优先精确命中同一自然日的交易日收盘价；
    /// 2. 若落在休市/周末（介于前后两交易日之间），按时间比例在前后两点间线性插值；
    /// 3. 若早于曲线首点或晚于末点，回退至同一区间内最近的交易日价格；
    /// 4. 空曲线或无有效正价格时返回 nil。
    static func marketAnchorPrice(
        for date: Date,
        in points: [MarketChartPoint],
        calendar: Calendar = .current
    ) -> Double? {
        let valid = points
            .filter { $0.price.isFinite && $0.price > 0 }
            .sorted { $0.date < $1.date }
        return marketAnchorPriceSorted(for: date, in: valid, calendar: calendar)
    }

    /// 开启「持仓」叠加时，在合理幅度（默认 ±25%）内平滑微扩 Y 轴范围，
    /// 使贴近曲线边缘的买入红点（含符合条件的待收盘末端挂靠点）完整落入画布，同时避免极端离群价压扁大盘曲线。
    static func expandedPriceDomain(
        curvePoints: [MarketChartPoint],
        markers: [MarketHoldingOverlay.PurchaseMarker],
        xDomain: ClosedRange<Date>? = nil,
        scale: ChartPriceScale,
        maxPaddingRatio: Double = 0.25,
        maxPendingCloseDays: Int = 7,
        calendar: Calendar = .current
    ) -> ClosedRange<Double> {
        let validPoints = curvePoints
            .filter { $0.price.isFinite && $0.price > 0 }
            .sorted { $0.date < $1.date }
        guard !validPoints.isEmpty else {
            return scale.domain(curvePoints.map(\.price))
        }

        var prices = validPoints.map(\.price)
        guard let curveMin = prices.min(), let curveMax = prices.max() else {
            return scale.domain(prices)
        }
        let ratio = max(0, maxPaddingRatio)
        let lowerLimit = curveMin * max(0, 1 - ratio)
        let upperLimit = curveMax * (1 + ratio)
        let lastCurvePoint = validPoints.last

        for marker in markers {
            guard placement(
                for: marker,
                lastCurvePoint: lastCurvePoint,
                xDomain: xDomain,
                maxPendingCloseDays: maxPendingCloseDays,
                calendar: calendar
            ) != nil else {
                continue
            }
            let unitPrice = marker.averageUnitPrice
            guard unitPrice.isFinite, unitPrice > 0,
                  unitPrice >= lowerLimit, unitPrice <= upperLimit else {
                continue
            }
            prices.append(unitPrice)
        }

        return scale.domain(prices)
    }

    /// 将持仓买入标记安全映射至当前刻度与纵轴 domain：
    /// - 晚于曲线最右端 `1...maxPendingCloseDays` 个自然日且视口包含曲线最右端的买入点，临时挂靠于 `lastCurveDate` 并标记 `isPendingCloseAnchor = true`；
    /// - 历史区间内落在 `xDomain` 之外的点跳过不绘制；
    /// - 真实买入均价若超出纵轴 domain 则跳过不绘制；
    /// - 仅当大盘锚点坐标也位于 domain 内时，才提供垂直连接线与曲线锚点。
    static func resolve(
        markers: [MarketHoldingOverlay.PurchaseMarker],
        curvePoints: [MarketChartPoint],
        scale: ChartPriceScale,
        domain: ClosedRange<Double>,
        xDomain: ClosedRange<Date>? = nil,
        maxPendingCloseDays: Int = 7,
        calendar: Calendar = .current
    ) -> [ResolvedMarker] {
        let validPoints = curvePoints
            .filter { $0.price.isFinite && $0.price > 0 }
            .sorted { $0.date < $1.date }
        let lastCurvePoint = validPoints.last

        return markers.compactMap { marker in
            guard let place = placement(
                for: marker,
                lastCurvePoint: lastCurvePoint,
                xDomain: xDomain,
                maxPendingCloseDays: maxPendingCloseDays,
                calendar: calendar
            ) else {
                return nil
            }
            guard let scaledCost = scale.value(marker.averageUnitPrice),
                  domain.contains(scaledCost) else {
                return nil
            }

            let anchorPrice: Double?
            let isInterpolated: Bool
            if place.isPendingCloseAnchor {
                anchorPrice = place.trailingAnchorPrice
                isInterpolated = true
            } else {
                let hasExactTradingDay = validPoints.contains { calendar.isDate($0.date, inSameDayAs: marker.date) }
                anchorPrice = marketAnchorPriceSorted(for: marker.date, in: validPoints, calendar: calendar)
                isInterpolated = anchorPrice != nil && !hasExactTradingDay
            }

            let scaledAnchor: Double? = anchorPrice.flatMap { price in
                guard let scaled = scale.value(price), domain.contains(scaled) else { return nil }
                return scaled
            }
            return ResolvedMarker(
                marker: marker,
                plotDate: place.plotDate,
                scaledCost: scaledCost,
                marketAnchorPrice: anchorPrice,
                scaledMarketAnchor: scaledAnchor,
                isInterpolatedMarketAnchor: isInterpolated,
                isPendingCloseAnchor: place.isPendingCloseAnchor
            )
        }
    }

    /// 统计 `allMarkers` 中未落入当前可视 `resolvedMarkers` 的买入笔数（按 `marker.count` 求和）。
    static func outOfViewportPurchaseCount(
        allMarkers: [MarketHoldingOverlay.PurchaseMarker],
        resolvedMarkers: [ResolvedMarker]
    ) -> Int {
        guard !allMarkers.isEmpty else { return 0 }
        let resolvedIDs = Set(resolvedMarkers.map(\.id))
        return allMarkers.reduce(0) { partial, marker in
            resolvedIDs.contains(marker.id) ? partial : partial + max(0, marker.count)
        }
    }

    /// 单指滑动查价自动匹配买入红点：
    /// 1. 优先精确命中与 `selectedDate` 同一自然日的买入红点；
    /// 2. 若无同日红点，优先匹配挂靠在 `selectedDate`（通常为 `lastCurveDate`）上的待收盘暂挂靠红点（不受 2 天距离限制，兼容 5–7 天长假休市）；
    /// 3. 否则仅对本身在 `curvePoints` 中无同日交易数据的历史休市/周末红点，在临近 2 个自然日内匹配最靠近且无冲突的红点
    ///    （每个休市红点仅唯一吸附到距离其最近的交易日，若等距则优先吸附至更早的节前收盘日）。
    static func matchForInspection(
        selectedDate: Date,
        curvePoints: [MarketChartPoint],
        resolvedMarkers: [ResolvedMarker],
        maxCalendarDayDistance: Int = 2,
        calendar: Calendar = .current
    ) -> MatchedInspectionMarker? {
        guard !resolvedMarkers.isEmpty else { return nil }

        if let exact = resolvedMarkers.first(where: { calendar.isDate($0.marker.date, inSameDayAs: selectedDate) }) {
            return MatchedInspectionMarker(resolved: exact, isSameDay: true, dayDistance: 0)
        }

        let selectedDayStart = calendar.startOfDay(for: selectedDate)
        let pendingCloseCandidates = resolvedMarkers.filter {
            $0.isPendingCloseAnchor && calendar.isDate($0.plotDate, inSameDayAs: selectedDate)
        }
        if let pendingBest = pendingCloseCandidates.max(by: { $0.marker.date < $1.marker.date }) {
            let markerDayStart = calendar.startOfDay(for: pendingBest.marker.date)
            let dayDistance = abs(calendar.dateComponents([.day], from: selectedDayStart, to: markerDayStart).day ?? 0)
            return MatchedInspectionMarker(
                resolved: pendingBest,
                isSameDay: false,
                dayDistance: dayDistance
            )
        }

        guard maxCalendarDayDistance > 0 else { return nil }
        let tradingDayStarts = Array(Set(
            curvePoints
                .filter { $0.price.isFinite && $0.price > 0 }
                .map { calendar.startOfDay(for: $0.date) }
        )).sorted()

        var bestCandidate: (resolved: ResolvedMarker, dayDistance: Int)?
        for item in resolvedMarkers {
            if item.isPendingCloseAnchor { continue }
            let markerDayStart = calendar.startOfDay(for: item.marker.date)
            // 本身就在交易日上的红点只应由对应交易日触发，不跨日抢占相邻交易日。
            if tradingDayStarts.contains(markerDayStart) { continue }

            let dayDistance = abs(calendar.dateComponents([.day], from: selectedDayStart, to: markerDayStart).day ?? Int.max)
            guard dayDistance > 0, dayDistance <= maxCalendarDayDistance else { continue }

            // 若曲线上存在交易日，仅当 selectedDayStart 是距离该休市红点最近的交易日（等距取更早交易日）时才允许吸附，确保唯一无冲突。
            if !tradingDayStarts.isEmpty {
                let nearestTradingDay = tradingDayStarts.min { lhs, rhs in
                    let dl = abs(calendar.dateComponents([.day], from: lhs, to: markerDayStart).day ?? Int.max)
                    let dr = abs(calendar.dateComponents([.day], from: rhs, to: markerDayStart).day ?? Int.max)
                    if dl != dr { return dl < dr }
                    return lhs < rhs
                }
                guard nearestTradingDay == selectedDayStart else { continue }
            }

            if let current = bestCandidate {
                if dayDistance < current.dayDistance || (dayDistance == current.dayDistance && item.marker.date > current.resolved.marker.date) {
                    bestCandidate = (item, dayDistance)
                }
            } else {
                bestCandidate = (item, dayDistance)
            }
        }

        guard let bestCandidate else { return nil }
        return MatchedInspectionMarker(
            resolved: bestCandidate.resolved,
            isSameDay: false,
            dayDistance: bestCandidate.dayDistance
        )
    }

    private static func placement(
        for marker: MarketHoldingOverlay.PurchaseMarker,
        lastCurvePoint: MarketChartPoint?,
        xDomain: ClosedRange<Date>?,
        maxPendingCloseDays: Int,
        calendar: Calendar
    ) -> MarkerPlacement? {
        if let lastPoint = lastCurvePoint {
            let lastCurveDayStart = calendar.startOfDay(for: lastPoint.date)
            let markerDayStart = calendar.startOfDay(for: marker.date)
            let daysAfterLastCurve = calendar.dateComponents([.day], from: lastCurveDayStart, to: markerDayStart).day ?? 0
            if daysAfterLastCurve > 0 {
                guard maxPendingCloseDays > 0,
                      daysAfterLastCurve <= maxPendingCloseDays,
                      xDomain == nil || xDomain!.contains(lastPoint.date) else {
                    return nil
                }
                return MarkerPlacement(
                    plotDate: lastPoint.date,
                    isPendingCloseAnchor: true,
                    trailingAnchorPrice: lastPoint.price
                )
            }
        }

        if let xDomain, !xDomain.contains(marker.date) {
            return nil
        }
        return MarkerPlacement(
            plotDate: marker.date,
            isPendingCloseAnchor: false,
            trailingAnchorPrice: nil
        )
    }

    /// 44pt 隐形命中热区判定：返回欧氏距离 ≤ `hitRadius`（默认 22pt）内的最近红点；未命中返回 nil。
    static func hitTest(
        tapPoint: CGPoint,
        markerPoints: [MarkerScreenPoint],
        hitRadius: CGFloat = defaultHitRadius
    ) -> ResolvedMarker? {
        guard hitRadius >= 0, tapPoint.x.isFinite, tapPoint.y.isFinite else { return nil }
        let maxDistanceSquared = hitRadius * hitRadius
        var best: (resolved: ResolvedMarker, distanceSquared: CGFloat)?
        for candidate in markerPoints {
            guard candidate.point.x.isFinite, candidate.point.y.isFinite else { continue }
            let dx = candidate.point.x - tapPoint.x
            let dy = candidate.point.y - tapPoint.y
            let distSq = dx * dx + dy * dy
            guard distSq <= maxDistanceSquared else { continue }
            if let current = best {
                if distSq < current.distanceSquared || (distSq == current.distanceSquared && candidate.resolved.marker.date > current.resolved.marker.date) {
                    best = (candidate.resolved, distSq)
                }
            } else {
                best = (candidate.resolved, distSq)
            }
        }
        return best?.resolved
    }

    private static func marketAnchorPriceSorted(
        for date: Date,
        in sortedPoints: [MarketChartPoint],
        calendar: Calendar
    ) -> Double? {
        guard !sortedPoints.isEmpty else { return nil }

        if let exact = sortedPoints.last(where: { calendar.isDate($0.date, inSameDayAs: date) }) {
            return exact.price
        }
        if date <= sortedPoints[0].date {
            return sortedPoints[0].price
        }
        if date >= sortedPoints[sortedPoints.count - 1].date {
            return sortedPoints[sortedPoints.count - 1].price
        }

        var low = 0
        var high = sortedPoints.count - 1
        while low + 1 < high {
            let mid = (low + high) / 2
            if sortedPoints[mid].date < date {
                low = mid
            } else {
                high = mid
            }
        }
        let previous = sortedPoints[low]
        let next = sortedPoints[high]
        let span = next.date.timeIntervalSince(previous.date)
        guard span > 0 else { return previous.price }
        let ratio = date.timeIntervalSince(previous.date) / span
        return previous.price + (next.price - previous.price) * ratio
    }
}
