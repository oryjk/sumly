import SwiftUI
import Charts

/// 持仓洞察区：持仓结构分布（Swift Charts 环形图，默认折叠保持持有页轻盈）。
struct HoldingsInsightsSection: View {
    let records: [HoldingRecord]
    let currentGrams: Double
    let referencePrice: Double?
    let hideAmounts: Bool

    @AppStorage("holdings.allocationExpanded") private var expanded: Bool = false
    @State private var grouping: HoldingsInsights.Grouping = .assetType

    private var entries: [HoldingsInsights.Entry] {
        records.map(\.insightEntry)
    }

    private var slices: [HoldingAllocationSlice] {
        HoldingsInsights.allocations(from: entries, grouping: grouping)
    }

    private static let palette: [Color] = [
        GoldTheme.gold,
        GoldTheme.goldSoft,
        GoldTheme.up,
        GoldTheme.down,
        GoldTheme.textSecondary
    ]

    var body: some View {
        Group {
            if !slices.isEmpty {
                allocationCard
            }
        }
        .sensoryFeedback(.selection, trigger: grouping)
    }

    private var allocationCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Button {
                    withAnimation(.easeInOut(duration: 0.2)) { expanded.toggle() }
                } label: {
                    HStack(spacing: 6) {
                        Label(L10n.tr("持仓结构"), systemImage: "chart.pie.fill")
                            .font(.subheadline.bold())
                            .foregroundStyle(GoldTheme.text)
                        Image(systemName: expanded ? "chevron.up" : "chevron.down")
                            .font(.caption2.weight(.bold))
                            .foregroundStyle(GoldTheme.textSecondary)
                    }
                    .frame(minHeight: 32)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)

                Spacer()

                if expanded {
                    HStack(spacing: 4) {
                        ForEach(HoldingsInsights.Grouping.allCases) { mode in
                            Button {
                                withAnimation(.easeInOut(duration: 0.18)) { grouping = mode }
                            } label: {
                                Text(mode.localizedTitle)
                                    .font(.caption2.weight(.semibold))
                                    .foregroundStyle(grouping == mode ? GoldTheme.onGold : GoldTheme.textSecondary)
                                    .padding(.horizontal, 9)
                                    .frame(height: 26)
                                    .background(grouping == mode ? GoldTheme.gold : GoldTheme.background, in: GoldTheme.capsuleShape)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
            }

            if expanded {
                HStack(alignment: .center, spacing: 16) {
                    Chart(Array(slices.enumerated()), id: \.element.id) { index, slice in
                        SectorMark(
                            angle: .value(L10n.tr("克重"), slice.grams),
                            innerRadius: .ratio(0.62),
                            angularInset: 1.5
                        )
                        .cornerRadius(4)
                        .foregroundStyle(color(at: index))
                    }
                    .frame(width: 96, height: 96)
                    .overlay {
                        VStack(spacing: 2) {
                            Text(L10n.fmt("%lld类", Int64(slices.count)))
                                .font(.caption2.bold())
                                .foregroundStyle(GoldTheme.text)
                            Text(hideAmounts ? "••g" : "\(currentGrams.formatted(.number.precision(.fractionLength(0...1))))g")
                                .font(.system(size: 10, weight: .semibold, design: .rounded))
                                .monospacedDigit()
                                .foregroundStyle(GoldTheme.goldSoft)
                                .lineLimit(1)
                                .minimumScaleFactor(0.7)
                        }
                    }

                    VStack(alignment: .leading, spacing: 8) {
                        ForEach(Array(slices.prefix(4).enumerated()), id: \.element.id) { index, slice in
                            HStack(spacing: 8) {
                                Circle()
                                    .fill(color(at: index))
                                    .frame(width: 8, height: 8)
                                Text(slice.label)
                                    .font(.caption.weight(.medium))
                                    .foregroundStyle(GoldTheme.text)
                                    .lineLimit(1)
                                Spacer(minLength: 4)
                                Text(hideAmounts ? "••%" : "\(Int((slice.gramShare * 100).rounded()))%")
                                    .font(.caption.weight(.semibold))
                                    .monospacedDigit()
                                    .foregroundStyle(GoldTheme.goldSoft)
                                Text(hideAmounts ? "••g" : "\(slice.grams.formatted(.number.precision(.fractionLength(0...2))))g")
                                    .font(.caption2)
                                    .monospacedDigit()
                                    .foregroundStyle(GoldTheme.textSecondary)
                            }
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(GoldTheme.card, in: GoldTheme.holdingsCardShape)
        .overlay(GoldTheme.holdingsCardShape.strokeBorder(GoldTheme.cardStroke, lineWidth: 1))
    }

    private func color(at index: Int) -> Color {
        Self.palette[index % Self.palette.count]
    }
}
