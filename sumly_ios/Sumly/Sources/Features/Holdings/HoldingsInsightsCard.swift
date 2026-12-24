import SwiftUI
import Charts

/// 按品类或品牌展示当前账本的持仓克重。
struct HoldingsInsightsSection: View {
    let records: [HoldingRecord]
    let currentGrams: Double
    let referencePrice: Double?
    let hideAmounts: Bool
    let onSelect: (HoldingRecord) -> Void

    @State private var grouping: HoldingsInsights.Grouping = .assetType

    private var entries: [HoldingsInsights.Entry] {
        records.map(\.insightEntry)
    }

    private var slices: [HoldingAllocationSlice] {
        HoldingsInsights.allocations(from: entries, grouping: grouping)
    }

    var body: some View {
        Group {
            if !slices.isEmpty {
                allocationCard
            }
        }
        .sensoryFeedback(.selection, trigger: grouping)
    }

    private var allocationCard: some View {
        VStack(alignment: .leading, spacing: 16) {
            VStack(spacing: 20) {
                if !hideAmounts {
                    Chart(Array(slices.enumerated()), id: \.element.id) { index, slice in
                        SectorMark(angle: .value(L10n.tr("克重"), slice.grams), innerRadius: .ratio(0.72))
                            .foregroundStyle(GoldAllocationBar.color(index))
                    }
                    .frame(width: 152, height: 152)
                    .overlay {
                        Text(GoldVaultSummary.formatGrams(currentGrams) + " g")
                            .font(.title3.weight(.semibold)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.6)
                            .frame(maxWidth: 100)
                    }
                    GoldAllocationBar(weights: slices.map(\.grams))
                } else {
                    Label(L10n.tr("隐私遮罩"), systemImage: "eye.slash").foregroundStyle(GoldTheme.textSecondary)
                }
            }.frame(maxWidth: .infinity).goldCard(padding: 22)
            HStack {
                Text(L10n.tr("持仓结构")).font(GoldTheme.sectionTitle)
                Spacer()
                ForEach(HoldingsInsights.Grouping.allCases) { mode in
                    Button(mode.localizedTitle) { grouping = mode }
                        .buttonStyle(GoldCapsuleStyle(isSelected: grouping == mode))
                }
            }
            let groups = Dictionary(grouping: records) {
                HoldingsInsights.allocationLabel(for: $0.insightEntry, grouping: grouping)
            }
            VStack(spacing: 0) {
                ForEach(Array(slices.enumerated()), id: \.element.id) { index, slice in
                    if index > 0 { Divider() }
                    let items = groups[slice.label] ?? []
                    DisclosureGroup {
                        ForEach(items) { record in
                            Button { onSelect(record) } label: {
                                HoldingRowView(record: record, result: GoldReturnCalculator.calculate(record.returnInput, referencePrice: referencePrice),
                                               hideAmounts: hideAmounts)
                            }.buttonStyle(.plain)
                        }
                    } label: {
                        categoryRow(slice: slice, index: index, items: items)
                    }.tint(GoldTheme.textSecondary)
                }
            }.padding(.horizontal, 16).goldCard(padding: 0)
        }
    }

    private func categoryRow(slice: HoldingAllocationSlice, index: Int, items: [HoldingRecord]) -> some View {
        let result = GoldReturnCalculator.aggregate(items.map(\.returnInput), referencePrice: referencePrice)
        return HStack {
            GoldTheme.circleShape.fill(GoldAllocationBar.color(index)).frame(width: 8, height: 8)
            VStack(alignment: .leading, spacing: 5) {
                Text(slice.label + (hideAmounts ? "" : "  " + GoldVaultSummary.formatGrams(slice.grams) + " g"))
                Text(L10n.tr("持有均价") + " " + GoldTheme.amount(slice.costPerGram, hidden: hideAmounts))
                    .font(.caption).foregroundStyle(GoldTheme.textSecondary)
            }
            Spacer()
            VStack(alignment: .trailing, spacing: 5) {
                Text(GoldTheme.amount(result?.profit, hidden: hideAmounts, signed: true))
                    .foregroundStyle(GoldTheme.change(result?.profit, hidden: hideAmounts))
                Text(hideAmounts ? "••%" : "\(Int((slice.gramShare * 100).rounded()))%")
                    .font(.caption).foregroundStyle(GoldTheme.textSecondary)
            }
        }.lineLimit(1).minimumScaleFactor(0.68).font(.subheadline).monospacedDigit().frame(minHeight: 65)
    }
}

struct GoldAllocationBar: View {
    let weights: [Double]

    static func color(_ index: Int) -> Color {
        let colors = GoldTheme.allocationPalette
        return colors[index % colors.count]
    }

    var body: some View {
        Canvas { context, size in
            let total = weights.reduce(0, +)
            guard total > 0 else { return }
            var x: CGFloat = 0
            for (index, weight) in weights.enumerated() {
                let width = size.width * weight / total
                let rect = CGRect(x: x, y: 0, width: max(0, width - 1), height: size.height)
                context.fill(Path(rect), with: .color(Self.color(index)))
                x += width
            }
        }.frame(height: 12).clipShape(GoldTheme.capsuleShape).accessibilityHidden(true)
    }
}
