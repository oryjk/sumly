import SwiftUI

struct GoldCalculatorSheet: View {
    let quote: GoldQuote?
    let quoteFailed: Bool
    let marketBasis: GoldMarketBasis
    let membership: MembershipStore?
    let remoteConfig: RemoteAppConfigStore?
    @Environment(\.dismiss) private var dismiss
    @State private var draft: HoldingDraft
    @State private var rules = false
    @State private var saving = false
    @State private var saved = false
    @State private var didTrackOpen = false
    @AppStorage("holdings.hideAmounts") private var hidden = false

    init(
        quote: GoldQuote?,
        quoteFailed: Bool = false,
        marketBasis: GoldMarketBasis,
        membership: MembershipStore? = nil,
        remoteConfig: RemoteAppConfigStore? = nil
    ) {
        self.quote = quote
        self.quoteFailed = quoteFailed
        self.marketBasis = marketBasis
        self.membership = membership
        self.remoteConfig = remoteConfig
        var draft = HoldingDraft()
        draft.priceText = quote.map { String($0.cnyPerGram) } ?? ""
        _draft = State(initialValue: draft)
    }

    init(
        model: HoldingsViewModel,
        marketBasis: GoldMarketBasis,
        membership: MembershipStore? = nil,
        remoteConfig: RemoteAppConfigStore? = nil
    ) {
        self.init(
            quote: model.quote,
            quoteFailed: model.quoteFailed,
            marketBasis: marketBasis,
            membership: membership,
            remoteConfig: remoteConfig
        )
    }

    private var result: GoldReturnResult? { draft.input.flatMap { GoldReturnCalculator.calculate($0, referencePrice: quote?.cnyPerGram) } }
    private func inputRow(_ title: String, text: Binding<String>, unit: String) -> some View {
        HStack {
            Text(title).layoutPriority(1)
            TextField("0.00", text: text).keyboardType(.decimalPad).multilineTextAlignment(.trailing)
                .font(GoldTheme.number).accessibilityLabel(title)
            Text(unit).font(GoldTheme.caption).foregroundStyle(GoldTheme.textSecondary)
        }.font(.subheadline).frame(minHeight: 52)
    }
    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    GoldAssetSelector(selected: draft.assetType) { draft.assetType = $0 }
                    GoldWeightInput(draft: $draft, fallbackUnitPrice: quote?.cnyPerGram)
                    VStack(spacing: 0) {
                        inputRow(L10n.tr("购买单价"), text: $draft.priceText, unit: L10n.tr("元/克"))
                        Divider()
                        HStack {
                            Menu {
                                Button(L10n.tr("按克")) { draft.laborPerGram = true }
                                Button(L10n.tr("总额")) { draft.laborPerGram = false }
                            } label: { Image(systemName: "chevron.down").font(.caption) }
                            .accessibilityLabel(L10n.tr("工费方式"))
                            inputRow(L10n.tr("工费方式"), text: $draft.laborText, unit: draft.laborPerGram ? L10n.tr("元/克") : L10n.tr("元"))
                        }
                        Divider()
                        GoldValueRow(title: L10n.tr("卖出参考价"), value: quote?.cnyPerGram.moneyText ?? "—")
                    }.padding(.horizontal, 16).goldCard(padding: 0)
                    DisclosureGroup(isExpanded: $rules) {
                        VStack(spacing: 14) {
                            GoldInputField(title: L10n.tr("纯度（%）"), text: $draft.purityText)
                            GoldInputField(title: L10n.tr("其他成本（元）"), text: $draft.otherText)
                            GoldRecoveryFields(draft: $draft)
                        }.padding(.top, 12)
                    } label: {
                        Text(draft.input?.rule.isDefault == false ? L10n.tr("用户自定义回收估算 · 查看参数") : L10n.tr("当前使用 Sumly 默认回收估算"))
                            .font(.subheadline).foregroundStyle(GoldTheme.gold)
                    }
                    Text(L10n.tr("试算结果")).font(GoldTheme.sectionTitle)
                    VStack(spacing: 0) {
                        GoldValueRow(title: L10n.tr("买入总成本（元）"), value: GoldTheme.amount(result?.totalCost, hidden: hidden))
                        Divider()
                        GoldValueRow(title: L10n.tr("保本价 / 克"), value: GoldTheme.amount(result?.breakEvenPrice, hidden: hidden))
                        Divider()
                        GoldValueRow(title: L10n.tr("现在卖预计到手"), value: GoldTheme.amount(result?.proceeds, hidden: hidden))
                        Divider()
                        GoldValueRow(title: L10n.tr("预计盈亏"), value: GoldTheme.amount(result?.profit, hidden: hidden, signed: true),
                                     color: GoldTheme.change(result?.profit, hidden: hidden))
                        if rules {
                            Divider()
                            GoldValueRow(title: L10n.tr("综合买入成本 / g"), value: GoldTheme.amount(result?.comprehensiveUnitCost, hidden: hidden))
                            Divider()
                            GoldValueRow(title: L10n.tr("当前买入溢价 / g"), value: GoldTheme.amount(result?.premiumPerGram, hidden: hidden, signed: true))
                        }
                    }.padding(.horizontal, 16).goldCard(padding: 0)
                    if let result {
                        Text(hidden ? L10n.tr("回本所需涨幅 ••••") : result.requiredRisePercent.map { $0 > 0 ? L10n.fmt("当前参考价还需上涨约 %@%%", $0.moneyText) : L10n.tr("当前参考价已达到预计保本线") } ?? L10n.tr("暂无参考金价，保本价仍可计算"))
                            .font(.subheadline).foregroundStyle(GoldTheme.text)
                    } else { Text(L10n.tr("填写有效克重与报价，结果立即更新。")) .font(.footnote).foregroundStyle(GoldTheme.textSecondary) }
                    Text(GoldReturnPresentation.quoteStatus(quote, basis: marketBasis, failed: quoteFailed)).font(.subheadline).foregroundStyle(GoldTheme.textSecondary)
                    Text(L10n.tr("以上为估算，不代表渠道报价或购买建议。")) .font(.subheadline).foregroundStyle(GoldTheme.textSecondary)
                }.padding(GoldTheme.gutter)
            }.background(GoldTheme.background)
                .goldKeyboardDismissable(showToolbar: false)
                .safeAreaInset(edge: .bottom, spacing: 0) {
                    GoldKeyboardActionBar {
                        HStack {
                            GoldMetric(label: L10n.tr("买入总成本（元）"), value: GoldTheme.amount(result?.totalCost, hidden: hidden))
                                .frame(maxWidth: .infinity, alignment: .leading)
                            Button(L10n.tr("保存为持仓")) { saving = true }
                                .buttonStyle(GoldPrimaryButtonStyle())
                                .disabled(result == nil).opacity(result == nil ? 0.5 : 1)
                        }
                    }
                }
                .navigationTitle(L10n.tr("买前算一算")).navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .cancellationAction) { Button(L10n.tr("关闭")) { dismiss() } } }
        }.presentationBackground(GoldTheme.background)
            .onAppear {
                if !didTrackOpen {
                    didTrackOpen = true
                    ProductEventTracker.track(.calculatorOpened)
                }
            }
            .sheet(isPresented: $saving, onDismiss: { if saved { dismiss() } }) {
                AddHoldingSheet(
                    defaultUnitPrice: quote?.cnyPerGram,
                    marketBasis: marketBasis,
                    seed: draft,
                    membership: membership,
                    remoteConfig: remoteConfig,
                    onSaved: {
                        if !saved {
                            saved = true
                            ProductEventTracker.track(.calculatorSavedToHolding)
                        }
                    }
                )
            }
    }
}
