import SwiftUI
struct HoldingHolderAvatar: View {
    let holder: HoldingHolder
    var size: CGFloat = 24
    var emphasized: Bool = true

    var body: some View {
        Text(String(holder.displayName.prefix(1)))
            .font(.system(size: size * 0.46, weight: .medium))
            .foregroundStyle(emphasized ? GoldTheme.gold : GoldTheme.textSecondary)
            .frame(width: size, height: size)
            .background(emphasized ? GoldTheme.tabBarHighlight : GoldTheme.calendarCell, in: GoldTheme.circleShape)
            .accessibilityLabel(holder.displayName)
    }
}
struct HoldingHolderBadge: View {
    let holder: HoldingHolder

    var body: some View {
        HStack(spacing: 6) {
            HoldingHolderAvatar(holder: holder, size: 20, emphasized: true)
            Text(holder.ownershipLabel)
                .font(.caption.weight(.semibold))
                .foregroundStyle(GoldTheme.text)
                .lineLimit(1)
        }
        .padding(.leading, 4)
        .padding(.trailing, 10)
    }
}

struct HoldingHolderSelectorCard: View {
    @Binding var selected: HoldingHolder?

    var body: some View {
        Menu {
            Button(L10n.tr("自己持有")) { selected = nil }
            ForEach(HoldingHolder.allCases) { holder in
                Button { selected = holder } label: {
                    if selected == holder { Label(holder.displayName, systemImage: "checkmark") }
                    else { Text(holder.displayName) }
                }
            }
        } label: {
            HStack {
                Text(L10n.tr("在谁手上"))
                Spacer()
                Text(selected?.ownershipLabel ?? L10n.tr("自己持有")).foregroundStyle(GoldTheme.textSecondary)
                Image(systemName: "chevron.down").font(.caption)
            }
            .font(.subheadline).foregroundStyle(GoldTheme.text).goldCard()
        }
    }
}
