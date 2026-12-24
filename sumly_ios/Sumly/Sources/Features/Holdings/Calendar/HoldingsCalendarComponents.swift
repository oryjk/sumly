import SwiftUI

// MARK: - 1. 顶部陪伴头与 3 档分段视图栏

struct GoldCalendarHeaderView: View {
    @AppStorage("holdings.hideAmounts") private var hideAmounts = false
    let hasActiveFilter: Bool
    let onShareTap: () -> Void
    let onFilterTap: () -> Void

    var body: some View {
        HStack(spacing: 0) {
            Text(L10n.tr("攒金日历")).goldHeader()
            Button(action: onFilterTap) {
                Image(systemName: "slider.horizontal.3").foregroundStyle(hasActiveFilter ? GoldTheme.gold : GoldTheme.text)
                    .frame(width: 40, height: 44)
            }.accessibilityLabel(L10n.tr("筛选记录"))
            Button { hideAmounts.toggle() } label: {
                Image(systemName: hideAmounts ? "eye.slash" : "eye").frame(width: 40, height: 44)
            }.accessibilityLabel(L10n.tr("隐私遮罩"))
            Button(action: onShareTap) {
                Image(systemName: "square.and.arrow.up").frame(width: 38, height: 44)
            }.accessibilityLabel(L10n.tr("分享日历海报"))
        }.buttonStyle(.plain).foregroundStyle(GoldTheme.text)
    }
}

struct GoldCalendarSegmentedBar: View {
    @Binding var activeTab: GoldCalendarViewTab

    var body: some View {
        HStack(spacing: 4) {
            ForEach(GoldCalendarViewTab.allCases) { tab in
                let selected = (activeTab == tab)
                Button {
                    activeTab = tab
                } label: {
                    Text(tab.localizedTitle)
                        .font(.system(.subheadline).weight(selected ? .bold : .medium))
                        .foregroundStyle(selected ? GoldTheme.text : GoldTheme.textSecondary)
                        .frame(maxWidth: .infinity)
                        .frame(height: 36)
                        .background(selected ? GoldTheme.selectedSurface : Color.clear, in: GoldTheme.rangeShape)
                }
                .buttonStyle(.plain)
            }
        }
        .padding(3)
        .background(GoldTheme.card, in: GoldTheme.subCardShape)
    }
}

// MARK: - 2. 紧凑「月度战报卡」（~96pt，首屏同屏装下战报 + 完整月历）

struct GoldCalendarMonthReportCard: View {
    let summary: GoldCalendarMonthSummary
    let companion: GoldCalendarCompanionStats
    let layer: GoldCalendarLayer
    let hideAmounts: Bool
    let days: [GoldCalendarDaySnapshot]

    private var isPnLMode: Bool {
        layer == .pnl && companion.hasAnyRecords
    }

    private var redDays: Int {
        isPnLMode ? summary.pnlRedDays : summary.marketRedDays
    }

    private var greenDays: Int {
        isPnLMode ? summary.pnlGreenDays : summary.marketGreenDays
    }

    private var headlineColor: Color {
        if isPnLMode {
            if hideAmounts { return GoldTheme.textSecondary }
            switch GoldCalendarDirection.from(summary.totalPnL) {
            case .up: return GoldTheme.up
            case .down: return GoldTheme.down
            case .flat: return GoldTheme.text
            }
        } else {
            switch GoldCalendarDirection.from(summary.marketMonthChangePercent) {
            case .up: return GoldTheme.up
            case .down: return GoldTheme.down
            case .flat: return GoldTheme.text
            }
        }
    }

    private var trend: [Double] {
        guard isPnLMode else { return days.compactMap(\.referencePriceCNY) }
        guard !hideAmounts else { return [] }
        return HoldingCalendarLogic.cumulativeProfit(days.map(\.dailyPnL))
    }

    var body: some View {
        HStack(spacing: 8) {
            VStack(alignment: .leading, spacing: 5) {
                Text(isPnLMode ? L10n.tr("本月预计盈亏（元）") : L10n.fmt("%lld月金价涨跌", Int64(summary.month)))
                    .foregroundStyle(GoldTheme.textSecondary)
                Text(isPnLMode ? GoldTheme.amount(summary.totalPnL, hidden: hideAmounts, signed: true)
                     : GoldCalendarFormat.signedPercent(summary.marketMonthChangePercent))
                    .font(.system(size: 32, weight: .semibold)).foregroundStyle(headlineColor)
                if !isPnLMode || !hideAmounts {
                    HStack(spacing: 12) {
                        Text((isPnLMode ? L10n.tr("盈") : L10n.tr("涨")) + " " + L10n.fmt("%lld天", Int64(redDays))).foregroundStyle(GoldTheme.up)
                        Text((isPnLMode ? L10n.tr("亏") : L10n.tr("跌")) + " " + L10n.fmt("%lld天", Int64(greenDays))).foregroundStyle(GoldTheme.down)
                    }
                }
            }.font(GoldTheme.caption).monospacedDigit().lineLimit(1).minimumScaleFactor(0.72).layoutPriority(1)
            Spacer(minLength: 0)
            let values = trend
            if values.count > 1, let low = values.min(), let high = values.max() {
                Canvas { context, size in
                    var line = Path()
                    for (index, value) in values.enumerated() {
                        let x = size.width * CGFloat(index) / CGFloat(values.count - 1)
                        let y = high == low ? size.height / 2 : size.height * (high - value) / (high - low)
                        let point = CGPoint(x: x, y: y)
                        if index == 0 { line.move(to: point) } else { line.addLine(to: point) }
                    }
                    context.stroke(line, with: .color(headlineColor), lineWidth: 1.7)
                    line.addLine(to: CGPoint(x: size.width, y: size.height))
                    line.addLine(to: CGPoint(x: 0, y: size.height))
                    context.fill(line, with: .color(headlineColor.opacity(0.08)))
                }.frame(maxWidth: 128).frame(height: 54).accessibilityHidden(true)
            }
        }
    }
}

struct GoldCalendarRatioBar: View {
    let redCount: Int
    let greenCount: Int

    var body: some View {
        GeometryReader { geo in
            let total = max(0, redCount) + max(0, greenCount)
            ZStack(alignment: .leading) {
                GoldTheme.capsuleShape.fill(GoldTheme.background)
                if total > 0 {
                    let redWidth = geo.size.width * CGFloat(redCount) / CGFloat(total)
                    let greenWidth = geo.size.width * CGFloat(greenCount) / CGFloat(total)
                    HStack(spacing: 1) {
                        if redCount > 0 {
                            GoldTheme.up.frame(width: max(4, redWidth - (greenCount > 0 ? 0.5 : 0)))
                        }
                        if greenCount > 0 {
                            GoldTheme.down.frame(width: max(4, greenWidth - (redCount > 0 ? 0.5 : 0)))
                        }
                    }
                    .clipShape(GoldTheme.capsuleShape)
                }
            }
        }
    }
}

// MARK: - 3. 「红绿热力 × 攒金印记」月历网格卡片（双行顶栏，375pt 零截断）

struct GoldCalendarMonthGridCard: View {
    let focusedMonthDate: Date
    let selectedDayKey: CalendarDayKey
    let availableLayers: [GoldCalendarLayer]
    let effectiveLayer: GoldCalendarLayer
    let basis: GoldMarketBasis
    let hideAmounts: Bool
    let snapshotProvider: (Date) -> GoldCalendarDaySnapshot?
    let onSelectLayer: (GoldCalendarLayer) -> Void
    let onShiftMonth: (Int) -> Void
    let onSelectDay: (Date) -> Void

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 4), count: 7)

    var body: some View {
        VStack(spacing: 10) {
            HStack(spacing: 8) {
                HStack(spacing: 3) {
                    ForEach(availableLayers) { layer in
                        let selected = (layer == effectiveLayer)
                        Button {
                            onSelectLayer(layer)
                        } label: {
                            Text(layer.localizedTitle)
                            .font(.subheadline.weight(selected ? .semibold : .regular))
                            .foregroundStyle(selected ? GoldTheme.gold : GoldTheme.textSecondary)
                            .padding(.horizontal, 12).frame(minHeight: 32)
                            .background(selected ? GoldTheme.tabBarHighlight : Color.clear, in: GoldTheme.rangeShape)
                        }
                        .buttonStyle(.plain)
                    }
                }

                Spacer(minLength: 4)
            }

            // 星期抬头
            HStack(spacing: 4) {
                ForEach(Array([L10n.tr("一"), L10n.tr("二"), L10n.tr("三"), L10n.tr("四"), L10n.tr("五"), L10n.tr("六"), L10n.tr("日")].enumerated()), id: \.offset) { _, label in
                    Text(label)
                        .font(.system(size: 11, weight: .medium))
                        .foregroundStyle(GoldTheme.textFaint)
                        .frame(maxWidth: .infinity)
                }
            }
            .padding(.top, 2)

            let grid = HoldingCalendarLogic.monthGrid(focusedMonthDate)
            LazyVGrid(columns: columns, spacing: 5) {
                ForEach(0..<grid.offset, id: \.self) { _ in Color.clear.frame(height: 48) }
                ForEach(grid.days, id: \.self) { day in
                    let dayKey = CalendarDayKey(date: day)
                    let snap = snapshotProvider(day)
                    GoldCalendarDayCellView(
                        day: day,
                        dayKey: dayKey,
                        isSelected: dayKey == selectedDayKey,
                        snapshot: snap,
                        layer: effectiveLayer,
                        hideAmounts: hideAmounts,
                        onSelect: { onSelectDay(day) }
                    )
                }
            }

            // 底部单行图例与客观口径脚注
            VStack(alignment: .leading, spacing: 5) {
                legendRow(day: grid.days.first { CalendarDayKey(date: $0) == selectedDayKey })
                Text(GoldCalendarFormat.basisFootnote(basis: basis))
                    .font(.system(size: 10))
                    .foregroundStyle(GoldTheme.textFaint)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(.top, 4)
        }
        .padding(12)
        .background(GoldTheme.card, in: GoldTheme.cardShape)
        .simultaneousGesture(
            DragGesture(minimumDistance: 36, coordinateSpace: .local)
                .onEnded { value in
                    guard abs(value.translation.width) > abs(value.translation.height) * 1.4 else { return }
                    onShiftMonth(value.translation.width < 0 ? 1 : -1)
                }
        )
    }

    private func legendRow(day: Date?) -> some View {
        HStack(spacing: 5) {
            GoldTheme.circleShape.fill(GoldTheme.gold).frame(width: 6, height: 6)
            Text(L10n.tr("有记录")).foregroundStyle(GoldTheme.gold)
            Spacer(minLength: 2)
            if let day {
                let snapshot = snapshotProvider(day)
                Text(day, format: .dateTime.month(.twoDigits).day(.twoDigits))
                switch effectiveLayer {
                case .pnl:
                    Text(GoldTheme.amount(snapshot?.dailyPnL, hidden: hideAmounts, signed: true))
                        .foregroundStyle(GoldTheme.change(snapshot?.dailyPnL, hidden: hideAmounts))
                case .market:
                    Text(GoldCalendarFormat.signedPercent(snapshot?.marketChangePercent))
                        .foregroundStyle(GoldTheme.change(snapshot?.marketChangePercent, hidden: false))
                case .temperature:
                    Text(GoldCalendarFormat.compactCellTemperature(snapshot?.temperatureScore))
                }
            }
            Spacer(minLength: 2)
            Text(effectiveLayer.unitHint).foregroundStyle(GoldTheme.textSecondary)
        }
        .font(.system(size: 10))
        .lineLimit(1)
        .minimumScaleFactor(0.8)
    }
}

private struct GoldCalendarDayCellView: View {
    let day: Date
    let dayKey: CalendarDayKey
    let isSelected: Bool
    let snapshot: GoldCalendarDaySnapshot?
    let layer: GoldCalendarLayer
    let hideAmounts: Bool
    let onSelect: () -> Void

    private var status: GoldCalendarDayStatus {
        if let snapshot { return snapshot.status }
        let today = CalendarDayKey(date: .now)
        return dayKey > today ? .future : .noMarketData
    }

    private var isFuture: Bool {
        status == .future
    }

    private var isToday: Bool {
        snapshot?.isToday ?? Calendar.current.isDateInToday(day)
    }

    private var heatTintColor: Color {
        guard status == .trading, let snapshot else { return .clear }
        switch layer {
        case .pnl:
            guard !hideAmounts else { return .clear }
            switch snapshot.pnlDirection {
            case .up: return GoldTheme.positiveCell
            case .down: return GoldTheme.negativeCell
            case .flat: return .clear
            }
        case .market:
            switch snapshot.marketDirection {
            case .up: return GoldTheme.positiveCell
            case .down: return GoldTheme.negativeCell
            case .flat: return .clear
            }
        case .temperature:
            guard let level = snapshot.temperatureLevel else { return .clear }
            return MacroPresentation.temperatureColor(for: level).opacity(0.22)
        }
    }

    private var primaryValueText: String {
        guard status == .trading, let snapshot else { return "" }
        switch layer {
        case .pnl:
            guard snapshot.dailyPnL != nil, !hideAmounts else { return "" }
            return GoldCalendarFormat.compactCellPnL(snapshot.dailyPnL, hideAmounts: false)
        case .market:
            guard snapshot.marketChangePercent != nil else { return "" }
            return GoldCalendarFormat.compactCellPercent(snapshot.marketChangePercent)
        case .temperature:
            guard snapshot.temperatureScore != nil else { return "" }
            return GoldCalendarFormat.compactCellTemperature(snapshot.temperatureScore)
        }
    }
    private var primaryValueColor: Color {
        guard status == .trading, let snapshot else {
            return GoldTheme.textFaint.opacity(isFuture ? 0.5 : 0.85)
        }
        switch layer {
        case .pnl:
            guard let pnl = snapshot.dailyPnL else { return GoldTheme.textFaint }
            switch GoldCalendarDirection.from(pnl) {
            case .up: return hideAmounts ? GoldTheme.up.opacity(0.75) : GoldTheme.up
            case .down: return hideAmounts ? GoldTheme.down.opacity(0.75) : GoldTheme.down
            case .flat: return GoldTheme.textSecondary
            }
        case .market:
            guard let pct = snapshot.marketChangePercent else { return GoldTheme.textFaint }
            switch GoldCalendarDirection.from(pct) {
            case .up: return GoldTheme.up
            case .down: return GoldTheme.down
            case .flat: return GoldTheme.textSecondary
            }
        case .temperature:
            guard let level = snapshot.temperatureLevel else { return GoldTheme.textFaint }
            return MacroPresentation.temperatureColor(for: level)
        }
    }

    var body: some View {
        let value = primaryValueText
        let color = isSelected ? GoldTheme.onGold : (value.isEmpty ? GoldTheme.textSecondary : primaryValueColor)
        Button(action: onSelect) {
            VStack(spacing: 3) {
                Text("\(dayKey.day)").font(.system(size: 14, weight: .semibold))
                if !value.isEmpty {
                    Text(value).font(.system(size: 10)).lineLimit(1).minimumScaleFactor(0.6)
                }
            }
            .monospacedDigit().foregroundStyle(color)
            .frame(maxWidth: .infinity).frame(height: 48)
            .background {
                GoldTheme.tileShape.fill(GoldTheme.calendarCell)
                GoldTheme.tileShape.fill(isSelected ? GoldTheme.gold : heatTintColor)
            }
            .overlay(alignment: .topTrailing) {
                if snapshot?.hasEvents == true {
                    GoldTheme.circleShape.fill(isSelected ? GoldTheme.onGold : GoldTheme.gold)
                        .frame(width: 4, height: 4).padding(4)
                }
            }
            .overlay {
                if isToday && !isSelected { GoldTheme.tileShape.strokeBorder(GoldTheme.gold, lineWidth: 1) }
            }
        }
        .buttonStyle(.plain)
        .disabled(isFuture)
        .accessibilityLabel(HoldingsSelection.dateText(day))
        .accessibilityValue(value)
    }
}

// MARK: - 4. 当日黄金手账卡（彻底告别空日冷场）

struct GoldCalendarDayJournalCard: View {
    let snapshot: GoldCalendarDaySnapshot
    let hasHoldingsInScope: Bool
    let basis: GoldMarketBasis
    let hideAmounts: Bool
    let recordLookup: (UUID) -> HoldingRecord?
    let holdingsModel: HoldingsViewModel
    let onAddForDay: () -> Void

    private var hasTemperature: Bool {
        snapshot.temperatureScore != nil && snapshot.temperatureLevel != nil
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            // 头部：日期 + 农历 + 里程碑徽章 + 补记按钮
            HStack(alignment: .center, spacing: 8) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(snapshot.date, format: .dateTime.month().day())
                        .font(GoldTheme.sectionTitle)
                        .foregroundStyle(GoldTheme.text)
                        .lineLimit(1)
                        .minimumScaleFactor(0.85)

                    if snapshot.hasMilestone && !hideAmounts {
                        HStack(spacing: 4) {
                            Image(systemName: "sparkles")
                                .font(.system(size: 10, weight: .bold))
                            Text(L10n.fmt("点亮里程碑 · %@", snapshot.unlockedMilestones.map(\.title).joined(separator: L10n.tr("、"))))
                                .font(.caption2.weight(.semibold))
                        }
                        .foregroundStyle(GoldTheme.goldSoft)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 3)
                        .background(GoldTheme.gold.opacity(0.16), in: GoldTheme.capsuleShape)
                        .overlay(GoldTheme.capsuleShape.strokeBorder(GoldTheme.gold.opacity(0.45), lineWidth: 1))
                    }
                }

                Spacer(minLength: 4)

                if snapshot.status != .future {
                    Button(action: onAddForDay) {
                        HStack(spacing: 3) {
                            Image(systemName: "plus")
                                .font(.system(size: 10, weight: .bold))
                        Text(L10n.tr("补记")).font(.subheadline)
                    }.foregroundStyle(GoldTheme.gold).frame(minHeight: 36)
                    }
                    .buttonStyle(.plain)
                }
            }

            // 三联客观指标格（无历史温度数据时自动收起为双栏）
            HStack(spacing: 8) {
                firstMetricTile
                secondMetricTile
                if hasTemperature {
                    thirdMetricTile
                }
            }

            // 当日记账流水或克制单行陪伴语
            if snapshot.events.isEmpty {
                HStack(spacing: 8) {
                    Image(systemName: snapshot.endOfDayHoldingGrams > 1e-9 ? "shippingbox.fill" : "calendar")
                        .font(.caption)
                        .foregroundStyle(GoldTheme.goldSoft.opacity(0.85))
                    Text(GoldCalendarFormat.emptyDayJournalNote(snapshot: snapshot, hideAmounts: hideAmounts))
                        .font(.caption)
                        .foregroundStyle(GoldTheme.textSecondary)
                        .lineLimit(2)
                    Spacer(minLength: 4)
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 10)
                .background(GoldTheme.background.opacity(0.75), in: GoldTheme.subCardShape)
            } else {
                VStack(spacing: 8) {
                    ForEach(snapshot.events) { event in
                        eventRow(event)
                    }
                }
            }
        }
    }

    @ViewBuilder
    private var firstMetricTile: some View {
        if hasHoldingsInScope || snapshot.dailyPnL != nil || snapshot.endOfDayHoldingGrams > 1e-9 {
            switch snapshot.status {
            case .trading:
                let pnlColor: Color = {
                    if hideAmounts { return GoldTheme.textSecondary }
                    switch snapshot.pnlDirection {
                    case .up: return GoldTheme.up
                    case .down: return GoldTheme.down
                    case .flat: return GoldTheme.text
                    }
                }()
                metricTile(
                    title: L10n.tr("当日预估盈亏"),
                    value: GoldCalendarFormat.signedCurrency(snapshot.dailyPnL, hideAmounts: hideAmounts),
                    subValue: snapshot.dailyPnLRatePercent.map { GoldCalendarFormat.signedPercent($0, hideAmounts: hideAmounts) } ?? "—",
                    valueColor: pnlColor,
                    subColor: pnlColor.opacity(0.9)
                )
            case .closed:
                metricTile(
                    title: L10n.tr("休市 · 参考估值"),
                    value: GoldCalendarFormat.currency(snapshot.endOfDayValuationCNY, hideAmounts: hideAmounts),
                    subValue: hideAmounts ? L10n.tr("在库 ••••") : L10n.fmt("在库 %@g", GoldVaultSummary.formatGrams(snapshot.endOfDayHoldingGrams)),
                    valueColor: GoldTheme.text,
                    subColor: GoldTheme.textSecondary
                )
            case .noMarketData, .future:
                metricTile(
                    title: L10n.tr("当日在库克重"),
                    value: hideAmounts ? "•••• g" : "\(GoldVaultSummary.formatGrams(snapshot.endOfDayHoldingGrams))g",
                    subValue: L10n.tr("暂无历史日线"),
                    valueColor: GoldTheme.goldSoft,
                    subColor: GoldTheme.textFaint
                )
            }
        } else {
            let marketColor: Color = {
                switch snapshot.marketDirection {
                case .up: return GoldTheme.up
                case .down: return GoldTheme.down
                case .flat: return GoldTheme.textSecondary
                }
            }()
            metricTile(
                title: L10n.tr("当日大盘涨跌"),
                value: snapshot.status == .trading ? GoldCalendarFormat.signedPercent(snapshot.marketChangePercent) : L10n.tr("休市"),
                subValue: snapshot.status == .trading
                    ? (snapshot.marketChangeCNY.map { ($0 >= 0 ? "+" : "-") + "¥\(abs($0).moneyText)" } ?? "—")
                    : L10n.fmt("%@口径", basis.title),
                valueColor: snapshot.status == .trading ? marketColor : GoldTheme.textSecondary,
                subColor: GoldTheme.textSecondary
            )
        }
    }

    private var secondMetricTile: some View {
        let priceTitle = snapshot.isToday ? L10n.tr("最新参考价") : L10n.tr("当日收盘金价")
        let displayPrice: String = {
            if let p = snapshot.referencePriceCNY {
                return "¥\(p.moneyText)"
            }
            if let last = snapshot.lastKnownPriceCNY {
                return "¥\(last.moneyText)"
            }
            return "—"
        }()
        let subText: String = {
            if snapshot.status == .trading {
                return GoldCalendarFormat.signedPercent(snapshot.marketChangePercent)
            }
            if snapshot.status == .closed {
                return L10n.tr("休市 · 前收参考")
            }
            return L10n.fmt("%@ · 元/克", basis.title)
        }()
        let subColor: Color = {
            guard snapshot.status == .trading else { return GoldTheme.textFaint }
            switch snapshot.marketDirection {
            case .up: return GoldTheme.up
            case .down: return GoldTheme.down
            case .flat: return GoldTheme.textSecondary
            }
        }()
        return metricTile(
            title: priceTitle,
            value: displayPrice,
            subValue: subText,
            valueColor: GoldTheme.text,
            subColor: subColor
        )
    }

    private var thirdMetricTile: some View {
        let score = snapshot.temperatureScore ?? 0
        let level = snapshot.temperatureLevel ?? .neutral
        let tempColor = MacroPresentation.temperatureColor(for: level)
        return VStack(alignment: .leading, spacing: 4) {
            Text(L10n.tr("当日黄金温度"))
                .font(.system(size: 10))
                .foregroundStyle(GoldTheme.textSecondary)
                .lineLimit(1)
            Text("\(Int(score.rounded()))°")
                .font(.system(.subheadline).bold())
                .monospacedDigit()
                .foregroundStyle(tempColor)
                .lineLimit(1)
            HStack(spacing: 4) {
                GoldTheme.circleShape
                    .fill(tempColor)
                    .frame(width: 5, height: 5)
                Text(level.defaultLabel)
                    .font(.system(size: 10, weight: .medium))
                    .foregroundStyle(GoldTheme.textSecondary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(10)
        .background(GoldTheme.background.opacity(0.82), in: GoldTheme.subCardShape)
    }

    private func metricTile(
        title: String,
        value: String,
        subValue: String,
        valueColor: Color,
        subColor: Color
    ) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title)
                .font(.system(size: 10))
                .foregroundStyle(GoldTheme.textSecondary)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
            Text(value)
                .font(.system(.subheadline).bold())
                .monospacedDigit()
                .foregroundStyle(valueColor)
                .lineLimit(1)
                .minimumScaleFactor(0.68)
            Text(subValue)
                .font(.system(size: 10, weight: .medium))
                .monospacedDigit()
                .foregroundStyle(subColor)
                .lineLimit(1)
                .minimumScaleFactor(0.75)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(10)
        .background(GoldTheme.background.opacity(0.82), in: GoldTheme.subCardShape)
    }

    @ViewBuilder
    private func eventRow(_ event: GoldCalendarDayEvent) -> some View {
        let content = HStack(spacing: 10) {
            GoldAssetGlyph(type: event.assetType, size: 28, emphasized: true)
                .frame(width: 36, height: 36)
                .background(GoldTheme.card, in: GoldTheme.badgeShape)

            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) {
                    Text(event.title)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(GoldTheme.text)
                        .lineLimit(1)
                    Text(eventKindLabel(event.kind))
                        .font(.system(size: 10, weight: .bold))
                        .foregroundStyle(eventKindColor(event.kind))
                        .padding(.horizontal, 6)
                        .padding(.vertical, 2)
                        .background(eventKindColor(event.kind).opacity(0.14), in: GoldTheme.capsuleShape)
                }
                Text(eventDetailText(event))
                    .font(.caption2)
                    .monospacedDigit()
                    .foregroundStyle(GoldTheme.textSecondary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }

            Spacer(minLength: 4)

            Image(systemName: "chevron.right")
                .font(.caption2.weight(.semibold))
                .foregroundStyle(GoldTheme.textFaint)
        }
        .padding(10)
        .background(GoldTheme.background.opacity(0.75), in: GoldTheme.subCardShape)

        if let record = recordLookup(event.recordID) {
            NavigationLink {
                HoldingDetailView(
                    record: record,
                    model: holdingsModel,
                    marketBasis: basis,
                    embeddedInNavigationStack: true
                )
            } label: {
                content
            }
            .buttonStyle(.plain)
        } else {
            content
        }
    }

    private func eventKindLabel(_ kind: String) -> String {
        switch kind {
        case "buy": L10n.tr("购入")
        case "sold": L10n.tr("卖出")
        case "gift": L10n.tr("赠出")
        default: L10n.tr("记录")
        }
    }

    private func eventKindColor(_ kind: String) -> Color {
        switch kind {
        case "buy": GoldTheme.gold
        case "sold": GoldTheme.up
        default: GoldTheme.textSecondary
        }
    }

    private func eventDetailText(_ event: GoldCalendarDayEvent) -> String {
        if hideAmounts {
            return L10n.tr("•••• g · •••• 元")
        }
        let amountTitle = event.kind == "sold" ? L10n.tr("实收") : L10n.tr("成本")
        let amount = event.kind == "sold" ? event.proceeds : event.totalCost
        return L10n.fmt("%@g · %@ ¥%@", GoldVaultSummary.formatGrams(event.grams), amountTitle, amount.moneyText)
    }
}

// MARK: - 5. 「年览」Tab：年度总览 + 52 周 GitHub 热力图 + 12 个月宫格

struct GoldCalendarYearOverviewView: View {
    let yearSnapshot: GoldCalendarYearSnapshot
    let hasHoldings: Bool
    let basis: GoldMarketBasis
    let hideAmounts: Bool
    @Binding var heatmapMode: GoldCalendarYearHeatmapMode
    let onShiftYear: (Int) -> Void
    let onSelectMonth: (Int) -> Void
    let onSelectDay: (CalendarDayKey) -> Void

    private var isPnLHeadline: Bool {
        hasHoldings && yearSnapshot.totalPnL != nil
    }

    private var redDays: Int {
        isPnLHeadline ? yearSnapshot.pnlRedDays : yearSnapshot.marketRedDays
    }

    private var greenDays: Int {
        isPnLHeadline ? yearSnapshot.pnlGreenDays : yearSnapshot.marketGreenDays
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            yearHeaderAndSummary
            yearHeatmapCard
            twelveMonthGridCard
        }
    }

    private var yearHeaderAndSummary: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Button { onShiftYear(-1) } label: {
                    Image(systemName: "chevron.left")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(GoldTheme.text)
                        .frame(width: 34, height: 34)
                        .background(GoldTheme.background.opacity(0.6), in: GoldTheme.circleShape)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(L10n.tr("上一年"))

                Spacer()

                Text(L10n.fmt("%@年 攒金年览", String(yearSnapshot.year)))
                    .font(.system(.headline).bold())
                    .monospacedDigit()
                    .foregroundStyle(GoldTheme.text)

                Spacer()

                Button { onShiftYear(1) } label: {
                    Image(systemName: "chevron.right")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(GoldTheme.text)
                        .frame(width: 34, height: 34)
                        .background(GoldTheme.background.opacity(0.6), in: GoldTheme.circleShape)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(L10n.tr("下一年"))
            }

            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(isPnLHeadline ? L10n.tr("年度预估盈亏") : L10n.tr("年度金价涨跌"))
                        .font(.caption)
                        .foregroundStyle(GoldTheme.textSecondary)

                    let valueColor: Color = {
                        if isPnLHeadline {
                            if hideAmounts { return GoldTheme.textSecondary }
                            switch GoldCalendarDirection.from(yearSnapshot.totalPnL) {
                            case .up: return GoldTheme.up
                            case .down: return GoldTheme.down
                            case .flat: return GoldTheme.text
                            }
                        } else {
                            switch GoldCalendarDirection.from(yearSnapshot.marketYearChangePercent) {
                            case .up: return GoldTheme.up
                            case .down: return GoldTheme.down
                            case .flat: return GoldTheme.text
                            }
                        }
                    }()

                    Text(
                        isPnLHeadline
                            ? GoldCalendarFormat.signedCurrency(yearSnapshot.totalPnL, hideAmounts: hideAmounts)
                            : GoldCalendarFormat.signedPercent(yearSnapshot.marketYearChangePercent)
                    )
                    .font(.system(size: 24, weight: .bold))
                    .monospacedDigit()
                    .foregroundStyle(valueColor)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)

                    Text(
                        hasHoldings
                            ? (hideAmounts
                                ? L10n.fmt("年度新攒 •••• · %lld笔", Int64(yearSnapshot.totalBuyCount))
                                : L10n.fmt("年度新攒 +%@g · %lld笔", GoldVaultSummary.formatGrams(yearSnapshot.totalBuyGrams), Int64(yearSnapshot.totalBuyCount)))
                            : L10n.fmt("%@口径 · 全年行情复盘", basis.title)
                    )
                    .font(.caption2)
                    .foregroundStyle(GoldTheme.textSecondary)
                    .lineLimit(1)
                }
                .frame(maxWidth: .infinity, alignment: .leading)

                VStack(alignment: .trailing, spacing: 6) {
                    HStack(spacing: 6) {
                        Text(L10n.fmt("红 %lld天", Int64(redDays))).foregroundStyle(GoldTheme.up).fontWeight(.bold)
                        Text("·").foregroundStyle(GoldTheme.textFaint)
                        Text(L10n.fmt("绿 %lld天", Int64(greenDays))).foregroundStyle(GoldTheme.down).fontWeight(.bold)
                    }
                    .font(.system(size: 12))
                    .monospacedDigit()

                    GoldCalendarRatioBar(redCount: redDays, greenCount: greenDays)
                        .frame(width: 112, height: 6)

                    Text(L10n.tr("全年红绿交易日"))
                        .font(.system(size: 10))
                        .foregroundStyle(GoldTheme.textFaint)
                }
            }
        }
        .padding(14)
        .background(GoldTheme.card, in: GoldTheme.holdingsCardShape)
    }

    private var yearHeatmapCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                Text(L10n.tr("52 周年度热力图"))
                    .font(.subheadline.bold())
                    .foregroundStyle(GoldTheme.text)
                Spacer(minLength: 4)
                HStack(spacing: 2) {
                    ForEach(GoldCalendarYearHeatmapMode.allCases) { mode in
                        let selected = (heatmapMode == mode)
                        let label: String = {
                            if mode == .pnl && !hasHoldings { return L10n.tr("大盘热力") }
                            return mode.localizedTitle
                        }()
                        Button {
                            heatmapMode = mode
                        } label: {
                            Text(label)
                                .font(.system(size: 10.5, weight: selected ? .bold : .medium))
                                .foregroundStyle(selected ? GoldTheme.onGold : GoldTheme.textSecondary)
                                .padding(.horizontal, 9)
                                .frame(height: 24)
                                .background(selected ? GoldTheme.gold : Color.clear, in: GoldTheme.capsuleShape)
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(2)
                .background(GoldTheme.background, in: GoldTheme.capsuleShape)
            }

            HStack(alignment: .top, spacing: 6) {
                // 左侧星期微标
                VStack(spacing: 3) {
                    Color.clear.frame(width: 12, height: 13)
                    ForEach(0..<7, id: \.self) { row in
                        Text(row == 1 ? L10n.tr("一") : row == 3 ? L10n.tr("三") : row == 5 ? L10n.tr("五") : "")
                            .font(.system(size: 8.5))
                            .foregroundStyle(GoldTheme.textFaint)
                            .frame(width: 12, height: 10)
                    }
                }
                .fixedSize(horizontal: true, vertical: false)

                ScrollView(.horizontal, showsIndicators: false) {
                    let colStep: CGFloat = 13
                    let totalGridWidth = max(0, CGFloat(yearSnapshot.weeks.count) * colStep - 3)
                    VStack(alignment: .leading, spacing: 3) {
                        // 月份标注行（绝对列偏移，彻底消除 10pt 窄列截断）
                        ZStack(alignment: .topLeading) {
                            Color.clear.frame(width: totalGridWidth, height: 13)
                            ForEach(Array(yearSnapshot.weeks.enumerated()), id: \.offset) { index, week in
                                let label = monthLabelForWeek(week, previousWeek: index > 0 ? yearSnapshot.weeks[index - 1] : nil)
                                if !label.isEmpty {
                                    Text(label)
                                        .font(.system(size: 9, weight: .medium))
                                        .foregroundStyle(GoldTheme.textFaint)
                                        .fixedSize()
                                        .offset(x: CGFloat(index) * colStep)
                                }
                            }
                        }

                        // 52~53 周 × 7 天色块矩阵
                        HStack(spacing: 3) {
                            ForEach(Array(yearSnapshot.weeks.enumerated()), id: \.offset) { _, week in
                                VStack(spacing: 3) {
                                    ForEach(week) { cell in
                                        let isFuture = cell.snapshot?.status == .future
                                        Button {
                                            if cell.inTargetYear && !isFuture {
                                                onSelectDay(cell.dayKey)
                                            }
                                        } label: {
                                            GoldTheme.rangeShape
                                                .fill(heatCellColor(cell))
                                                .frame(width: 10, height: 10)
                                        }
                                        .buttonStyle(.plain)
                                        .disabled(!cell.inTargetYear || isFuture)
                                    }
                                }
                            }
                        }
                    }
                    .padding(.vertical, 2)
                    .padding(.trailing, 8)
                }
                .defaultScrollAnchor(.trailing)
            }

            HStack {
                Text(heatmapMode == .footprint ? L10n.tr("按当日新攒克重深浅着色 · 轻点色块直达该日") : L10n.tr("按当日收益率幅度着色 · 轻点色块直达该日"))
                    .font(.system(size: 10))
                    .foregroundStyle(GoldTheme.textFaint)
                Spacer()
            }
        }
        .padding(14)
        .background(GoldTheme.card, in: GoldTheme.holdingsCardShape)
    }

    private var twelveMonthGridCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text(L10n.tr("12 个月战报宫格"))
                    .font(.subheadline.bold())
                    .foregroundStyle(GoldTheme.text)
                Spacer()
                Text(L10n.tr("点击月份进入月历"))
                    .font(.caption2)
                    .foregroundStyle(GoldTheme.textFaint)
            }

            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 3), spacing: 8) {
                ForEach(yearSnapshot.monthSummaries) { m in
                    Button {
                        onSelectMonth(m.month)
                    } label: {
                        monthCard(m)
                    }
                    .buttonStyle(.plain)
                }
            }
        }
        .padding(14)
        .background(GoldTheme.card, in: GoldTheme.holdingsCardShape)
    }

    private func monthCard(_ summary: GoldCalendarMonthSummary) -> some View {
        let usePnL = hasHoldings && summary.totalPnL != nil
        let direction: GoldCalendarDirection = usePnL
            ? GoldCalendarDirection.from(summary.totalPnL)
            : GoldCalendarDirection.from(summary.marketMonthChangePercent)
        let accent: Color = {
            if usePnL && hideAmounts {
                return direction == .up ? GoldTheme.up.opacity(0.7) : direction == .down ? GoldTheme.down.opacity(0.7) : GoldTheme.textSecondary
            }
            switch direction {
            case .up: return GoldTheme.up
            case .down: return GoldTheme.down
            case .flat: return GoldTheme.textSecondary
            }
        }()
        let tintBackground: Color = {
            switch direction {
            case .up: return GoldTheme.up.opacity(0.08)
            case .down: return GoldTheme.down.opacity(0.08)
            case .flat: return Color.clear
            }
        }()
        let mainText: String = {
            if usePnL {
                if hideAmounts {
                    return direction == .up ? L10n.tr("盈利") : direction == .down ? L10n.tr("回调") : L10n.tr("持平")
                }
                return GoldCalendarFormat.compactCellPnL(summary.totalPnL, hideAmounts: false)
            }
            return summary.marketMonthChangePercent.map { GoldCalendarFormat.compactCellPercent($0) } ?? "—"
        }()

        let rDays = usePnL ? summary.pnlRedDays : summary.marketRedDays
        let gDays = usePnL ? summary.pnlGreenDays : summary.marketGreenDays

        return VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 4) {
                Text(L10n.fmt("%lld月", Int64(summary.month)))
                    .font(.system(.caption).bold())
                    .foregroundStyle(GoldTheme.text)
                Spacer(minLength: 2)
                if !summary.unlockedMilestones.isEmpty && !hideAmounts {
                    Image(systemName: "sparkles")
                        .font(.system(size: 9, weight: .bold))
                        .foregroundStyle(GoldTheme.goldSoft)
                } else if summary.newBuyGrams > 1e-9 {
                    GoldTheme.circleShape
                        .fill(GoldTheme.gold)
                        .frame(width: 5, height: 5)
                }
            }

            Text(mainText)
                .font(.system(.subheadline).bold())
                .monospacedDigit()
                .foregroundStyle(accent)
                .lineLimit(1)
                .minimumScaleFactor(0.72)

            HStack(spacing: 3) {
                if rDays + gDays > 0 {
                    Text(L10n.fmt("红%lld 绿%lld", Int64(rDays), Int64(gDays)))
                        .foregroundStyle(GoldTheme.textFaint)
                } else {
                    Text(L10n.tr("暂无交易"))
                        .foregroundStyle(GoldTheme.textFaint)
                }
                Spacer(minLength: 2)
                if summary.newBuyGrams > 1e-9 && !hideAmounts {
                    Text("+\(GoldVaultSummary.formatGrams(summary.newBuyGrams))g")
                        .foregroundStyle(GoldTheme.goldSoft)
                }
            }
            .font(.system(size: 9.5))
            .monospacedDigit()
            .lineLimit(1)
            .minimumScaleFactor(0.75)
        }
        .padding(10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            ZStack {
                GoldTheme.subCardShape.fill(GoldTheme.background.opacity(0.85))
                GoldTheme.subCardShape.fill(tintBackground)
            }
        )
    }

    private func monthLabelForWeek(_ week: [GoldCalendarYearHeatCell], previousWeek: [GoldCalendarYearHeatCell]?) -> String {
        guard let firstInYear = week.first(where: { $0.inTargetYear }) else { return "" }
        if let prev = previousWeek?.first(where: { $0.inTargetYear }), prev.dayKey.month == firstInYear.dayKey.month {
            return ""
        }
        return L10n.fmt("%lld月", Int64(firstInYear.dayKey.month))
    }

    private func heatCellColor(_ cell: GoldCalendarYearHeatCell) -> Color {
        guard cell.inTargetYear, let snap = cell.snapshot else {
            return Color.clear
        }
        if snap.status == .future {
            return GoldTheme.background.opacity(0.4)
        }
        switch heatmapMode {
        case .footprint:
            if snap.hasBuy {
                if hideAmounts { return GoldTheme.gold.opacity(0.45) }
                switch snap.footprintHeatLevel {
                case .none: return GoldTheme.calendarCell
                case .mild: return GoldTheme.gold.opacity(0.35)
                case .medium: return GoldTheme.gold.opacity(0.65)
                case .strong: return GoldTheme.gold
                }
            }
            return GoldTheme.calendarCell.opacity(0.7)
        case .pnl:
            guard snap.status == .trading else {
                return GoldTheme.calendarCell.opacity(0.55)
            }
            if hasHoldings {
                guard let pnl = snap.dailyPnL else { return GoldTheme.calendarCell.opacity(0.7) }
                let dir = GoldCalendarDirection.from(pnl)
                guard dir != .flat else { return GoldTheme.calendarCell.opacity(0.8) }
                let base = dir == .up ? GoldTheme.up : GoldTheme.down
                if hideAmounts { return base.opacity(0.38) }
                switch snap.pnlHeatLevel {
                case .none, .mild: return base.opacity(0.35)
                case .medium: return base.opacity(0.62)
                case .strong: return base.opacity(0.92)
                }
            } else {
                guard let pct = snap.marketChangePercent else { return GoldTheme.calendarCell.opacity(0.7) }
                let dir = GoldCalendarDirection.from(pct)
                guard dir != .flat else { return GoldTheme.calendarCell.opacity(0.8) }
                let base = dir == .up ? GoldTheme.up : GoldTheme.down
                switch snap.marketHeatLevel {
                case .none, .mild: return base.opacity(0.35)
                case .medium: return base.opacity(0.62)
                case .strong: return base.opacity(0.92)
                }
            }
        }
    }
}

// MARK: - 6. 快速年月选择器弹窗

struct GoldCalendarYearMonthPickerSheet: View {
    let currentYear: Int
    let currentMonth: Int
    let onSelect: (Int, Int) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var draftYear: Int

    init(currentYear: Int, currentMonth: Int, onSelect: @escaping (Int, Int) -> Void) {
        self.currentYear = currentYear
        self.currentMonth = currentMonth
        self.onSelect = onSelect
        _draftYear = State(initialValue: currentYear)
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 18) {
                HStack {
                    Button { draftYear = max(2000, draftYear - 1) } label: {
                        Image(systemName: "chevron.left")
                            .frame(width: 40, height: 40)
                            .background(GoldTheme.background, in: GoldTheme.circleShape)
                    }
                    .buttonStyle(.plain)

                    Spacer()

                    Text(L10n.fmt("%@年", String(draftYear)))
                        .font(.title3.bold())
                        .monospacedDigit()
                        .foregroundStyle(GoldTheme.text)

                    Spacer()

                    Button { draftYear = min(2100, draftYear + 1) } label: {
                        Image(systemName: "chevron.right")
                            .frame(width: 40, height: 40)
                            .background(GoldTheme.background, in: GoldTheme.circleShape)
                    }
                    .buttonStyle(.plain)
                }
                .padding(.horizontal, 8)

                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: 4), spacing: 10) {
                    ForEach(1...12, id: \.self) { m in
                        let selected = (draftYear == currentYear && m == currentMonth)
                        Button {
                            onSelect(draftYear, m)
                            dismiss()
                        } label: {
                            Text(L10n.fmt("%lld月", Int64(m)))
                                .font(.system(.subheadline).weight(selected ? .bold : .medium))
                                .foregroundStyle(selected ? GoldTheme.onGold : GoldTheme.text)
                                .frame(maxWidth: .infinity)
                                .frame(height: 44)
                                .background(selected ? GoldTheme.gold : GoldTheme.background, in: GoldTheme.subCardShape)
                                .overlay(
                                    GoldTheme.subCardShape.strokeBorder(
                                        selected ? Color.clear : GoldTheme.cardStroke,
                                        lineWidth: 1
                                    )
                                )
                        }
                        .buttonStyle(.plain)
                    }
                }

                Spacer(minLength: 0)
            }
            .padding(20)
            .background(GoldTheme.card)
            .navigationTitle(L10n.tr("选择年月"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(L10n.tr("关闭")) { dismiss() }
                        .foregroundStyle(GoldTheme.textSecondary)
                }
            }
        }
        .tint(GoldTheme.gold)
        .presentationDetents([.height(340)])
        .presentationBackground(GoldTheme.card)
    }
}
