import SwiftUI

// MARK: - 颜色令牌

extension Color {
    init(hex: UInt32) {
        self.init(
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255
        )
    }
}

/// iOS 端「深色 + 金」行情主题令牌。
/// 首页视觉对齐参考稿：近黑底、金黄强调、胶囊控件、大号无衬线数字。
/// 颜色/形状只允许引用本令牌，禁止在页面里散落硬编码。
enum GoldTheme {
    // 底色与卡片
    static let background = Color(hex: 0x0F1115)
    static let card = Color(hex: 0x1A1D23)
    static let calendarCell = Color(hex: 0x242830)
    static let cardStroke = Color.white.opacity(0.08)

    static let gutter: CGFloat = 20
    static let selectedSurface = Color(hex: 0x393D45)
    static let positiveCell = Color(hex: 0x40282D)
    static let negativeCell = Color(hex: 0x17362F)
    static let actionShape = RoundedRectangle(cornerRadius: 13, style: .continuous)
    static let tileShape = RoundedRectangle(cornerRadius: 9, style: .continuous)
    static let pageTitle = Font.system(size: 26, weight: .bold)
    static let number = Font.system(size: 16, weight: .semibold).monospacedDigit()
    static let caption = Font.system(size: 13)
    static let sectionTitle = Font.system(size: 17, weight: .semibold)
    static let heroNumber = Font.system(size: 40, weight: .semibold).monospacedDigit()

    // 强调
    static let gold = Color(hex: 0xF6C666)
    static let goldSoft = Color(hex: 0xFFE1A3)
    static let onGold = Color(hex: 0x241B0E)

    // 文字
    static let text = Color(hex: 0xF5F5F7)
    static let textSecondary = Color(hex: 0xA8AEBC)
    static let textFaint = Color(hex: 0x9097A5)

    // 涨跌（国内习惯：红涨绿跌）
    static let up = Color(hex: 0xFF8178)
    static let down = Color(hex: 0x56D9AC)

    // 温度与宏观语义色
    static let tempFreezing = Color(hex: 0x56B4E9)
    static let tempCool = Color(hex: 0x48D5A0)
    static let tempNeutral = Color(hex: 0xFFE1A3)
    static let tempWarm = Color(hex: 0xF59E0B)
    static let tempHot = Color(hex: 0xFF7474)

    // 图表
    static let gridline = Color.white.opacity(0.06)
    static let chartSecondary = Color(hex: 0x56B4E9)
    static let chartTertiary = Color(hex: 0xF59E0B)

    static let holdingsCardShape = RoundedRectangle(cornerRadius: 16, style: .continuous)
    static let holdingPriceShape = UnevenRoundedRectangle(topLeadingRadius: 16, bottomLeadingRadius: 0, bottomTrailingRadius: 13, topTrailingRadius: 0)
    static let capsuleShape = Capsule()
    static let circleShape = Circle()
    static let cardShape = RoundedRectangle(cornerRadius: 16, style: .continuous)
    static let subCardShape = RoundedRectangle(cornerRadius: 12, style: .continuous)
    static let badgeShape = RoundedRectangle(cornerRadius: 8, style: .continuous)
    static let rangeShape = RoundedRectangle(cornerRadius: 8, style: .continuous)
    static let serviceText = Color(hex: 0xCBD0DA)
    static let serviceStroke = Color.white.opacity(0.075)
    static let chartFill = gold.opacity(0.11)
    static let allocationPalette = [gold, Color(hex: 0xD68A56), goldSoft, Color(hex: 0x999FD2), textSecondary]

    // 底部悬浮导航栏
    static let tabBarSurface = calendarCell.opacity(0.97)
    static let tabBarHighlight = gold.opacity(0.12)
    static let tabBarShadow = Color.black.opacity(0.36)
    static let addButtonShadow = gold.opacity(0.17)
}

/// 参考稿的圆钱袋轮廓，与购物袋图标区分。
struct GoldMoneyBagShape: Shape {
    func path(in rect: CGRect) -> Path {
        var p = Path()
        p.move(to: CGPoint(x: 0.29, y: 0.04))
        p.addQuadCurve(to: CGPoint(x: 0.5, y: 0.055), control: CGPoint(x: 0.34, y: -0.01))
        p.addQuadCurve(to: CGPoint(x: 0.73, y: 0.04), control: CGPoint(x: 0.66, y: -0.015))
        p.addQuadCurve(to: CGPoint(x: 0.67, y: 0.24), control: CGPoint(x: 0.82, y: 0.16))
        p.addQuadCurve(to: CGPoint(x: 0.32, y: 0.24), control: CGPoint(x: 0.5, y: 0.29))
        p.addQuadCurve(to: CGPoint(x: 0.29, y: 0.04), control: CGPoint(x: 0.2, y: 0.14))
        p.closeSubpath()
        p.move(to: CGPoint(x: 0.32, y: 0.33))
        p.addQuadCurve(to: CGPoint(x: 0.68, y: 0.33), control: CGPoint(x: 0.5, y: 0.37))
        p.addCurve(to: CGPoint(x: 0.88, y: 0.85),
                   control1: CGPoint(x: 0.78, y: 0.47), control2: CGPoint(x: 0.96, y: 0.72))
        p.addQuadCurve(to: CGPoint(x: 0.7, y: 0.98), control: CGPoint(x: 0.86, y: 0.98))
        p.addLine(to: CGPoint(x: 0.3, y: 0.98))
        p.addQuadCurve(to: CGPoint(x: 0.12, y: 0.85), control: CGPoint(x: 0.14, y: 0.98))
        p.addCurve(to: CGPoint(x: 0.32, y: 0.33),
                   control1: CGPoint(x: 0.04, y: 0.72), control2: CGPoint(x: 0.22, y: 0.47))
        p.closeSubpath()
        return p.applying(CGAffineTransform(scaleX: rect.width, y: rect.height))
    }
}

// MARK: - 容器修饰符

extension View {
    func goldSummarySurface() -> some View {
        background(GoldTheme.card, in: GoldTheme.holdingsCardShape)
    }

    func goldCard(padding: CGFloat = 16) -> some View {
        self.padding(padding).background(GoldTheme.card, in: GoldTheme.cardShape)
    }

    func goldHeader() -> some View {
        font(GoldTheme.pageTitle).foregroundStyle(GoldTheme.text)
            .lineLimit(1).minimumScaleFactor(0.72)
            .frame(maxWidth: .infinity, minHeight: 60, alignment: .leading)
    }

}

struct GoldShortcut: View {
    let label: String
    let symbol: String

    init(_ label: String, symbol: String) {
        self.label = label
        self.symbol = symbol
    }

    var body: some View {
        VStack(spacing: 7) {
            Image(systemName: symbol).font(.system(size: 20)).frame(height: 23)
            Text(label).font(.caption).lineLimit(1).minimumScaleFactor(0.68)
        }
        .foregroundStyle(GoldTheme.serviceText)
        .frame(maxWidth: .infinity, minHeight: 59)
        .contentShape(Rectangle())
    }
}

struct GoldMetric: View {
    let label: String
    let value: String
    var color = GoldTheme.text
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(.caption).foregroundStyle(GoldTheme.textSecondary)
            Text(value).font(GoldTheme.number).foregroundStyle(color)
        }
        .lineLimit(1).minimumScaleFactor(0.62)
        .accessibilityElement(children: .combine)
    }
}

struct GoldCapsuleStyle: ButtonStyle {
    var isSelected = false
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.subheadline.weight(isSelected ? .semibold : .medium))
            .lineLimit(1).minimumScaleFactor(0.75)
            .foregroundStyle(isSelected ? GoldTheme.gold : GoldTheme.textSecondary)
            .padding(.horizontal, 12).frame(minHeight: 35)
            .background(isSelected ? GoldTheme.tabBarHighlight : Color.clear, in: GoldTheme.rangeShape)
            .opacity(configuration.isPressed ? 0.7 : 1)
    }
}

struct GoldPrimaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var enabled
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.callout.weight(.semibold))
            .foregroundStyle(GoldTheme.onGold)
            .frame(maxWidth: .infinity, minHeight: 50)
            .background(GoldTheme.gold, in: GoldTheme.actionShape)
            .opacity(enabled ? (configuration.isPressed ? 0.78 : 1) : 0.45)
    }
}
