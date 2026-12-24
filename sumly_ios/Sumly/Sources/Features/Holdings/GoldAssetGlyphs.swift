import SwiftUI

/// Compact type marker for secondary views without the type name.
struct GoldAssetGlyph: View {
    let type: GoldAssetType
    var size: CGFloat = 36
    var emphasized: Bool = true

    private var symbol: String {
        switch type {
        case .bean: "circle"
        case .bar: "rectangle"
        case .jewelry: "diamond"
        case .accumulation: "building.columns"
        case .other: "square.grid.2x2"
        }
    }

    var body: some View {
        Image(systemName: symbol)
            .font(.system(size: min(size * 0.66, 24), weight: .regular))
            .foregroundStyle(emphasized ? GoldTheme.gold : GoldTheme.textSecondary)
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}
