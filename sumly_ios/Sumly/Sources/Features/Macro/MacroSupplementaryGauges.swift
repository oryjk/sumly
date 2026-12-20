import SwiftUI

// MARK: - 1. 美债财政压力表纯逻辑模型

enum MacroTreasuryPressureLevel: String, Sendable, CaseIterable, Equatable, Hashable, Identifiable {
    case low
    case moderate
    case elevated
    case high
    case extreme

    var id: String { rawValue }

    var label: String {
        switch self {
        case .low: L10n.tr("压力偏低")
        case .moderate: L10n.tr("温和区间")
        case .elevated: L10n.tr("压力偏高")
        case .high: L10n.tr("高压区间")
        case .extreme: L10n.tr("极高压力")
        }
    }

    var rangeText: String {
        switch self {
        case .low: "0 ~ 25"
        case .moderate: "25 ~ 45"
        case .elevated: "45 ~ 65"
        case .high: "65 ~ 80"
        case .extreme: "80 ~ 100"
        }
    }

    var guideDescription: String {
        switch self {
        case .low:
            L10n.tr("债务率与付息负担处于偏低水平，财政空间相对充裕。")
        case .moderate:
            L10n.tr("偿债支出与赤字规模处于常规区间，美元长期信用压力相对缓和。")
        case .elevated:
            L10n.tr("债务扩张与付息占比逐步抬升，财政空间边际收窄，信用承压初显。")
        case .high:
            L10n.tr("付息支出占财政收入比与债务率处于高位，长期信用压力较显著。")
        case .extreme:
            L10n.tr("债务规模、赤字率与付息负担同步处于历史极高位，长期信用压力凸显。")
        }
    }

    var color: Color {
        switch self {
        case .low: GoldTheme.tempFreezing
        case .moderate: GoldTheme.goldSoft
        case .elevated: GoldTheme.gold
        case .high: GoldTheme.tempWarm
        case .extreme: GoldTheme.tempHot
        }
    }

}

struct MacroTreasuryPressureDriver: Sendable, Equatable, Identifiable {
    let id: String
    let title: String
    let valueText: String
    let asOf: String?
    let hasValue: Bool
}

struct MacroTreasuryPressureModel: Sendable, Equatable {
    enum ScoreSource: Sendable, Equatable {
        case summary
        case cardFallback
        case unavailable
    }

    let score: Double?
    let scoreSource: ScoreSource
    let level: MacroTreasuryPressureLevel?
    let fiscalStressAsOf: String?
    let drivers: [MacroTreasuryPressureDriver]
    let plainNote: String

    var hasScore: Bool { score != nil }

    var scoreText: String {
        guard let score else { return "—" }
        return String(format: "%.1f", score)
    }

    var levelLabel: String {
        level?.label ?? L10n.tr("待同步")
    }

    static func make(from report: MacroTreasuryReport) -> MacroTreasuryPressureModel {
        make(summary: report.summary, cards: report.cards)
    }

    static func make(
        summary: MacroTreasurySummary,
        cards: [MacroIndicatorSummary] = []
    ) -> MacroTreasuryPressureModel {
        let resolvedScore: Double?
        let source: ScoreSource

        if let s = summary.fiscalStressScore, s.isFinite {
            resolvedScore = MacroPresentation.clampedTemperatureScore(s)
            source = .summary
        } else if let fallback = latestCard(in: cards, matching: ["FISCAL_STRESS"])?.latestValue {
            resolvedScore = MacroPresentation.clampedTemperatureScore(fallback)
            source = .cardFallback
        } else {
            resolvedScore = nil
            source = .unavailable
        }

        let level = resolvedScore == nil ? nil : summary.fiscalLevel.flatMap(MacroTreasuryPressureLevel.init(rawValue:))

        func reading(_ value: Double?, _ date: String?, _ ids: [String]) -> (value: Double?, date: String?) {
            let card = latestCard(in: cards, matching: ids)
            if let value = finiteOrNil(value) {
                return (value, date ?? card?.latestDate)
            }
            return (card?.latestValue, card?.latestDate)
        }

        let debt = reading(summary.debtToGDPPct, summary.debtToGDPAsOf, ["GFDEGDQ188S"])
        let interest = reading(summary.interestToRevenuePct, summary.interestRatioAsOf, ["INTEREST_RATIO"])
        let deficit = reading(summary.deficitToGDPPct, summary.deficitToGDPAsOf, ["FYFSGDA188S"])
        let total = reading(summary.totalDebtTrillionUSD, nil, ["US_DEBT_DAILY", "GFDEBTN"])

        func ratio(_ id: String, _ title: String, _ item: (value: Double?, date: String?)) -> MacroTreasuryPressureDriver {
            MacroTreasuryPressureDriver(
                id: id, title: title, valueText: MacroPresentation.formatPercent(item.value),
                asOf: item.date, hasValue: item.value != nil
            )
        }

        let drivers = [
            ratio("debt_to_gdp", L10n.tr("债务 / GDP"), debt),
            ratio("interest_to_revenue", L10n.tr("付息 / 财政收入"), interest),
            deficit.value != nil
                ? ratio("deficit_to_gdp", L10n.tr("财政赤字 / GDP"), deficit)
                : MacroTreasuryPressureDriver(
                    id: "total_debt", title: L10n.tr("国债总规模"),
                    valueText: MacroPresentation.formatTrillionUSD(total.value),
                    asOf: total.date, hasValue: total.value != nil
                )
        ]

        return MacroTreasuryPressureModel(
            score: resolvedScore,
            scoreSource: source,
            level: level,
            fiscalStressAsOf: summary.fiscalStressAsOf.flatMap { $0.isEmpty ? nil : $0 },
            drivers: drivers,
            plainNote: objectivePlainNote(for: level)
        )
    }

    static func objectivePlainNote(for level: MacroTreasuryPressureLevel?) -> String {
        guard let level else {
            return L10n.tr("财政压力指数待同步，待美国财政部与美联储基础数据更新后自动计算呈现。")
        }
        switch level {
        case .low:
            return L10n.tr("当前美国财政压力处于低位，债务与付息负担相对可控，美元长期信用面较为平稳。")
        case .moderate:
            return L10n.tr("当前美国财政压力处于温和区间，偿债支出与债务比率处于常规范围，长期信用压力相对缓和。")
        case .elevated:
            return L10n.tr("当前美国财政压力处于偏高区间，债务扩张与付息支出逐步抬升，黄金的长期信用对冲属性受关注。")
        case .high:
            return L10n.tr("当前美国财政压力处于高压区间，联邦偿债负担与美元信用承压较明显，反映黄金长期信用属性偏强。")
        case .extreme:
            return L10n.tr("当前美国财政压力处于极高区间，债务规模与利息支出占比均处历史高位，美元信用压力持续凸显。")
        }
    }

    private static func finiteOrNil(_ value: Double?) -> Double? {
        guard let value, value.isFinite else { return nil }
        return value
    }

    private static func latestCard(
        in cards: [MacroIndicatorSummary],
        matching seriesIDs: [String]
    ) -> MacroIndicatorSummary? {
        for target in seriesIDs {
            if let card = cards.first(where: { $0.seriesID.caseInsensitiveCompare(target) == .orderedSame }),
               let value = card.latestValue,
               value.isFinite {
                return card
            }
        }
        return nil
    }
}

enum MacroTreasuryPressureGuideContent {
    static var title: String { L10n.tr("美债财政压力表说明") }
    static var badgeText: String { L10n.tr("3 项财政因子 · 0~100") }
    static var methodology: String { L10n.tr("美债财政压力指数（0~100）由联邦付息支出占财政收入比、财政赤字占 GDP 比例与联邦债务占 GDP 比例非线性加权合成，用于客观刻画美国财政偿债负担与美元长期信用压力水平。") }
    static var goldCreditRelationTitle: String { L10n.tr("与黄金的长期信用关联") }
    static var goldCreditRelationNote: String { L10n.tr("黄金作为非主权实物资产，在历史上往往与美元长期财政信用周期呈反向波动。当联邦债务规模扩张且付息占比走高时，市场对法币长期购买力与偿债可持续性的关注度上升，本表仅做客观状态展示。") }
}

// MARK: - 2. 美债财政压力表半圆弧纯几何模型

struct MacroTreasuryPressureGaugeGeometry: Sendable, Equatable {
    /// 压力表盘总跨度：210°（165° 顺时针扫至 375°），中点严格位于正上方 270°。
    static let sweepAngleDegrees: Double = 210.0
    static let arcSpan: Double = sweepAngleDegrees / 360.0
    static let startAngleDegrees: Double = 270.0 - sweepAngleDegrees / 2.0 // 165°
    static let endAngleDegrees: Double = 270.0 + sweepAngleDegrees / 2.0   // 375°
    static let minimumTrim: Double = 0.001
    static let majorTickValues: [Double] = [0, 25, 50, 75, 100]

    let score: Double?
    let diameter: CGFloat
    let lineWidth: CGFloat

    init(score: Double?, diameter: CGFloat = 212, lineWidth: CGFloat = 14) {
        self.score = score
        self.diameter = diameter
        self.lineWidth = lineWidth
    }

    var strokeInset: CGFloat { lineWidth / 2 }
    var trackRadius: CGFloat { (diameter - lineWidth) / 2 }
    var outerStrokeRadius: CGFloat { trackRadius + lineWidth / 2 }
    var center: CGPoint { CGPoint(x: diameter / 2, y: diameter / 2) }
    var dotDiameter: CGFloat { 13 }
    var dotBorderWidth: CGFloat { 2.8 }

    var tickOuterRadius: CGFloat { trackRadius - lineWidth / 2 - 5 }
    var tickInnerRadius: CGFloat { tickOuterRadius - 6 }
    var pointerBaseRadius: CGFloat { tickInnerRadius - 7 }

    var hasScore: Bool {
        guard let score else { return false }
        return score.isFinite
    }

    var clampedScore: Double {
        guard let score, score.isFinite else { return 0 }
        return MacroPresentation.clampedTemperatureScore(score)
    }

    var rawProgress: Double {
        clampedScore / 100.0
    }

    /// 共享有效进度：确保弧线终点、径向指针与指示圆点圆心角度严格一致。
    var effectiveProgress: Double {
        max(Self.minimumTrim / Self.arcSpan, rawProgress)
    }

    var trackTrimEnd: Double {
        Self.arcSpan
    }

    var activeTrimEnd: Double {
        Self.arcSpan * effectiveProgress
    }

    var activeArcEndAngleDegrees: Double {
        Self.startAngleDegrees + activeTrimEnd * 360.0
    }

    var indicatorAngleDegrees: Double {
        Self.startAngleDegrees + Self.sweepAngleDegrees * effectiveProgress
    }

    func angleDegrees(forScore value: Double) -> Double {
        let clamped = MacroPresentation.clampedTemperatureScore(value)
        return Self.startAngleDegrees + Self.sweepAngleDegrees * (clamped / 100.0)
    }

    func point(atAngleDegrees degrees: Double, radius: CGFloat) -> CGPoint {
        let radians = degrees * .pi / 180.0
        return CGPoint(
            x: center.x + CGFloat(cos(radians)) * radius,
            y: center.y + CGFloat(sin(radians)) * radius
        )
    }

    func pointOnTrack(atAngleDegrees degrees: Double) -> CGPoint {
        point(atAngleDegrees: degrees, radius: trackRadius)
    }

    var startPoint: CGPoint {
        pointOnTrack(atAngleDegrees: Self.startAngleDegrees)
    }

    var endPoint: CGPoint {
        pointOnTrack(atAngleDegrees: Self.endAngleDegrees)
    }

    var activeArcEndPoint: CGPoint {
        pointOnTrack(atAngleDegrees: activeArcEndAngleDegrees)
    }

    var indicatorCenter: CGPoint {
        pointOnTrack(atAngleDegrees: indicatorAngleDegrees)
    }

    var visibleHeight: CGFloat {
        let bottomStrokeY = max(startPoint.y, endPoint.y) + lineWidth / 2
        return ceil(bottomStrokeY + 18)
    }
}

// MARK: - 3. 宏观全景温度计纯逻辑模型

struct MacroPanoramaPillar: Sendable, Equatable, Identifiable {
    let section: MacroIndicatorSection
    var id: String { section.id }
    var localizedName: String { section.localizedName }
    var level: MacroTemperatureLevel? { section.level }
    var score: Double? { section.score }
    var validIndicatorCount: Int { section.scoredCount ?? 0 }
    var isMomentum: Bool { section.kind == "momentum" || section.scoreBasis == "momentum" }
    var shortStatusLabel: String {
        guard score != nil else { return L10n.tr("待同步") }
        if isMomentum { return L10n.tr("短期热度") }
        if section.scoreBasis == "gold_tailwind_percentile" { return L10n.tr("顺风分位") }
        return L10n.tr("3年分位")
    }
    var scoreText: String {
        guard let score else { return "—" }
        return String(format: "%.1f", score) + (isMomentum ? "°" : "%")
    }
}

struct MacroPanoramaThermometerModel: Sendable, Equatable {
    enum ScoreSource: Sendable, Equatable { case macroRegime, unavailable }
    let regime: MacroRegime?
    let pillars: [MacroPanoramaPillar]
    var score: Double? { regime?.score }
    var scoreSource: ScoreSource { regime == nil ? .unavailable : .macroRegime }
    var hasScore: Bool { score != nil }
    var hasAnyData: Bool { hasScore || !pillars.isEmpty }
    var levelLabel: String { regime?.regime.defaultLabel ?? L10n.tr("待同步") }
    var sourceBadgeText: String { hasScore ? L10n.tr("长期宏观同源") : L10n.tr("待数据同步") }
    var summaryText: String {
        guard let regime else { return L10n.tr("待数据同步") }
        return MacroLocalization.macroRegimeSummary(regime: regime.regime, fallback: regime.summary)
    }

    static func make(temperature: MacroTemperatureReport?, catalog: MacroIndicatorsCatalog?) -> Self {
        let pillars = (catalog?.sections ?? []).compactMap { section -> MacroPanoramaPillar? in
            guard section.kind == "percentile" || section.kind == "momentum" else { return nil }
            return MacroPanoramaPillar(section: section)
        }
        let regime = temperature?.hasAvailableData == true ? temperature?.macroRegime : nil
        return Self(regime: regime, pillars: pillars)
    }
}

enum MacroPanoramaThermometerGuideContent {
    static var title: String { L10n.tr("黄金长期宏观支撑") }
    static var badgeText: String { L10n.tr("长期宏观") }
    static var methodology: String { L10n.tr("长期支撑综合美债、财政压力、央行购金、美元储备占比与实际利率，独立于下方板块。") }
    static var pillarRuleTitle: String { L10n.tr("板块读数") }
    static var pillarRuleNote: String { L10n.tr("短期热度衡量黄金、白银和金矿股的动量。顺风分位按黄金方向对齐，正向指标取原分位，负向指标取 100 减原分位，剔除中性指标、绝对物价指数和重复口径。金银比与金油比仅供比较。") }
}

// MARK: - 4. 美债财政压力表半圆弧视图与卡片

struct MacroTreasuryPressureGauge: View {
    let score: Double?
    let level: MacroTreasuryPressureLevel?

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var geometry: MacroTreasuryPressureGaugeGeometry {
        MacroTreasuryPressureGaugeGeometry(score: score)
    }

    private var accentColor: Color {
        level?.color ?? GoldTheme.textSecondary
    }

    var body: some View {
        let g = geometry

        ZStack {
            // 背景弧形轨道（严格内缩 lineWidth / 2，与彩色弧和刻度同圆心）
            Circle()
                .inset(by: g.strokeInset)
                .trim(from: 0, to: g.trackTrimEnd)
                .stroke(
                    GoldTheme.calendarCell,
                    style: StrokeStyle(lineWidth: g.lineWidth, lineCap: .round)
                )
                .rotationEffect(.degrees(MacroTreasuryPressureGaugeGeometry.startAngleDegrees))

            // 内部主/次刻度线（压力表专属表盘特征）
            pressureTicks(geometry: g)

            // 压力渐变弧（冷灰蓝/绿 → 暗金 → 暖红，无首尾圆帽接缝）
            if g.hasScore {
                Circle()
                    .inset(by: g.strokeInset)
                    .trim(from: 0, to: g.activeTrimEnd)
                    .stroke(
                        AngularGradient(
                            gradient: Gradient(stops: [
                                .init(color: GoldTheme.tempFreezing, location: 0.00),
                                .init(color: GoldTheme.tempFreezing, location: 0.06),
                                .init(color: GoldTheme.tempCool, location: 0.20),
                                .init(color: GoldTheme.goldSoft, location: 0.32),
                                .init(color: GoldTheme.gold, location: 0.43),
                                .init(color: GoldTheme.tempWarm, location: 0.52),
                                .init(color: GoldTheme.tempHot, location: 0.64),
                                .init(color: GoldTheme.tempHot, location: 0.72),
                                .init(color: GoldTheme.tempFreezing, location: 0.97)
                            ]),
                            center: .center,
                            startAngle: .degrees(-20),
                            endAngle: .degrees(340)
                        ),
                        style: StrokeStyle(lineWidth: g.lineWidth, lineCap: .round)
                    )
                    .rotationEffect(.degrees(MacroTreasuryPressureGaugeGeometry.startAngleDegrees))
                    .animation(reduceMotion ? nil : .easeOut(duration: 0.45), value: g.effectiveProgress)

                // 精准径向短指针（绕同一圆心旋转至 indicatorAngleDegrees，随弧线平滑扫动）
                Path { path in
                    path.move(to: CGPoint(x: g.center.x + g.pointerBaseRadius, y: g.center.y))
                    path.addLine(to: CGPoint(x: g.center.x + g.trackRadius - g.dotDiameter / 2, y: g.center.y))
                }
                .stroke(
                    accentColor.opacity(0.88),
                    style: StrokeStyle(lineWidth: 2.2, lineCap: .round)
                )
                .rotationEffect(.degrees(g.indicatorAngleDegrees))
                .animation(reduceMotion ? nil : .easeOut(duration: 0.45), value: g.effectiveProgress)
                .allowsHitTesting(false)

                // 弧线终点指示光点（圆心严格落在 trackRadius 中线与彩色弧终点上）
                Circle()
                    .fill(GoldTheme.text)
                    .frame(width: g.dotDiameter, height: g.dotDiameter)
                    .overlay(Circle().stroke(accentColor, lineWidth: g.dotBorderWidth))
                    .position(g.indicatorCenter)
                    .animation(reduceMotion ? nil : .easeOut(duration: 0.45), value: g.effectiveProgress)
                    .allowsHitTesting(false)
            }

            // 中央分值与压力档位胶囊
            VStack(spacing: 4) {
                HStack(alignment: .firstTextBaseline, spacing: 3) {
                    Text(g.hasScore ? String(format: "%.1f", g.clampedScore) : "—")
                        .font(.system(size: 36, weight: .bold, design: .rounded))
                        .monospacedDigit()
                        .foregroundStyle(GoldTheme.text)
                        .contentTransition(.numericText())
                    Text("/ 100")
                        .font(.system(.caption, design: .rounded).weight(.medium))
                        .monospacedDigit()
                        .foregroundStyle(GoldTheme.textFaint)
                }

                Text(level?.label ?? L10n.tr("待同步"))
                    .font(.system(.footnote, design: .rounded).weight(.semibold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.85)
                    .foregroundStyle(accentColor)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 3.5)
                    .background(accentColor.opacity(0.14), in: GoldTheme.capsuleShape)
            }
            .position(x: g.center.x, y: g.center.y + 4)

            // 左右端点刻度标注
            Text(L10n.tr("0 低压"))
                .font(.caption2.weight(.medium))
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .foregroundStyle(GoldTheme.textFaint)
                .position(x: g.startPoint.x + 14, y: g.startPoint.y + 18)

            Text(L10n.tr("100 极高"))
                .font(.caption2.weight(.medium))
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .foregroundStyle(GoldTheme.textFaint)
                .position(x: g.endPoint.x - 16, y: g.endPoint.y + 18)
        }
        .frame(width: g.diameter, height: g.diameter)
        .frame(width: g.diameter, height: g.visibleHeight, alignment: .top)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(
            g.hasScore
                ? L10n.fmt("美债财政压力指数 %@ 分，%@", String(format: "%.1f", g.clampedScore), level?.label ?? "")
                : L10n.tr("美债财政压力指数待同步")
        )
    }

    private func pressureTicks(geometry g: MacroTreasuryPressureGaugeGeometry) -> some View {
        ZStack {
            // 次刻度（每 5 分一格）
            Path { path in
                for value in stride(from: 0.0, through: 100.0, by: 5.0) {
                    if MacroTreasuryPressureGaugeGeometry.majorTickValues.contains(value) { continue }
                    let angle = g.angleDegrees(forScore: value)
                    path.move(to: g.point(atAngleDegrees: angle, radius: g.tickOuterRadius))
                    path.addLine(to: g.point(atAngleDegrees: angle, radius: g.tickOuterRadius - 3.5))
                }
            }
            .stroke(GoldTheme.textFaint.opacity(0.32), style: StrokeStyle(lineWidth: 1, lineCap: .round))

            // 主刻度（0 / 25 / 50 / 75 / 100）
            Path { path in
                for value in MacroTreasuryPressureGaugeGeometry.majorTickValues {
                    let angle = g.angleDegrees(forScore: value)
                    path.move(to: g.point(atAngleDegrees: angle, radius: g.tickOuterRadius))
                    path.addLine(to: g.point(atAngleDegrees: angle, radius: g.tickInnerRadius))
                }
            }
            .stroke(GoldTheme.textFaint.opacity(0.8), style: StrokeStyle(lineWidth: 1.5, lineCap: .round))
        }
        .allowsHitTesting(false)
    }
}

struct MacroTreasuryPressureCard: View {
    let model: MacroTreasuryPressureModel
    let asOf: String
    let onShowGuide: () -> Void

    var body: some View {
        VStack(spacing: 14) {
            HStack(alignment: .top, spacing: 8) {
                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 6) {
                        Image(systemName: "gauge.with.needle")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(GoldTheme.gold)

                        Text(L10n.tr("美债财政压力表"))
                            .font(.headline)
                            .foregroundStyle(GoldTheme.text)

                        Text(L10n.tr("财政信用压力"))
                            .font(.system(.caption, design: .rounded).weight(.semibold))
                            .foregroundStyle(model.level?.color ?? GoldTheme.textSecondary)
                            .padding(.horizontal, 7)
                            .padding(.vertical, 2.5)
                            .background(
                                (model.level?.color ?? GoldTheme.textSecondary).opacity(0.14),
                                in: GoldTheme.capsuleShape
                            )
                            .lineLimit(1)
                            .fixedSize(horizontal: true, vertical: false)
                    }

                    Text(L10n.fmt("截至 %@ · 综合付息 / 赤字 / 债务率", MacroDateParser.displayDay(model.fiscalStressAsOf ?? asOf)))
                        .font(.caption)
                        .monospacedDigit()
                        .foregroundStyle(GoldTheme.textSecondary)
                }

                Spacer(minLength: 4)

                Button(action: onShowGuide) {
                    Image(systemName: "questionmark.circle")
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(GoldTheme.textSecondary)
                        .frame(width: 28, height: 28)
                        .contentShape(Circle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(L10n.tr("查看美债财政压力表说明"))
                .accessibilityIdentifier("macro.treasury.pressureGuideButton")
            }

            MacroTreasuryPressureGauge(score: model.score, level: model.level)
                .padding(.top, 2)

            HStack(spacing: 8) {
                ForEach(model.drivers) { driver in
                    VStack(alignment: .leading, spacing: 3) {
                        Text(driver.title)
                            .font(.caption)
                            .foregroundStyle(GoldTheme.textSecondary)
                            .lineLimit(2)
                            .minimumScaleFactor(0.82)
                        Text(driver.valueText)
                            .font(.system(.subheadline, design: .rounded).weight(.semibold))
                            .monospacedDigit()
                            .foregroundStyle(driver.hasValue ? GoldTheme.text : GoldTheme.textFaint)
                            .lineLimit(1)
                            .minimumScaleFactor(0.75)
                        if let date = driver.asOf {
                            Text(String(date.prefix(7)))
                                .font(.caption.monospacedDigit())
                                .lineLimit(1)
                                .minimumScaleFactor(0.85)
                                .foregroundStyle(GoldTheme.textSecondary)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 8)
                    .background(GoldTheme.background, in: GoldTheme.subCardShape)
                    .overlay(GoldTheme.subCardShape.strokeBorder(GoldTheme.cardStroke, lineWidth: 1))
                }
            }

            HStack(alignment: .top, spacing: 8) {
                Image(systemName: "building.columns.fill")
                    .font(.footnote)
                    .foregroundStyle(model.level?.color ?? GoldTheme.goldSoft)
                    .padding(.top, 2)
                Text(model.plainNote)
                    .font(.footnote)
                    .foregroundStyle(GoldTheme.textSecondary)
                    .lineSpacing(3)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(11)
            .background(GoldTheme.background, in: GoldTheme.subCardShape)
            .overlay(GoldTheme.subCardShape.strokeBorder(GoldTheme.cardStroke, lineWidth: 1))
        }
        .goldCard(padding: 16)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("macro.treasury.pressureCard")
    }
}

// MARK: - 5. 宏观全景温度计卡片与 6 大板块联动条

struct MacroPanoramaThermometerCard: View {
    let model: MacroPanoramaThermometerModel
    let selectedSectionID: String?
    let onToggleSection: (String) -> Void
    let onClearSelection: () -> Void
    let onShowGuide: () -> Void

    private let pillarColumns = [
        GridItem(.flexible(), spacing: 8),
        GridItem(.flexible(), spacing: 8)
    ]

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            headerRow
            if let regime = model.regime { MacroRegimeWarnings(regime: regime) }
            summaryRow

            if !model.pillars.isEmpty {
                Rectangle()
                    .fill(GoldTheme.cardStroke)
                    .frame(height: 1)

                VStack(alignment: .leading, spacing: 8) {
                    HStack(spacing: 6) {
                        Text(L10n.tr("板块读数"))
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(GoldTheme.textSecondary)
                        Spacer(minLength: 4)
                        if selectedSectionID != nil {
                            Button(action: onClearSelection) {
                                Text(L10n.tr("查看全部"))
                                    .font(.system(.caption, design: .rounded).weight(.semibold))
                                    .lineLimit(1)
                                    .foregroundStyle(GoldTheme.onGold)
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 3)
                                    .background(GoldTheme.gold, in: GoldTheme.capsuleShape)
                            }
                            .buttonStyle(.plain)
                            .accessibilityIdentifier("macro.panorama.clearFilterButton")
                        } else {
                            Text(L10n.tr("点击板块筛选下方指标"))
                                .font(.caption)
                                .foregroundStyle(GoldTheme.textFaint)
                                .lineLimit(1)
                                .minimumScaleFactor(0.8)
                        }
                    }

                    LazyVGrid(columns: pillarColumns, spacing: 8) {
                        ForEach(model.pillars) { pillar in
                            pillarTile(pillar)
                        }
                    }
                }
            }
        }
        .goldCard(padding: 16)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("macro.panorama.thermometerCard")
    }

    private var headerRow: some View {
        HStack(spacing: 6) {
            Label(L10n.tr("黄金长期宏观支撑"), systemImage: "globe.americas.fill")
                .font(.subheadline.bold())
                .foregroundStyle(GoldTheme.gold)

            Text(model.sourceBadgeText)
                .font(.system(.caption, design: .rounded).weight(.semibold))
                .foregroundStyle(GoldTheme.goldSoft)
                .padding(.horizontal, 7)
                .padding(.vertical, 2.5)
                .background(GoldTheme.gold.opacity(0.12), in: GoldTheme.capsuleShape)
                .lineLimit(1)
                .fixedSize(horizontal: true, vertical: false)

            Spacer(minLength: 4)

            Button(action: onShowGuide) {
                Image(systemName: "questionmark.circle")
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(GoldTheme.textSecondary)
                    .frame(width: 28, height: 28)
                    .contentShape(Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(MacroPanoramaThermometerGuideContent.title)
            .accessibilityIdentifier("macro.panorama.guideButton")
        }
    }

    private var summaryRow: some View {
        HStack(alignment: .center, spacing: 14) {
            VStack(spacing: 4) {
                Text(model.score.map { String(format: "%.1f", $0) } ?? "—")
                    .font(.system(size: 32, weight: .bold, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(GoldTheme.gold)
                Text(model.levelLabel)
                    .font(.footnote.bold())
                    .foregroundStyle(GoldTheme.goldSoft)
            }
            .frame(minWidth: 84)
            Text(model.summaryText)
                .font(.footnote)
                .foregroundStyle(GoldTheme.textSecondary)
                .lineSpacing(3)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private func pillarTile(_ pillar: MacroPanoramaPillar) -> some View {
        let isSelected = selectedSectionID == pillar.id
        let tint = pillar.level.map(MacroPresentation.temperatureColor(for:)) ?? GoldTheme.textFaint

        return Button {
            onToggleSection(pillar.id)
        } label: {
            VStack(alignment: .leading, spacing: 6) {
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    Text(pillar.localizedName)
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(isSelected ? GoldTheme.goldSoft : GoldTheme.text)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)

                    Spacer(minLength: 2)

                    Text(pillar.scoreText)
                        .font(.system(.subheadline, design: .rounded).weight(.bold))
                        .monospacedDigit()
                        .foregroundStyle(tint)
                        .fixedSize(horizontal: true, vertical: false)
                }

                GeometryReader { proxy in
                    ZStack(alignment: .leading) {
                        GoldTheme.capsuleShape.fill(GoldTheme.calendarCell)
                        if let score = pillar.score {
                            let fillWidth = max(6, proxy.size.width * (score / 100.0))
                            LinearGradient(
                                colors: [
                                    GoldTheme.tempFreezing,
                                    GoldTheme.tempCool,
                                    GoldTheme.tempNeutral,
                                    GoldTheme.tempWarm,
                                    GoldTheme.tempHot
                                ],
                                startPoint: .leading,
                                endPoint: .trailing
                            )
                            .mask(alignment: .leading) {
                                GoldTheme.capsuleShape
                                    .frame(width: fillWidth)
                            }
                        }
                    }
                }
                .frame(height: 5)

                HStack(spacing: 4) {
                    Text(pillar.shortStatusLabel)
                        .font(.system(.caption, design: .rounded).weight(.semibold))
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                        .foregroundStyle(tint)
                    Spacer(minLength: 2)
                    Text(isSelected ? L10n.tr("已筛选") : L10n.fmt("%lld 项", Int64(pillar.validIndicatorCount)))
                        .font(.caption.weight(isSelected ? .semibold : .regular))
                        .monospacedDigit()
                        .lineLimit(1)
                        .foregroundStyle(isSelected ? GoldTheme.gold : GoldTheme.textFaint)
                }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 9)
            .background(
                isSelected ? GoldTheme.gold.opacity(0.12) : GoldTheme.background,
                in: GoldTheme.subCardShape
            )
            .overlay(
                GoldTheme.subCardShape.strokeBorder(
                    isSelected ? GoldTheme.gold : GoldTheme.cardStroke,
                    lineWidth: isSelected ? 1.3 : 1
                )
            )
            .contentShape(GoldTheme.subCardShape)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isSelected ? .isSelected : [])
        .accessibilityIdentifier("macro.panorama.pillar.\(pillar.id)")
    }
}

// MARK: - 6. 美债财政压力表说明 Sheet

struct MacroTreasuryPressureGuideSheet: View {
    var currentLevel: MacroTreasuryPressureLevel? = nil
    var disclaimer: String = MacroPresentation.defaultDisclaimer

    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 11) {
                    VStack(alignment: .leading, spacing: 8) {
                        HStack(spacing: 8) {
                            Label(L10n.tr("计算方法论"), systemImage: "slider.horizontal.3")
                                .font(.subheadline.bold())
                                .foregroundStyle(GoldTheme.gold)
                            Spacer(minLength: 4)
                            Text(MacroTreasuryPressureGuideContent.badgeText)
                                .font(.caption.weight(.semibold))
                                .monospacedDigit()
                                .lineLimit(1)
                                .minimumScaleFactor(0.8)
                                .foregroundStyle(GoldTheme.goldSoft)
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .background(GoldTheme.gold.opacity(0.12), in: GoldTheme.capsuleShape)
                        }

                        Text(MacroTreasuryPressureGuideContent.methodology)
                            .font(.subheadline)
                            .foregroundStyle(GoldTheme.text)
                            .lineSpacing(4)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .goldCard(padding: 14)

                    VStack(alignment: .leading, spacing: 8) {
                        Label(MacroTreasuryPressureGuideContent.goldCreditRelationTitle, systemImage: "building.columns")
                            .font(.subheadline.bold())
                            .foregroundStyle(GoldTheme.gold)

                        Text(MacroTreasuryPressureGuideContent.goldCreditRelationNote)
                            .font(.subheadline)
                            .foregroundStyle(GoldTheme.textSecondary)
                            .lineSpacing(4)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .goldCard(padding: 14)

                    VStack(alignment: .leading, spacing: 10) {
                        HStack {
                            Label(L10n.tr("压力五档区间"), systemImage: "gauge.with.needle")
                                .font(.subheadline.bold())
                                .foregroundStyle(GoldTheme.gold)
                            Spacer()
                            Text(L10n.tr("仅反映财政偿债与信用压力"))
                                .font(.caption)
                                .foregroundStyle(GoldTheme.textFaint)
                                .lineLimit(1)
                                .minimumScaleFactor(0.8)
                        }

                        VStack(spacing: 7) {
                            ForEach(MacroTreasuryPressureLevel.allCases) { level in
                                pressureLevelRow(level)
                            }
                        }
                    }
                    .goldCard(padding: 14)

                    disclaimerFooter(disclaimer)
                }
                .padding(.horizontal, 16)
                .padding(.top, 8)
                .padding(.bottom, 22)
            }
            .scrollIndicators(.hidden)
            .background(GoldTheme.background)
            .foregroundStyle(GoldTheme.text)
            .navigationTitle(MacroTreasuryPressureGuideContent.title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button(L10n.tr("完成")) {
                        dismiss()
                    }
                    .fontWeight(.semibold)
                    .foregroundStyle(GoldTheme.gold)
                    .accessibilityIdentifier("macro.treasuryGuideSheet.doneButton")
                }
            }
        }
        .preferredColorScheme(.dark)
        .tint(GoldTheme.gold)
        .presentationDragIndicator(.visible)
    }

    private func pressureLevelRow(_ level: MacroTreasuryPressureLevel) -> some View {
        let tint = level.color
        let isCurrent = currentLevel == level

        return VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 8) {
                Circle()
                    .fill(tint)
                    .frame(width: 8, height: 8)

                Text(level.label)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(GoldTheme.text)
                    .lineLimit(1)
                    .minimumScaleFactor(0.85)

                Text(level.rangeText)
                    .font(.caption.weight(.semibold))
                    .monospacedDigit()
                    .lineLimit(1)
                    .fixedSize()
                    .foregroundStyle(tint)
                    .padding(.horizontal, 7)
                    .padding(.vertical, 2)
                    .background(tint.opacity(0.14), in: GoldTheme.capsuleShape)

                Spacer(minLength: 4)

                if isCurrent {
                    Text(L10n.tr("当前区间"))
                        .font(.system(.caption, design: .rounded).weight(.semibold))
                        .lineLimit(1)
                        .fixedSize()
                        .foregroundStyle(GoldTheme.onGold)
                        .padding(.horizontal, 7)
                        .padding(.vertical, 2)
                        .background(tint, in: GoldTheme.capsuleShape)
                }
            }

            Text(level.guideDescription)
                .font(.footnote)
                .foregroundStyle(GoldTheme.textSecondary)
                .lineSpacing(3)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 12)
        .padding(.vertical, 9)
        .background(GoldTheme.background, in: GoldTheme.subCardShape)
        .overlay(
            GoldTheme.subCardShape.strokeBorder(
                isCurrent ? tint.opacity(0.45) : GoldTheme.cardStroke,
                lineWidth: 1
            )
        )
    }
}

// MARK: - 7. 宏观全景温度计说明 Sheet

struct MacroPanoramaThermometerGuideSheet: View {
    var disclaimer: String = MacroPresentation.defaultDisclaimer

    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 11) {
                    VStack(alignment: .leading, spacing: 8) {
                        HStack(spacing: 8) {
                            Label(L10n.tr("计算方法论"), systemImage: "slider.horizontal.3")
                                .font(.subheadline.bold())
                                .foregroundStyle(GoldTheme.gold)
                            Spacer(minLength: 4)
                            Text(MacroPanoramaThermometerGuideContent.badgeText)
                                .font(.caption.weight(.semibold))
                                .monospacedDigit()
                                .lineLimit(1)
                                .minimumScaleFactor(0.8)
                                .foregroundStyle(GoldTheme.goldSoft)
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .background(GoldTheme.gold.opacity(0.12), in: GoldTheme.capsuleShape)
                        }

                        Text(MacroPanoramaThermometerGuideContent.methodology)
                            .font(.subheadline)
                            .foregroundStyle(GoldTheme.text)
                            .lineSpacing(4)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .goldCard(padding: 14)

                    VStack(alignment: .leading, spacing: 8) {
                        Label(MacroPanoramaThermometerGuideContent.pillarRuleTitle, systemImage: "square.grid.2x2")
                            .font(.subheadline.bold())
                            .foregroundStyle(GoldTheme.gold)

                        Text(MacroPanoramaThermometerGuideContent.pillarRuleNote)
                            .font(.subheadline)
                            .foregroundStyle(GoldTheme.textSecondary)
                            .lineSpacing(4)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .goldCard(padding: 14)

                    disclaimerFooter(disclaimer)
                }
                .padding(.horizontal, 16)
                .padding(.top, 8)
                .padding(.bottom, 22)
            }
            .scrollIndicators(.hidden)
            .background(GoldTheme.background)
            .foregroundStyle(GoldTheme.text)
            .navigationTitle(MacroPanoramaThermometerGuideContent.title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button(L10n.tr("完成")) {
                        dismiss()
                    }
                    .fontWeight(.semibold)
                    .foregroundStyle(GoldTheme.gold)
                    .accessibilityIdentifier("macro.panoramaGuideSheet.doneButton")
                }
            }
        }
        .preferredColorScheme(.dark)
        .tint(GoldTheme.gold)
        .presentationDragIndicator(.visible)
    }

}

private func disclaimerFooter(_ text: String) -> some View {
    let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
    let resolved = (MacroLocalization.isChinese && !trimmed.isEmpty) ? trimmed : MacroPresentation.defaultDisclaimer
    return HStack(alignment: .top, spacing: 6) {
        Image(systemName: "info.circle")
            .font(.footnote)
            .foregroundStyle(GoldTheme.textFaint)
            .padding(.top, 2)
        Text(resolved)
            .font(.footnote)
            .foregroundStyle(GoldTheme.textFaint)
            .lineSpacing(3)
            .fixedSize(horizontal: false, vertical: true)
    }
    .padding(.horizontal, 4)
    .padding(.top, 2)
}

struct MacroRegimeWarnings: View {
    let regime: MacroRegime

    var body: some View {
        if regime.degraded || !regime.stalePillars.isEmpty {
            HStack(spacing: 8) {
                if regime.degraded { Text(L10n.tr("部分降级")) }
                if !regime.stalePillars.isEmpty { Text(L10n.tr("含陈旧指标")) }
            }
            .font(.caption.weight(.medium))
            .lineLimit(1)
            .foregroundStyle(GoldTheme.tempWarm)
            .padding(.horizontal, 9)
            .padding(.vertical, 4)
            .background(GoldTheme.tempWarm.opacity(0.12), in: GoldTheme.capsuleShape)
        }
    }
}

struct MacroRegimeBreakdown: View {
    let regime: MacroRegime

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            MacroRegimeWarnings(regime: regime)
            ForEach(regime.pillars, id: \.key) { pillar in
                HStack(alignment: .firstTextBaseline) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(MacroLocalization.pillarName(pillar))
                            .foregroundStyle(GoldTheme.text)
                        HStack {
                            Text(MacroDateParser.displayDay(pillar.asOf))
                            if pillar.stale == true || regime.stalePillars.contains(pillar.key) {
                                Text(L10n.tr("陈旧")).foregroundStyle(GoldTheme.tempWarm)
                            }
                        }
                        .font(.caption)
                    }
                    Spacer()
                    Text(pillar.weight.map { $0.formatted(.percent) } ?? "—")
                    Text(pillar.available == true ? pillar.score.map { String(format: "%.1f", $0) } ?? "—" : "—")
                        .fontWeight(.semibold)
                        .foregroundStyle(GoldTheme.text)
                        .frame(minWidth: 40, alignment: .trailing)
                }
                .font(.footnote)
                .monospacedDigit()
                .foregroundStyle(GoldTheme.textSecondary)
            }
        }
    }
}
