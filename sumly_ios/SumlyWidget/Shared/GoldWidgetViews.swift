import SwiftUI
import WidgetKit

// MARK: - 主题语义色映射（严格引用 GoldTheme，零硬编码）

extension GoldWidgetTrendDirection {
    var color: Color {
        switch self {
        case .up: GoldTheme.up
        case .down: GoldTheme.down
        case .flat: GoldTheme.textSecondary
        }
    }
}

extension GoldWidgetTemperatureLevel {
    var color: Color {
        switch self {
        case .freezing: GoldTheme.tempFreezing
        case .cool: GoldTheme.tempCool
        case .neutral: GoldTheme.tempNeutral
        case .warm: GoldTheme.tempWarm
        case .hot: GoldTheme.tempHot
        }
    }
}

extension GoldWidgetMacroRegime {
    var color: Color {
        switch self {
        case .tailwind: GoldTheme.goldSoft
        case .neutral: GoldTheme.textSecondary
        case .headwind: GoldTheme.tempFreezing
        }
    }
}

// MARK: - 桌面小组件纯黑底表面（原生金融工具质感，零渐变光斑）

struct GoldWidgetBackground: View {
    var body: some View {
        GoldTheme.background
    }
}

// MARK: - 轻量 SwiftUI Path 近 30 日金色折线图

struct GoldWidgetSparklineView: View {
    let values: [Double]

    var body: some View {
        GeometryReader { proxy in
            let points = GoldWidgetSparkline.sampleAndNormalize(values, maxPoints: 30)
            let size = proxy.size
            let insetX: CGFloat = 2
            let insetY: CGFloat = 5
            let usableW = max(size.width - insetX * 2, 1)
            let usableH = max(size.height - insetY * 2, 1)

            if points.count >= 2 {
                let coords: [CGPoint] = points.map { point in
                    CGPoint(
                        x: insetX + CGFloat(point.x) * usableW,
                        y: insetY + CGFloat(1 - point.y) * usableH
                    )
                }

                ZStack {
                    // 极淡底部金色渐隐填充
                    Path { path in
                        guard let first = coords.first, let last = coords.last else { return }
                        path.move(to: CGPoint(x: first.x, y: size.height))
                        path.addLine(to: first)
                        for pt in coords.dropFirst() {
                            path.addLine(to: pt)
                        }
                        path.addLine(to: CGPoint(x: last.x, y: size.height))
                        path.closeSubpath()
                    }
                    .fill(
                        LinearGradient(
                            colors: [GoldTheme.gold.opacity(0.18), GoldTheme.gold.opacity(0.0)],
                            startPoint: .top,
                            endPoint: .bottom
                        )
                    )

                    // 主折线（干净利落收尾，无虚线中轴与发光圆晕）
                    Path { path in
                        guard let first = coords.first else { return }
                        path.move(to: first)
                        for pt in coords.dropFirst() {
                            path.addLine(to: pt)
                        }
                    }
                    .stroke(
                        LinearGradient(
                            colors: [GoldTheme.goldSoft, GoldTheme.gold],
                            startPoint: .leading,
                            endPoint: .trailing
                        ),
                        style: StrokeStyle(lineWidth: 2.2, lineCap: .round, lineJoin: .round)
                    )
                }
            } else {
                RoundedRectangle(cornerRadius: 6, style: .continuous)
                    .fill(GoldTheme.card.opacity(0.45))
                    .overlay(
                        Text(L10n.tr("走势待同步"))
                            .font(.system(size: 10.5, weight: .medium, design: .default))
                            .foregroundStyle(GoldTheme.textFaint)
                    )
            }
        }
    }
}

// MARK: - 1. 桌面小号小组件（systemSmall）

struct GoldSmallWidgetView: View {
    let basis: GoldWidgetBasis
    let snapshot: GoldWidgetSnapshot?
    let now: Date

    init(basis: GoldWidgetBasis, snapshot: GoldWidgetSnapshot?, now: Date = Date()) {
        self.basis = basis
        self.snapshot = snapshot
        self.now = now
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            // 顶部口径 + 单位（纯排版，去装饰圆点）
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text(basis.displayName)
                    .font(.system(size: 12.5, weight: .semibold, design: .default))
                    .foregroundStyle(GoldTheme.goldSoft)
                    .lineLimit(1)
                    .minimumScaleFactor(0.82)
                Spacer(minLength: 4)
                Text(L10n.tr("¥/克"))
                    .font(.system(size: 10.5, weight: .medium, design: .default))
                    .foregroundStyle(GoldTheme.textSecondary)
                    .fixedSize(horizontal: true, vertical: false)
            }

            if let snapshot, snapshot.hasValidPrice {
                Spacer(minLength: 4)

                // 核心超大醒目克价（原生 SF Pro + 负字距）
                Text(GoldWidgetFormatting.formatPriceCNY(snapshot.cnyPerGram))
                    .font(.system(size: 36, weight: .bold, design: .default))
                    .monospacedDigit()
                    .tracking(-0.8)
                    .foregroundStyle(GoldTheme.text)
                    .lineLimit(1)
                    .minimumScaleFactor(0.72)

                // 今日涨跌额与涨跌幅（国内红涨绿跌）
                HStack(spacing: 3.5) {
                    Text(snapshot.trendDirection.arrowSymbol)
                        .font(.system(size: 9, weight: .bold, design: .default))
                    Text(GoldWidgetFormatting.formatSignedChangeCNY(snapshot.changeCNY))
                        .font(.system(size: 13, weight: .semibold, design: .default))
                        .monospacedDigit()
                    Text(GoldWidgetFormatting.formatSignedPercent(snapshot.changePercent))
                        .font(.system(size: 13, weight: .semibold, design: .default))
                        .monospacedDigit()
                }
                .foregroundStyle(snapshot.trendDirection.color)
                .lineLimit(1)
                .minimumScaleFactor(0.76)
                .padding(.top, 2)

                Spacer(minLength: 6)

                // 底部大字纯排版温度（无胶囊、无圆点）+ 更新时间
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    if let temp = snapshot.temperature {
                        HStack(alignment: .firstTextBaseline, spacing: 3) {
                            Text(temp.degreeText)
                                .font(.system(size: 16, weight: .bold, design: .default))
                                .monospacedDigit()
                            Text(temp.level.shortLabel)
                                .font(.system(size: 14.5, weight: .semibold, design: .default))
                        }
                        .foregroundStyle(temp.level.color)
                        .lineLimit(1)
                        .minimumScaleFactor(0.78)
                        .layoutPriority(1)
                    } else {
                        Text(basis.symbolBadge)
                            .font(.system(size: 11, weight: .semibold, design: .default))
                            .foregroundStyle(GoldTheme.textSecondary)
                            .lineLimit(1)
                    }

                    Spacer(minLength: 4)

                    Text(updatedLabel(for: snapshot))
                        .font(.system(size: 10.5, weight: .medium, design: .default))
                        .monospacedDigit()
                        .foregroundStyle(GoldTheme.textFaint)
                        .lineLimit(1)
                        .minimumScaleFactor(0.78)
                }
            } else {
                Spacer(minLength: 8)
                VStack(alignment: .leading, spacing: 4) {
                    Text(L10n.tr("暂无实时金价"))
                        .font(.system(size: 14.5, weight: .semibold, design: .default))
                        .foregroundStyle(GoldTheme.text)
                    Text(L10n.tr("轻点打开记金同步最新行情"))
                        .font(.system(size: 11, weight: .regular, design: .default))
                        .foregroundStyle(GoldTheme.textSecondary)
                        .lineLimit(2)
                }
                Spacer(minLength: 6)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    private func updatedLabel(for snapshot: GoldWidgetSnapshot) -> String {
        let time = GoldWidgetFormatting.formatUpdatedTime(snapshot.asOf, now: now, compact: true)
        return snapshot.isCachedFallback ? L10n.fmt("缓存 %@", time) : time
    }
}

// MARK: - 2. 桌面中号小组件（systemMedium）

struct GoldMediumWidgetView: View {
    let basis: GoldWidgetBasis
    let snapshot: GoldWidgetSnapshot?
    let now: Date

    init(basis: GoldWidgetBasis, snapshot: GoldWidgetSnapshot?, now: Date = Date()) {
        self.basis = basis
        self.snapshot = snapshot
        self.now = now
    }

    var body: some View {
        if let snapshot, snapshot.hasValidPrice {
            HStack(spacing: 16) {
                // 左侧：口径 + 超大克价 + 涨跌 + 大字纯排版温度（无分割线、无圆点、无胶囊）
                VStack(alignment: .leading, spacing: 0) {
                    HStack(alignment: .firstTextBaseline, spacing: 5) {
                        Text(basis.displayName)
                            .font(.system(size: 13, weight: .semibold, design: .default))
                            .foregroundStyle(GoldTheme.goldSoft)
                            .lineLimit(1)
                            .minimumScaleFactor(0.85)
                        Text(L10n.tr("¥/克"))
                            .font(.system(size: 11, weight: .medium, design: .default))
                            .foregroundStyle(GoldTheme.textSecondary)
                            .fixedSize(horizontal: true, vertical: false)
                    }

                    Spacer(minLength: 2)

                    Text(GoldWidgetFormatting.formatPriceCNY(snapshot.cnyPerGram))
                        .font(.system(size: 39, weight: .bold, design: .default))
                        .monospacedDigit()
                        .tracking(-0.8)
                        .foregroundStyle(GoldTheme.text)
                        .lineLimit(1)
                        .minimumScaleFactor(0.75)

                    HStack(spacing: 4) {
                        Text(snapshot.trendDirection.arrowSymbol)
                            .font(.system(size: 9.5, weight: .bold, design: .default))
                        Text(GoldWidgetFormatting.formatSignedChangeCNY(snapshot.changeCNY))
                            .font(.system(size: 13.5, weight: .semibold, design: .default))
                            .monospacedDigit()
                        Text("(\(GoldWidgetFormatting.formatSignedPercent(snapshot.changePercent)))")
                            .font(.system(size: 13.5, weight: .semibold, design: .default))
                            .monospacedDigit()
                    }
                    .foregroundStyle(snapshot.trendDirection.color)
                    .lineLimit(1)
                    .minimumScaleFactor(0.76)
                    .padding(.top, 1)

                    if let usdText = GoldWidgetFormatting.formatUSDPerOz(snapshot.usdPerOz) {
                        Text(usdText)
                            .font(.system(size: 10.5, weight: .medium, design: .default))
                            .monospacedDigit()
                            .foregroundStyle(GoldTheme.textFaint)
                            .lineLimit(1)
                            .padding(.top, 2)
                    }

                    Spacer(minLength: 4)

                    if let temp = snapshot.temperature {
                        HStack(alignment: .firstTextBaseline, spacing: 4) {
                            Text(temp.degreeText)
                                .font(.system(size: 18, weight: .bold, design: .default))
                                .monospacedDigit()
                            Text(temp.level.shortLabel)
                                .font(.system(size: 15, weight: .semibold, design: .default))
                        }
                        .foregroundStyle(temp.level.color)
                        .lineLimit(1)
                        .minimumScaleFactor(0.82)
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)

                // 右侧：近30日金色折线图 + 更新时间 + 最高/最低价
                VStack(alignment: .leading, spacing: 6) {
                    HStack(alignment: .firstTextBaseline, spacing: 4) {
                        Text(L10n.tr("近30日"))
                            .font(.system(size: 11.5, weight: .semibold, design: .default))
                            .foregroundStyle(GoldTheme.textSecondary)
                            .lineLimit(1)
                        Spacer(minLength: 4)
                        Text(updatedLabel(for: snapshot))
                            .font(.system(size: 11, weight: .medium, design: .default))
                            .monospacedDigit()
                            .foregroundStyle(GoldTheme.textFaint)
                            .lineLimit(1)
                    }

                    GoldWidgetSparklineView(values: snapshot.sparklineValues)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)

                    HStack(spacing: 6) {
                        if let high = snapshot.rangeHighCNY {
                            HStack(spacing: 3) {
                                Text(L10n.tr("高"))
                                    .foregroundStyle(GoldTheme.textFaint)
                                Text(GoldWidgetFormatting.formatCompactPriceCNY(high))
                                    .foregroundStyle(GoldTheme.goldSoft)
                            }
                            .font(.system(size: 11.5, weight: .semibold, design: .default))
                            .monospacedDigit()
                            .lineLimit(1)
                            .minimumScaleFactor(0.85)
                        }
                        Spacer(minLength: 4)
                        if let low = snapshot.rangeLowCNY {
                            HStack(spacing: 3) {
                                Text(L10n.tr("低"))
                                    .foregroundStyle(GoldTheme.textFaint)
                                Text(GoldWidgetFormatting.formatCompactPriceCNY(low))
                                    .foregroundStyle(GoldTheme.textSecondary)
                            }
                            .font(.system(size: 11.5, weight: .semibold, design: .default))
                            .monospacedDigit()
                            .lineLimit(1)
                            .minimumScaleFactor(0.85)
                        }
                    }
                }
                .frame(width: 144)
                .frame(maxHeight: .infinity)
            }
            .padding(16)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else {
            HStack(spacing: 16) {
                VStack(alignment: .leading, spacing: 6) {
                    Text(basis.displayName)
                        .font(.system(size: 13, weight: .semibold, design: .default))
                        .foregroundStyle(GoldTheme.goldSoft)
                    Text(L10n.tr("暂未获取到实时金价"))
                        .font(.system(size: 17, weight: .semibold, design: .default))
                        .foregroundStyle(GoldTheme.text)
                    Text(L10n.tr("网络恢复后自动同步，轻点可进入记金查看行情"))
                        .font(.system(size: 11.5, weight: .regular, design: .default))
                        .foregroundStyle(GoldTheme.textSecondary)
                }
                Spacer(minLength: 0)
            }
            .padding(16)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        }
    }

    private func updatedLabel(for snapshot: GoldWidgetSnapshot) -> String {
        let time = GoldWidgetFormatting.formatUpdatedTime(snapshot.asOf, now: now, compact: true)
        return snapshot.isCachedFallback ? L10n.fmt("缓存 %@", time) : time
    }
}

// MARK: - 3. 锁屏圆形小组件（accessoryCircular）

struct GoldAccessoryCircularView: View {
    let basis: GoldWidgetBasis
    let snapshot: GoldWidgetSnapshot?

    var body: some View {
        let progress = (snapshot?.temperature?.clampedScore ?? 0) / 100.0
        ZStack {
            AccessoryWidgetBackground()

            // 外圈黄金温度进度环（0~100°）
            Circle()
                .stroke(.primary.opacity(0.22), lineWidth: 4.5)
                .padding(3.5)

            if snapshot?.temperature != nil {
                Circle()
                    .trim(from: 0, to: CGFloat(min(max(progress, 0.04), 1.0)))
                    .stroke(
                        .primary,
                        style: StrokeStyle(lineWidth: 4.5, lineCap: .round)
                    )
                    .rotationEffect(.degrees(-90))
                    .padding(3.5)
                    .widgetAccentable()
            }

            VStack(spacing: 0.5) {
                if let snapshot, snapshot.hasValidPrice {
                    Text(GoldWidgetFormatting.formatIntegerPriceCNY(snapshot.cnyPerGram))
                        .font(.system(size: 15, weight: .bold, design: .rounded))
                        .monospacedDigit()
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                    if let temp = snapshot.temperature {
                        Text(temp.degreeText)
                            .font(.system(size: 10, weight: .semibold, design: .rounded))
                            .monospacedDigit()
                            .foregroundStyle(.secondary)
                    } else {
                        Text(L10n.tr("¥/克"))
                            .font(.system(size: 9, weight: .medium, design: .rounded))
                            .foregroundStyle(.secondary)
                    }
                } else {
                    Text(L10n.tr("记金"))
                        .font(.system(size: 11, weight: .semibold, design: .rounded))
                    Text("--")
                        .font(.system(size: 10, weight: .medium, design: .rounded))
                        .foregroundStyle(.secondary)
                }
            }
            .padding(.horizontal, 6)
        }
    }
}

// MARK: - 4. 锁屏矩形小组件（accessoryRectangular）

struct GoldAccessoryRectangularView: View {
    let basis: GoldWidgetBasis
    let snapshot: GoldWidgetSnapshot?

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 4) {
                Text(basis.compactTitle)
                    .font(.system(size: 11, weight: .semibold, design: .rounded))
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                Spacer(minLength: 4)
                if let temp = snapshot?.temperature {
                    Text(temp.shortBadgeText)
                        .font(.system(size: 11, weight: .semibold, design: .rounded))
                        .monospacedDigit()
                        .lineLimit(1)
                        .widgetAccentable()
                }
            }

            if let snapshot, snapshot.hasValidPrice {
                Text(L10n.fmt("¥%@/克", GoldWidgetFormatting.formatPriceCNY(snapshot.cnyPerGram)))
                    .font(.system(size: 18, weight: .bold, design: .rounded))
                    .monospacedDigit()
                    .lineLimit(1)
                    .minimumScaleFactor(0.78)

                HStack(spacing: 4) {
                    Text(snapshot.trendDirection.arrowSymbol)
                        .font(.system(size: 8.5, weight: .bold))
                    Text(GoldWidgetFormatting.formatSignedChangeCNY(snapshot.changeCNY))
                        .monospacedDigit()
                    Text(GoldWidgetFormatting.formatSignedPercent(snapshot.changePercent))
                        .monospacedDigit()
                }
                .font(.system(size: 11, weight: .medium, design: .rounded))
                .foregroundStyle(.secondary)
                .lineLimit(1)
            } else {
                Text(L10n.tr("暂无金价"))
                    .font(.system(size: 15, weight: .semibold, design: .rounded))
                Text(L10n.tr("轻点打开记金刷新"))
                    .font(.system(size: 10.5, weight: .regular, design: .rounded))
                    .foregroundStyle(.secondary)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}
