import SwiftUI
import SwiftData
import StoreKit

struct AddHoldingSheet: View {
    private static let detailsParamsAnchorID = "holding.details.params"

    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.requestReview) private var requestReview
    @Query(sort: \HoldingRecord.timestamp, order: .reverse) private var existingRecords: [HoldingRecord]
    let marketBasis: GoldMarketBasis
    private let membership: MembershipStore?
    private let remoteConfig: RemoteAppConfigStore?
    @State private var draft: HoldingDraft
    @State private var purchasePrice: HoldingPurchasePriceModel
    @State private var timestamp: Date
    @State private var advanced: Bool
    @State private var selectedSubPreset: HoldingAssetSubPreset?
    @State private var selectedBook: String
    @State private var showsTotal = false
    @State private var detailsFocusPulse = 0
    @State private var pendingExpandScroll = false
    @State private var highlightDetailsDrawer = false
    @State private var receipt: HoldingReceiptSnapshot?
    @State private var paywallTrigger: PaywallTrigger?
    @State private var shouldPromptReviewAfterReceipt = false
    private let targetBook: String?
    private let editing: HoldingRecord?
    private let legacyPresence: HoldingAssetFormLegacyPresence
    private let onSaved: (() -> Void)?
    @AppStorage("holdings.currentBook") private var book = "默认账本"
    @AppStorage("holdings.books") private var savedBooks = "默认账本"
    @State private var errorMessage: String?

    private var recentBrands: [String] {
        HoldingsInsights.recentTags(from: existingRecords.map(\.insightEntry), keyPath: \.brand)
    }
    private var recentChannels: [String] {
        HoldingsInsights.recentTags(from: existingRecords.map(\.insightEntry), keyPath: \.channel)
    }
    private var availableBooks: [String] {
        Array(Set(savedBooks.components(separatedBy: "\n") + existingRecords.map(\.bookName) + [selectedBook, book, "默认账本"]))
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
            .sorted()
    }

    init(defaultUnitPrice: Double?, date: Date = .now, book: String? = nil, marketBasis: GoldMarketBasis = .domestic,
         editing: HoldingRecord? = nil, seed: HoldingDraft? = nil, initiallyExpanded: Bool? = nil,
         membership: MembershipStore? = nil, remoteConfig: RemoteAppConfigStore? = nil, onSaved: (() -> Void)? = nil) {
        targetBook = book
        self.editing = editing
        self.legacyPresence = editing.map(HoldingAssetFormLegacyPresence.init(record:)) ?? .none
        self.membership = membership
        self.remoteConfig = remoteConfig
        self.onSaved = onSaved
        self.marketBasis = marketBasis

        let day = editing?.timestamp ?? min(date, .now)
        _timestamp = State(initialValue: day)
        _advanced = State(initialValue: initiallyExpanded ?? (editing != nil))

        var values: HoldingDraft
        if let editing {
            values = HoldingDraft(record: editing)
        } else if let seed {
            values = seed
        } else {
            values = HoldingDraft()
            values.selectAssetType(.bar, applyDefaults: true)
        }

        let priceModel = HoldingPurchasePriceModel(
            date: day,
            basis: marketBasis,
            initialPrice: defaultUnitPrice,
            service: BackendGoldPriceService(instrumentID: marketBasis.instrumentID)
        )
        if editing != nil || seed != nil {
            priceModel.editPrice(values.priceText)
        } else if !priceModel.priceText.isEmpty {
            values.priceText = priceModel.priceText
            values.syncCalculatedTotal()
        }
        _draft = State(initialValue: values)
        _purchasePrice = State(initialValue: priceModel)

        let initialBook = editing?.bookName
            ?? book
            ?? UserDefaults.standard.string(forKey: "holdings.currentBook")
            ?? "默认账本"
        _selectedBook = State(initialValue: initialBook)
    }

    private var result: GoldReturnResult? {
        draft.input.flatMap { GoldReturnCalculator.calculate($0, referencePrice: nil) }
    }

    var body: some View {
        NavigationStack {
            ScrollViewReader { scrollProxy in
                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        assetTypeSelector
                        coreInputCard {
                            focusDetailsParameters(using: scrollProxy)
                        }
                    if let result {
                        Text(L10n.tr("预计真实保本金价")).font(GoldTheme.sectionTitle)
                        HStack {
                            Text(L10n.tr("保本价 / 克")).foregroundStyle(GoldTheme.textSecondary)
                            Spacer()
                            Text(result.breakEvenPrice.moneyText).font(GoldTheme.number)
                        }.goldCard()
                    }
                    HoldingHolderSelectorCard(selected: $draft.holder)
                        detailsDrawer
                            .id(Self.detailsParamsAnchorID)
                            .overlay {
                                GoldTheme.holdingsCardShape
                                    .strokeBorder(
                                        GoldTheme.gold.opacity(highlightDetailsDrawer ? 0.72 : 0),
                                        lineWidth: 1.5
                                    )
                                    .allowsHitTesting(false)
                            }
                        if let errorMessage {
                            Text(errorMessage)
                                .font(.footnote)
                                .foregroundStyle(GoldTheme.up)
                        }
                    }
                .padding(.horizontal, GoldTheme.gutter).padding(.vertical, 14)
                }
                .task(id: detailsFocusPulse) {
                    guard detailsFocusPulse > 0 else { return }
                    if pendingExpandScroll {
                        pendingExpandScroll = false
                        try? await Task.sleep(for: .milliseconds(reduceMotion ? 30 : 80))
                        guard !Task.isCancelled else { return }
                        scrollToDetailsParameters(using: scrollProxy)
                    }
                    setDetailsHighlight(true)
                    try? await Task.sleep(for: .milliseconds(750))
                    guard !Task.isCancelled else { return }
                    setDetailsHighlight(false)
                }
            }
            .background(GoldTheme.background)
            .goldKeyboardDismissable(showToolbar: false)
            .safeAreaInset(edge: .bottom, spacing: 0) {
                GoldKeyboardActionBar {
                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(L10n.tr("买入总成本（元）")).font(.caption).foregroundStyle(GoldTheme.textSecondary)
                            Text(GoldTheme.amount(result?.totalCost, hidden: false)).font(.title3.weight(.semibold)).monospacedDigit()
                        }.lineLimit(1).minimumScaleFactor(0.6).frame(maxWidth: .infinity, alignment: .leading)
                        Button(editing == nil ? L10n.tr("确认入库") : L10n.tr("保存修改")) { save() }
                            .buttonStyle(GoldPrimaryButtonStyle())
                    }
                }
            }
            .navigationTitle(editing == nil ? L10n.tr("记一笔") : L10n.tr("编辑持仓"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(L10n.tr("取消")) { dismiss() }
                        .foregroundStyle(GoldTheme.textSecondary)
                }
            }
        }
        .presentationBackground(GoldTheme.background)
        .sensoryFeedback(.selection, trigger: draft.assetType)
        .sensoryFeedback(.selection, trigger: draft.holder)
        .sensoryFeedback(.selection, trigger: detailsFocusPulse)
        .sensoryFeedback(.selection, trigger: selectedSubPreset)
        .sensoryFeedback(.success, trigger: receipt?.id)
        .task(id: purchasePrice.selectedDay) {
            await purchasePrice.load()
            syncReferencePriceIntoDraft()
        }
        .onChange(of: advanced) { _, isExpanded in
            if !isExpanded {
                setDetailsHighlight(false)
            }
        }
        .onChange(of: purchasePrice.priceText) {
            syncReferencePriceIntoDraft()
        }
        .onChange(of: draft.laborText) {
            if draft.costMode == .unit { draft.syncCalculatedTotal() }
        }
        .onChange(of: draft.laborPerGram) {
            if draft.costMode == .unit { draft.syncCalculatedTotal() }
        }
        .onChange(of: draft.otherText) {
            if draft.costMode == .unit { draft.syncCalculatedTotal() }
        }
        .sheet(item: $receipt, onDismiss: {
            if shouldPromptReviewAfterReceipt {
                shouldPromptReviewAfterReceipt = false
                if AppReviewPrompter.evaluateAndRecordIfEligible(trigger: .secondHoldingAdded(totalHoldingCount: 2)) {
                    requestReview()
                }
            }
            dismiss()
        }) { snapshot in
            HoldingReceiptSheet(
                snapshot: snapshot,
                membership: membership,
                remoteConfig: remoteConfig
            ) {
                receipt = nil
            }
        }
        .sheet(item: $paywallTrigger) { trigger in
            if let membership {
                MembershipPaywallSheet(
                    membership: membership,
                    trigger: trigger,
                    autoDismissOnUnlock: true
                )
            }
        }
    }

    // MARK: - Step 1: 顶部 4 形态大视觉图标卡片 + 标题栏右侧「其他」小胶囊

    private var assetTypeSelector: some View {
        GoldAssetSelector(selected: draft.assetType, select: selectAssetType)
    }

    private var profile: HoldingAssetFormProfile {
        HoldingAssetFormProfile.profile(for: draft.assetType, draft: draft, legacy: legacyPresence)
    }
    @ViewBuilder
    private func coreInputCard(onFocusDetails: @escaping () -> Void) -> some View {
        GoldWeightInput(draft: $draft, fallbackUnitPrice: purchasePrice.validPrice ?? purchasePrice.reference?.price,
                        onFocusDetails: onFocusDetails)
        VStack(spacing: 0) {
            linkedPriceBox(L10n.tr("购买单价"), unit: L10n.tr("元/克"), text: Binding(
                get: { purchasePrice.priceText },
                set: { purchasePrice.editPrice($0); draft.updateUnitPrice($0) }
            ))
            if profile.showsLabor {
                Divider()
                HStack {
                    Menu {
                        Button(profile.laborPerGramOptionLabel) { draft.laborPerGram = true }
                        Button(profile.laborTotalOptionLabel) { draft.laborPerGram = false }
                    } label: {
                        HStack(spacing: 5) {
                            Text(profile.laborModeTitle)
                            Image(systemName: "chevron.down").font(.caption)
                        }
                    }
                    linkedPriceBox("", unit: draft.laborPerGram ? L10n.tr("元/克") : L10n.tr("元"),
                                   text: $draft.laborText, accessibilityTitle: profile.laborModeTitle)
                }
            }
            if profile.showsOtherCost || profile.showsLabor {
                Divider()
                linkedPriceBox(profile.otherCostFieldTitle, unit: L10n.tr("元"), text: $draft.otherText)
            }
            Divider()
            DatePicker(L10n.tr("购买日期"), selection: $timestamp, in: ...Date.now, displayedComponents: [.date, .hourAndMinute])
                .environment(\.locale, AppLanguage.currentLocale)
                .onChange(of: timestamp) { _, date in purchasePrice.selectDate(date) }
                .frame(minHeight: 54)
            if showsTotal || advanced || draft.costMode == .total {
                Divider()
                linkedPriceBox(L10n.tr("实付总价"), unit: L10n.tr("元"), text: Binding(
                    get: { draft.totalText }, set: { draft.updateTotalPrice($0) }
                ))
                if draft.costMode == .total {
                    Text(L10n.tr("总价已含工费及其他费用")).font(.caption).foregroundStyle(GoldTheme.textSecondary)
                }
            } else {
                Divider()
                Button(L10n.tr("实付总价")) { showsTotal = true }.font(.footnote).foregroundStyle(GoldTheme.gold)
                    .frame(maxWidth: .infinity, minHeight: 36, alignment: .trailing)
            }
            priceReferenceStatus.padding(.bottom, 9)
        }
        .font(.subheadline).padding(.horizontal, 16).goldCard(padding: 0)

        VStack(spacing: 0) {
            if profile.showsBrand {
                HStack {
                    Text(profile.brandFieldTitle).fixedSize(horizontal: true, vertical: false)
                    TextField(L10n.tr("选填"), text: $draft.brand).multilineTextAlignment(.trailing)
                }.frame(minHeight: 54)
                Divider()
            }
            HStack {
                Text(L10n.tr("备注"))
                TextField(L10n.tr("添加备注"), text: $draft.note, axis: .vertical).lineLimit(1...4)
                    .multilineTextAlignment(.trailing)
            }.frame(minHeight: 54)
        }
        .font(.subheadline).padding(.horizontal, 16).goldCard(padding: 0)
    }

    private func linkedPriceBox(_ title: String, unit: String, text: Binding<String>, accessibilityTitle: String? = nil) -> some View {
        HStack(spacing: 10) {
            if !title.isEmpty { Text(title).layoutPriority(1) }
            TextField("0", text: text).keyboardType(.decimalPad).multilineTextAlignment(.trailing)
                .font(GoldTheme.number).accessibilityLabel(accessibilityTitle ?? title)
            Text(unit).font(GoldTheme.caption).foregroundStyle(GoldTheme.textSecondary)
        }.frame(minHeight: 54)
    }
    private var detailsDrawer: some View {
        HoldingDetailsDrawerView(
            draft: $draft,
            isExpanded: $advanced,
            selectedBook: $selectedBook,
            selectedSubPreset: $selectedSubPreset,
            isEditing: editing != nil,
            legacyPresence: legacyPresence,
            availableBooks: availableBooks,
            recentBrands: recentBrands,
            recentChannels: recentChannels
        )
    }

    private func focusDetailsParameters(using proxy: ScrollViewProxy) {
        let wasCollapsed = !advanced
        if wasCollapsed {
            if reduceMotion {
                advanced = true
            } else {
                withAnimation(.easeInOut(duration: 0.22)) {
                    advanced = true
                }
            }
        }
        pendingExpandScroll = wasCollapsed
        detailsFocusPulse += 1

        if !wasCollapsed {
            scrollToDetailsParameters(using: proxy)
        }
    }

    private func scrollToDetailsParameters(using proxy: ScrollViewProxy) {
        if reduceMotion {
            proxy.scrollTo(Self.detailsParamsAnchorID, anchor: .top)
        } else {
            withAnimation(.easeInOut(duration: 0.28)) {
                proxy.scrollTo(Self.detailsParamsAnchorID, anchor: .top)
            }
        }
    }

    private func setDetailsHighlight(_ highlighted: Bool) {
        if reduceMotion {
            highlightDetailsDrawer = highlighted
        } else {
            withAnimation(.easeOut(duration: highlighted ? 0.18 : 0.35)) {
                highlightDetailsDrawer = highlighted
            }
        }
    }

    private func selectAssetType(_ newType: GoldAssetType) {
        guard newType != draft.assetType else { return }
        withAnimation(.easeInOut(duration: 0.16)) {
            if editing == nil, let previousPreset = selectedSubPreset, previousPreset.assetType != newType {
                if draft.deductionText == previousPreset.deductionText { draft.deductionText = "" }
                if draft.discountText == previousPreset.discountText { draft.discountText = "" }
                if draft.fixedFeeText == previousPreset.fixedFeeText { draft.fixedFeeText = "" }
                if let suggestedBrand = previousPreset.suggestedBrand, draft.brand == suggestedBrand { draft.brand = "" }
                if let suggestedChannel = previousPreset.suggestedChannel, draft.channel == suggestedChannel { draft.channel = "" }
            }
            selectedSubPreset = nil
            draft.selectAssetType(newType, applyDefaults: editing == nil)
        }
    }

    private var priceReferenceStatus: some View {
        VStack(alignment: .leading, spacing: 6) {
            if purchasePrice.isLoading {
                HStack(spacing: 6) {
                    ProgressView().controlSize(.mini)
                    Text(L10n.tr("正在获取所选日期参考价…"))
                }
            }
            if let reference = purchasePrice.reference {
                HStack(alignment: .center, spacing: 8) {
                    Text(referenceDescription(reference))
                        .lineLimit(2)
                    Spacer(minLength: 4)
                    if purchasePrice.isManual || draft.costMode == .total {
                        Button(L10n.tr("恢复参考价")) {
                            purchasePrice.useReference()
                            draft.updateUnitPrice(purchasePrice.priceText)
                        }
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(GoldTheme.gold)
                    }
                }
            }
            if let issue = purchasePrice.issue {
                HStack(alignment: .center, spacing: 8) {
                    Text(issueDescription(issue))
                    Spacer(minLength: 0)
                    if issue != .missingDay {
                        Button(L10n.tr("重试")) { Task { await purchasePrice.load() } }
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(GoldTheme.gold)
                            .disabled(purchasePrice.isLoading)
                    }
                }
            }
        }
        .font(.footnote)
        .foregroundStyle(GoldTheme.textSecondary)
    }

    private func syncReferencePriceIntoDraft() {
        draft.priceText = purchasePrice.priceText
        if draft.costMode == .unit {
            draft.syncCalculatedTotal()
        }
    }

    private func referenceDescription(_ reference: HoldingPurchasePriceReference) -> String {
        if !reference.isHistorical { return L10n.fmt("参考 · %@实时参考金价 %@ 元/克", marketBasis.title, reference.price.moneyText) }
        let day = HoldingsSelection.dateText(reference.date)
        if let fx = reference.exchangeRate {
            return L10n.fmt("参考 · %@国际收盘折算 %@ 元/克（汇率 %@）", day, reference.price.moneyText, fx.formatted(.number.precision(.fractionLength(2...4))))
        }
        return L10n.fmt("参考 · %@国内收盘价 %@ 元/克", day, reference.price.moneyText)
    }

    private func issueDescription(_ issue: HoldingPurchasePriceModel.Issue) -> String {
        switch issue {
        case .missingDay: L10n.tr("当天没有日线报价，请填写实际购入单价")
        case .missingExchangeRate: L10n.tr("汇率暂不可用，请填写实际购入单价")
        case .unavailable: L10n.tr("参考价暂未获取成功，可手动填写购入单价")
        }
    }

    private func save() {
        guard let input = draft.input, GoldReturnCalculator.calculate(input, referencePrice: nil) != nil else {
            errorMessage = L10n.tr("请检查克重、价格、纯度和费用，折价应小于100%。")
            return
        }
        guard timestamp <= .now else {
            errorMessage = L10n.tr("购买日期不能晚于当前时间")
            return
        }
        if let editing, editing.disposition != "holding" {
            errorMessage = L10n.tr("这笔黄金已处置，无法编辑。")
            return
        }

        // 防御性兜底门禁：仅拦截免费用户新建第 6 笔及以上记录；编辑已有记录永远放行。
        if editing == nil, let membership {
            let decision = MembershipGate.evaluateCreateHolding(
                existingTotalHoldingCount: existingRecords.count,
                isEditingExisting: false,
                isMemberActive: membership.isActive,
                proFeaturesGateEnabled: remoteConfig?.proFeaturesGateEnabled ?? true
            )
            if case .openPaywall(let trigger) = decision {
                paywallTrigger = trigger
                return
            }
        }

        let destinationBook = selectedBook.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            ? (targetBook ?? book)
            : selectedBook

        let priorTotalCount = existingRecords.count
        let isFirstHolding = priorTotalCount == 0
        let priorBookRecords = existingRecords.filter {
            $0.bookName == destinationBook && $0.disposition == "holding"
        }
        let previousBookGrams = priorBookRecords.reduce(0.0) { $0 + max(0, $1.grams) }

        let record = editing ?? HoldingRecord(grams: input.grams, unitPriceCNY: input.unitPrice, timestamp: timestamp)
        draft.apply(to: record, input: input)
        record.timestamp = timestamp
        record.bookName = destinationBook
        if editing != nil {
            record.resetAlertBaselines()
        } else {
            modelContext.insert(record)
        }
        do {
            try modelContext.save()
        } catch {
            modelContext.rollback()
            errorMessage = L10n.tr("保存失败，请重试。")
            return
        }
        NotificationCenter.default.post(name: .holdingsLocalDataDidChange, object: nil)

        onSaved?()

        if editing == nil {
            if priorTotalCount + 1 == 2 {
                shouldPromptReviewAfterReceipt = true
            }
            ProductEventTracker.track(
                .holdingCreated,
                props: [
                    "is_first": isFirstHolding ? "true" : "false",
                    "advanced_expanded": advanced ? "true" : "false"
                ]
            )
            receipt = HoldingReceiptSnapshot(
                assetType: draft.assetType,
                addedGrams: input.grams,
                unitPrice: input.unitPrice,
                totalCost: input.totalCost,
                timestamp: timestamp,
                purchaseSequence: priorBookRecords.count + 1,
                previousBookGrams: previousBookGrams,
                bookName: destinationBook
            )
        } else {
            dismiss()
        }
    }
}

// MARK: - 金额格式化

extension Double {
    /// 925.93
    var moneyText: String {
        formatted(.number.grouping(.never).precision(.fractionLength(2)))
    }

    /// +24.98 / −12.30
    var signedMoneyText: String {
        formatted(.number.grouping(.never).precision(.fractionLength(2)).sign(strategy: .always()))
    }
}
