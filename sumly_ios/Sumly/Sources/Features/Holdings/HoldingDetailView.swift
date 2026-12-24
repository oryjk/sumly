import SwiftUI

struct HoldingDetailView: View {
    let record: HoldingRecord
    let model: HoldingsViewModel
    let marketBasis: GoldMarketBasis
    var membership: MembershipStore? = nil
    var remoteConfig: RemoteAppConfigStore? = nil
    var embeddedInNavigationStack: Bool = false
    @AppStorage("holdings.hideAmounts") private var hidden = false
    @Environment(\.dismiss) private var dismiss
    @State private var page: DetailPage?
    private enum DetailPage: String, Identifiable {
        case calculation, scenario, edit, alerts, sale, receipt
        var id: String { rawValue }
    }
    private var result: GoldReturnResult? { GoldReturnCalculator.calculate(record.returnInput, referencePrice: model.quote?.cnyPerGram) }
    private var displayedProfit: Double? {
        switch record.disposition {
        case "sold": record.disposalAmount - record.totalPurchaseCost
        case "gift": record.totalPurchaseCost
        default: result?.profit
        }
    }
    var body: some View {
        Group {
            if embeddedInNavigationStack {
                detailScroll
            } else {
                NavigationStack {
                    detailScroll
                        .toolbar { ToolbarItem(placement: .confirmationAction) { Button(L10n.tr("完成")) { dismiss() } } }
                }
            }
        }
        .presentationBackground(GoldTheme.background)
        .sheet(item: $page) { page in
            switch page {
            case .receipt: recordedReceipt
            case .calculation: GoldCalculationSheet(records: [record], quote: model.quote, basis: marketBasis, hideAmounts: hidden, quoteFailed: model.quoteFailed)
            case .scenario: GoldScenarioSheet(record: record, referencePrice: model.quote?.cnyPerGram)
            case .edit:
                AddHoldingSheet(
                    defaultUnitPrice: model.quote?.cnyPerGram,
                    marketBasis: marketBasis,
                    editing: record,
                    membership: membership,
                    remoteConfig: remoteConfig
                )
            case .alerts:
                HoldingAlertSheet(
                    record: record,
                    basis: marketBasis,
                    membership: membership,
                    remoteConfig: remoteConfig
                )
            case .sale: DisposeHoldingSheet(record: record)
            }
        }
    }

    private var recordedReceipt: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 10) {
                    Text(L10n.tr("记金 · 入库纪念卡")).font(.subheadline).foregroundStyle(GoldTheme.textSecondary)
                    Text(hidden ? "•••• g" : GoldVaultSummary.formatGrams(record.grams) + " g")
                        .font(GoldTheme.heroNumber).foregroundStyle(GoldTheme.gold)
                    Text(record.displayName).font(GoldTheme.sectionTitle)
                    Divider()
                    GoldValueRow(title: L10n.tr("购买日期"), value: HoldingsSelection.dateText(record.timestamp))
                    GoldValueRow(title: L10n.tr("购买单价"), value: GoldTheme.amount(record.unitPriceCNY, hidden: hidden))
                    GoldValueRow(title: L10n.tr("总投入"), value: GoldTheme.amount(record.totalPurchaseCost, hidden: hidden))
                    Divider()
                    GoldValueRow(title: L10n.tr("归属账本"), value: HoldingRecord.localizedBookName(record.bookName))
                }.goldCard(padding: 20).padding(GoldTheme.gutter)
            }
            .background(GoldTheme.background)
            .navigationTitle(L10n.tr("入库凭证")).navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button(L10n.tr("完成")) { page = nil } } }
        }
    }
    private func detailButton(_ title: String, _ icon: String, _ target: DetailPage) -> some View {
        Button { page = target } label: {
            HStack {
                Image(systemName: icon).frame(width: 23).foregroundStyle(GoldTheme.textSecondary)
                Text(title)
                Spacer()
                Image(systemName: "chevron.right").font(.caption).foregroundStyle(GoldTheme.textFaint)
            }.font(.subheadline).frame(minHeight: 54).contentShape(Rectangle())
        }.buttonStyle(.plain)
    }
    private var detailScroll: some View {
        let assetLabel = GoldAssetType(rawValue: record.assetType)?.displayName ?? record.assetType
        let holdDays = max(0, Calendar.current.dateComponents([.day], from: record.timestamp, to: .now).day ?? 0)
        return ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                VStack(spacing: 8) {
                    Text(record.brand.isEmpty ? record.displayName : record.displayName + " · " + assetLabel)
                        .font(GoldTheme.sectionTitle)
                    Text(L10n.fmt("%@ · %@ 购入 · 持有 %lld 天", assetLabel, HoldingsSelection.dateText(record.timestamp), Int64(holdDays)))
                        .font(GoldTheme.caption).foregroundStyle(GoldTheme.textSecondary)
                    if let holder = record.holdingHolder { HoldingHolderBadge(holder: holder) }
                    Divider().padding(.vertical, 8)
                    HStack {
                        if record.disposition == "holding" {
                            GoldMetric(label: L10n.tr("账面价值"), value: GoldTheme.amount(result?.bookValue, hidden: hidden))
                        }
                        Spacer()
                        GoldMetric(label: record.disposition == "sold" ? L10n.tr("实际盈亏") : record.disposition == "gift" ? L10n.tr("赠送成本") : L10n.tr("真实盈亏"),
                                   value: GoldTheme.amount(displayedProfit, hidden: hidden, signed: record.disposition != "gift"),
                                   color: record.disposition == "gift" ? GoldTheme.text : GoldTheme.change(displayedProfit, hidden: hidden))
                    }
                }.goldCard(padding: 20)
                Text(L10n.tr("买入信息")).font(GoldTheme.sectionTitle)
                VStack(spacing: 0) {
                    GoldValueRow(title: L10n.tr("购入克重"), value: hidden ? "••••" : GoldVaultSummary.formatGrams(record.grams) + " g")
                    Divider()
                    GoldValueRow(title: L10n.tr("购买单价"), value: GoldTheme.amount(record.unitPriceCNY, hidden: hidden))
                    Divider()
                    GoldValueRow(title: L10n.tr("工费及其他费用"), value: GoldTheme.amount(record.laborFee + record.extraFee, hidden: hidden))
                    Divider()
                    GoldValueRow(title: L10n.tr("总投入"), value: GoldTheme.amount(record.totalPurchaseCost, hidden: hidden))
                    Divider()
                    GoldValueRow(title: L10n.tr("保本价 / 克"), value: GoldTheme.amount(result?.breakEvenPrice, hidden: hidden))
                    Divider()
                    GoldValueRow(title: L10n.tr("备注"), value: hidden ? "••••" : (record.note.isEmpty ? "—" : record.note))
                }.padding(.horizontal, 16).goldCard(padding: 0)
                if record.disposition == "holding" {
                    VStack(spacing: 0) {
                        detailButton(L10n.tr("价格提醒"), "bell", .alerts)
                        Divider()
                        detailButton(L10n.tr("入库凭证"), "book", .receipt)
                        Divider()
                        detailButton(L10n.tr("情景测算"), "slider.horizontal.3", .scenario)
                        Divider()
                        detailButton(L10n.tr("怎么算的？"), "info.circle", .calculation)
                    }.padding(.horizontal, 16).goldCard(padding: 0)
                }
                if record.disposition != "gift" {
                    GoldProfitBreakdownCard(breakdown: record.disposition == "sold"
                        ? GoldProfitBreakdown.sale(totalCost: record.totalPurchaseCost, proceeds: record.disposalAmount)
                        : GoldProfitBreakdown.estimate([record.returnInput], referencePrice: model.quote?.cnyPerGram),
                        records: [record], hidden: hidden, actual: record.disposition == "sold", showTotal: false, unconfiguredRecovery: record.disposition == "holding" && record.returnInput.rule.isDefault)
                }
                if record.disposition == "holding" {
                    VStack(spacing: 0) {
                        GoldValueRow(title: L10n.tr("现在卖预计到手"), value: GoldTheme.amount(result?.proceeds, hidden: hidden))
                        Divider()
                        GoldValueRow(title: L10n.tr("真实收益率"), value: GoldReturnPresentation.percent(result?.profitPercent, hidden: hidden))
                        Divider()
                        GoldValueRow(title: L10n.tr("预计回收单价 / g"), value: GoldTheme.amount(result?.recoveryUnitPrice, hidden: hidden))
                    }.padding(.horizontal, 16).goldCard(padding: 0)
                    Text(GoldReturnPresentation.status(price: model.quote?.cnyPerGram, breakEven: result?.breakEvenPrice, hidden: hidden))
                        .font(.subheadline).foregroundStyle(GoldTheme.gold)
                    Text(GoldReturnPresentation.quoteStatus(model.quote, basis: marketBasis, failed: model.quoteFailed))
                        .font(.subheadline).foregroundStyle(GoldTheme.textSecondary)
                    Text(L10n.tr("预计到手受纯度与回收规则影响，真实成交价以渠道报价为准。"))
                        .font(.subheadline).foregroundStyle(GoldTheme.textSecondary)
                }
                if record.disposition != "holding" { Text(record.disposition == "sold" ? L10n.tr("这笔黄金已卖出，已从当前持仓中移除。") : L10n.tr("这笔黄金已赠送，已从当前持仓中移除。")).foregroundStyle(GoldTheme.gold) }
            }.padding(GoldTheme.gutter).foregroundStyle(GoldTheme.text)
        }.background(GoldTheme.background)
            .safeAreaInset(edge: .bottom) {
                if record.disposition == "holding" {
                HStack(spacing: 12) {
                    Button(L10n.tr("编辑记录")) { page = .edit }
                        .font(.subheadline.weight(.semibold)).foregroundStyle(GoldTheme.gold)
                        .frame(maxWidth: .infinity, minHeight: 50).background(GoldTheme.tabBarHighlight, in: GoldTheme.actionShape)
                    Button(L10n.tr("赠送 / 卖出")) { page = .sale }.buttonStyle(GoldPrimaryButtonStyle())
                }.padding(.horizontal, GoldTheme.gutter).padding(.vertical, 10).background(GoldTheme.background)
                }
            }
            .navigationTitle(L10n.tr("持仓详情")).navigationBarTitleDisplayMode(.inline)
            .toolbar(.visible, for: .navigationBar)
    }
}

struct HoldingPortfolioSheet: View {
    let records: [HoldingRecord]
    let model: HoldingsViewModel
    let basis: GoldMarketBasis
    var membership: MembershipStore? = nil
    var remoteConfig: RemoteAppConfigStore? = nil
    @AppStorage("holdings.hideAmounts") private var hidden = false
    @Environment(\.dismiss) private var dismiss
    @State private var selected: HoldingRecord?
    @State private var explanation = false
    @State private var profitBreakdown = false
    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    let result = model.returns(for: records)
                    HoldingsInsightsSection(records: records, currentGrams: result?.grams ?? 0,
                                            referencePrice: model.quote?.cnyPerGram, hideAmounts: hidden,
                                            onSelect: { selected = $0 })
                    GoldResultMetric(title: L10n.tr("现在卖预计到手 · 估算"), value: GoldReturnPresentation.money(result?.proceeds, hidden: hidden), color: GoldTheme.gold)
                    Button { profitBreakdown = true } label: {
                    GoldResultMetric(title: L10n.tr("真实盈亏 · 查看来源 ›"), value: GoldReturnPresentation.money(result?.profit, hidden: hidden, signed: true), color: (result?.profit ?? 0) >= 0 ? GoldTheme.up : GoldTheme.down)
                    }.buttonStyle(.plain)
                    HStack {
                        GoldResultMetric(title: L10n.tr("总投入"), value: GoldReturnPresentation.money(result?.totalCost, hidden: hidden))
                        GoldResultMetric(title: L10n.tr("组合真实保本价 / g"), value: GoldReturnPresentation.money(result?.breakEvenPrice, hidden: hidden))
                    }
                    GoldResultMetric(title: L10n.tr("今日盈亏"), value: GoldTheme.amount(result?.todayChange, hidden: hidden, signed: true),
                                     color: GoldTheme.change(result?.todayChange, hidden: hidden))
                    Text(GoldReturnPresentation.quoteStatus(model.quote, basis: basis, failed: model.quoteFailed))
                        .font(.footnote).foregroundStyle(GoldTheme.textSecondary)
                    Button(L10n.tr("怎么算的？")) { explanation = true }.foregroundStyle(GoldTheme.gold).frame(minHeight: 44)
                    ForEach(records) { record in
                        Button { selected = record } label: {
                            HoldingRowView(record: record, result: GoldReturnCalculator.calculate(record.returnInput, referencePrice: model.quote?.cnyPerGram), hideAmounts: hidden)
                        }.buttonStyle(.plain)
                    }
                }.padding(GoldTheme.gutter)
            }.background(GoldTheme.background).navigationTitle(L10n.tr("持仓分析")).navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .confirmationAction) { Button(L10n.tr("完成")) { dismiss() } } }
        }.sheet(item: $selected) {
            HoldingDetailView(
                record: $0,
                model: model,
                marketBasis: basis,
                membership: membership,
                remoteConfig: remoteConfig
            )
        }
            .sheet(isPresented: $profitBreakdown) { GoldProfitBreakdownSheet(records: records, quote: model.quote, basis: basis, hidden: hidden, quoteFailed: model.quoteFailed) }
            .sheet(isPresented: $explanation) { GoldCalculationSheet(records: records, quote: model.quote, basis: basis, hideAmounts: hidden, quoteFailed: model.quoteFailed) }
    }
}
