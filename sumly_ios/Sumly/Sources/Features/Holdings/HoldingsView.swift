import SwiftUI
import SwiftData

struct HoldingsView: View {
    let marketBasis: GoldMarketBasis
    let cloud: HoldingsCloud?
    let quoteStore: LiveGoldQuoteStore?
    let membership: MembershipStore?
    let remoteConfig: RemoteAppConfigStore?
    let isActive: Bool
    let onOpenCalendar: (() -> Void)?
    let onOpenChartOverlay: (() -> Void)?
    let onRequireMembership: ((PaywallTrigger) -> Void)?
    let embedInNavigationStack: Bool
    @Query(sort: \HoldingRecord.timestamp, order: .reverse) private var records: [HoldingRecord]
    @Environment(\.modelContext) private var context
    @Environment(\.scenePhase) private var scenePhase
    @AppStorage("holdings.currentBook") private var book = "默认账本"
    @AppStorage("holdings.books") private var savedBooks = "默认账本"
    @AppStorage("holdings.hideAmounts") private var hideAmounts = false
    @AppStorage(OnboardingStorageKey.quickStartDismissed, store: .standard) private var quickStartDismissed = false
    @AppStorage(OnboardingStorageKey.visitedChartOverlay, store: .standard) private var visitedChartOverlay = false
    @AppStorage(OnboardingStorageKey.visitedCalendar, store: .standard) private var visitedCalendar = false
    @State private var model: HoldingsViewModel
    @State private var search = ""
    @State private var filter = HoldingFilter.all
    @State private var showFilters = false
    @State private var selectedKind: GoldAssetType?
    @Environment(\.goldBasisSelection) private var basisSelection
    @State private var sort = HoldingSort.newest
    @State private var sheet: HoldingPageSheet?
    @State private var showingBooks = false
    @State private var batch = false
    @State private var selection: Set<UUID> = []
    @State private var deleteTargets: [HoldingRecord] = []
    @State private var showingDelete = false
    @State private var transferTargets: [HoldingRecord] = []
    @State private var showingTransfer = false
    @State private var detail: HoldingRecord?
    @State private var pushedDetail: HoldingRecord?
    @State private var explaining = false
    @State private var profitBreakdown = false
    @State private var disposing: HoldingRecord?
    @State private var localPaywallTrigger: PaywallTrigger?
    @State private var error: String?

    init(
        marketBasis: GoldMarketBasis = .domestic,
        cloud: HoldingsCloud? = nil,
        quoteStore: LiveGoldQuoteStore? = nil,
        membership: MembershipStore? = nil,
        remoteConfig: RemoteAppConfigStore? = nil,
        isActive: Bool = true,
        onOpenCalendar: (() -> Void)? = nil,
        onOpenChartOverlay: (() -> Void)? = nil,
        onRequireMembership: ((PaywallTrigger) -> Void)? = nil,
        embedInNavigationStack: Bool = true
    ) {
        self.cloud = cloud
        self.marketBasis = marketBasis
        self.quoteStore = quoteStore
        self.membership = membership
        self.remoteConfig = remoteConfig
        self.isActive = isActive
        self.onOpenCalendar = onOpenCalendar
        self.onOpenChartOverlay = onOpenChartOverlay
        self.onRequireMembership = onRequireMembership
        self.embedInNavigationStack = embedInNavigationStack
        let vm = HoldingsDesignPreview.makeModel(basis: marketBasis)
        if let quoteStore {
            vm.applyExternalQuote(quoteStore.quote(for: marketBasis), failed: quoteStore.isFailed(for: marketBasis))
        }
        _model = State(initialValue: vm)
    }

    private var shouldEnforceProGates: Bool {
        (membership != nil || onRequireMembership != nil) && (remoteConfig?.proFeaturesGateEnabled ?? true)
    }

    private var isMemberActive: Bool {
        membership?.isActive ?? false
    }

    private func triggerPaywall(_ trigger: PaywallTrigger) {
        if let onRequireMembership {
            onRequireMembership(trigger)
        } else if membership != nil {
            localPaywallTrigger = trigger
        }
    }

    private func requestAddHolding() {
        switch MembershipGate.evaluateCreateHolding(
            existingTotalHoldingCount: records.count,
            isEditingExisting: false,
            isMemberActive: isMemberActive,
            proFeaturesGateEnabled: shouldEnforceProGates
        ) {
        case .allow:
            sheet = .add
        case .openPaywall(let trigger):
            triggerPaywall(trigger)
        }
    }

    private var books: [String] { Array(Set(savedBooks.components(separatedBy: "\n") + records.map(\.bookName) + ["默认账本"])).sorted() }
    private var bookRecords: [HoldingRecord] { records.filter { $0.bookName == book } }
    private var activeRecords: [HoldingRecord] { bookRecords.filter { $0.disposition == "holding" } }
    private var visibleRecords: [HoldingRecord] {
        let filtered = HoldingsSelection.records(records, book: book, search: search, filter: filter, sort: sort, quote: model.quote?.cnyPerGram)
        guard let selectedKind else { return filtered }
        return filtered.filter { $0.assetType == selectedKind.rawValue }
    }
    private var quickStartState: QuickStartChecklistState {
        QuickStartChecklistState(
            hasRecordedHolding: !records.isEmpty,
            hasViewedChartOverlay: visitedChartOverlay,
            hasVisitedCalendar: visitedCalendar
        )
    }

    var body: some View {
        Group {
            if embedInNavigationStack {
                NavigationStack {
                    holdingsContent
                        .goldTabBarContentSafeArea()
                        .toolbar(.hidden, for: .navigationBar)
                        .navigationDestination(item: $pushedDetail) { record in
                            HoldingDetailView(
                                record: record,
                                model: model,
                                marketBasis: marketBasis,
                                membership: membership,
                                remoteConfig: remoteConfig,
                                embeddedInNavigationStack: true
                            )
                                .goldTabBarContentSafeArea()
                        }
                }
                .tint(GoldTheme.gold)
            } else {
                holdingsContent
            }
        }
    }

    private var holdingsContent: some View {
        ZStack {
            GoldTheme.background.ignoresSafeArea()
            VStack(spacing: 0) {
                header.padding(.horizontal, GoldTheme.gutter)
                List {
                    summary.id(GoldPrimaryTab.holdings)
                        .listRowInsets(EdgeInsets(top: 4, leading: 20, bottom: 0, trailing: 20))
                    GoldVaultCard(
                        summary: GoldVaultSummary(records: activeRecords),
                        hideAmounts: hideAmounts,
                        referencePrice: model.quote?.cnyPerGram,
                        onAddTap: { requestAddHolding() }
                    )
                    .listRowInsets(EdgeInsets(top: 0, leading: 20, bottom: 10, trailing: 20))
                    .listRowBackground(GoldTheme.background)
                    .listRowSeparator(.hidden)
                    filters.listRowInsets(EdgeInsets(top: 0, leading: 20, bottom: 0, trailing: 20))
                    if visibleRecords.isEmpty {
                        emptyState.listRowInsets(EdgeInsets(top: 25, leading: 16, bottom: 0, trailing: 16))
                    }
                    ForEach(visibleRecords) { record in
                        HStack(spacing: 8) {
                            if batch {
                                Button {
                                    if selection.contains(record.id) { selection.remove(record.id) } else { selection.insert(record.id) }
                                } label: {
                                    Image(systemName: selection.contains(record.id) ? "checkmark.circle.fill" : "circle").foregroundStyle(GoldTheme.gold)
                                }.buttonStyle(.plain).accessibilityLabel(L10n.tr("选择持仓"))
                            }
                            Button {
                                if batch {
                                    if selection.contains(record.id) { selection.remove(record.id) } else { selection.insert(record.id) }
                                } else if embedInNavigationStack {
                                    pushedDetail = record
                                } else {
                                    detail = record
                                }
                            } label: {
                                HoldingRowView(record: record, result: GoldReturnCalculator.calculate(record.returnInput, referencePrice: model.quote?.cnyPerGram), hideAmounts: hideAmounts)
                            }.buttonStyle(.plain)
                        }
                            .listRowInsets(EdgeInsets(top: 0, leading: 20, bottom: 0, trailing: 20))
                        .listRowBackground(GoldTheme.background)
                        .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                            Button(role: .destructive) { deleteTargets = [record]; showingDelete = true } label: { Label(L10n.tr("删除"), systemImage: "trash") }
                            Button { transferTargets = [record]; showingTransfer = true } label: { Label(L10n.tr("迁移"), systemImage: "folder") }.tint(GoldTheme.textSecondary)
                            Button { disposing = record } label: { Label(L10n.tr("赠卖"), systemImage: "gift") }.tint(GoldTheme.gold)
                        }
                    }
                    .listRowSeparator(.hidden)
                    if !HoldingsDesignPreview.isEnabled && quickStartState.shouldShowCard(dismissed: quickStartDismissed) {
                        OnboardingQuickStartCard(state: quickStartState, onSelectAction: handleQuickStartAction,
                                                onDismiss: { quickStartDismissed = true })
                            .listRowInsets(EdgeInsets(top: 18, leading: 20, bottom: 12, trailing: 20))
                            .listRowBackground(GoldTheme.background).listRowSeparator(.hidden)
                    }
                    if let cloud {
                        HoldingsCloudStatusRow(cloud: cloud)
                            .listRowInsets(EdgeInsets(top: 12, leading: 20, bottom: 8, trailing: 20))
                            .listRowBackground(GoldTheme.background).listRowSeparator(.hidden)
                    }
                }
                .listStyle(.plain)
                .scrollContentBackground(.hidden)
                .scrollDismissesKeyboard(.interactively)
                .environment(\.defaultMinListRowHeight, 0)
                .listRowSpacing(0)
                .modifier(GoldTabScrollToTop(tab: .holdings))
                if batch { batchBar.padding(.horizontal, 16).padding(.bottom, 10) }
            }
        }
        .task(id: HoldingsPollingKey(isActive: isActive, scenePhase: scenePhase)) {
            if quoteStore == nil, isActive, scenePhase == .active { await model.start() }
        }
        .background {
            if isActive, let quoteStore {
                LiveQuoteSyncBridge(quoteStore: quoteStore, basis: marketBasis) { latest, failed in
                    model.applyExternalQuote(latest, failed: failed)
                }
            }
        }
        .sensoryFeedback(
            .selection,
            trigger: HoldingsHapticKey(book: book, hideAmounts: hideAmounts, filter: filter, sort: sort, batch: batch)
        )
        .modifier(
            HoldingsSheetsModifier(
                sheet: $sheet,
                detail: $detail,
                localPaywallTrigger: $localPaywallTrigger,
                profitBreakdown: $profitBreakdown,
                explaining: $explaining,
                disposing: $disposing,
                book: book,
                hideAmounts: hideAmounts,
                marketBasis: marketBasis,
                model: model,
                activeRecords: activeRecords,
                disposedBookRecords: bookRecords.filter { $0.disposition != "holding" },
                membership: membership,
                remoteConfig: remoteConfig,
                onRequireMembership: onRequireMembership
            )
        )
        .sheet(isPresented: $showingBooks) {
            GoldLedgerSheet(books: books, cloud: cloud, membership: membership, remoteConfig: remoteConfig)
        }
        .modifier(
            HoldingsDialogsModifier(
                book: $book,
                search: $search,
                filter: $filter,
                selection: $selection,
                showingDelete: $showingDelete,
                showingTransfer: $showingTransfer,
                error: $error,
                books: books,
                deleteTargets: deleteTargets,
                transferTargets: transferTargets,
                onDelete: {
                    mutate { deleteTargets.forEach(context.delete) }
                    selection = []
                },
                onTransfer: { target in
                    mutate { transferTargets.forEach { $0.bookName = target } }
                    selection = []
                },
                onRequestCreateNewBook: {
                    showingBooks = true
                }
            )
        )
    }

    private var header: some View {
        HStack(spacing: 10) {
            Text(L10n.tr("我的黄金")).goldHeader()
            Button { showingBooks = true } label: {
                HStack(spacing: 6) {
                    Text(HoldingRecord.localizedBookName(book)).lineLimit(1).truncationMode(.middle)
                    Image(systemName: "chevron.down").font(.caption2)
                }
                .font(.subheadline).foregroundStyle(GoldTheme.serviceText).frame(maxWidth: 150, minHeight: 44, alignment: .trailing)
            }
        }
    }

    private var quoteLabel: some View {
        HStack(spacing: 4) {
            Text(marketBasis.goldTitle)
            Text(model.quote?.cnyPerGram.moneyText ?? "—").monospacedDigit()
            if basisSelection != nil { Image(systemName: "chevron.down").font(.caption2) }
        }
        .font(.caption).foregroundStyle(GoldTheme.serviceText)
        .lineLimit(1).minimumScaleFactor(0.68).frame(minHeight: 32)
    }

    private var summary: some View {
        let stats = model.returns(for: activeRecords)
        let tint = GoldTheme.change(stats?.profit, hidden: hideAmounts)
        return VStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 4) {
                    Text(L10n.tr("预计到手（元）")).font(GoldTheme.caption).lineLimit(1).minimumScaleFactor(0.7)
                    Button { hideAmounts.toggle() } label: {
                        Image(systemName: hideAmounts ? "eye.slash" : "eye").font(.subheadline).frame(width: 32, height: 32)
                    }.accessibilityLabel(hideAmounts ? L10n.tr("显示金额") : L10n.tr("隐藏金额"))
                    Spacer(minLength: 0)
                    if let basisSelection {
                        Menu {
                            ForEach(GoldMarketBasis.allCases) { basis in
                                Button { basisSelection.wrappedValue = basis } label: {
                                    Label(basis.goldTitle, systemImage: basis == marketBasis ? "checkmark" : "chart.xyaxis.line")
                                }
                            }
                        } label: { quoteLabel }
                    } else { quoteLabel }
                }.foregroundStyle(GoldTheme.textSecondary)
                Button { sheet = .overview } label: {
                    Text(GoldTheme.amount(stats?.proceeds, hidden: hideAmounts))
                        .font(GoldTheme.heroNumber).foregroundStyle(GoldTheme.gold)
                        .contentTransition(.numericText()).animation(.easeOut(duration: 0.2), value: stats?.proceeds)
                        .lineLimit(1).minimumScaleFactor(0.5).frame(maxWidth: .infinity, alignment: .leading)
                }.disabled(activeRecords.isEmpty)
                Button { profitBreakdown = true } label: {
                    HStack(spacing: 7) {
                        Text(L10n.tr("持有盈亏")).font(GoldTheme.caption)
                        Text(GoldTheme.amount(stats?.profit, hidden: hideAmounts, signed: true))
                            .font(.system(size: 15, weight: .semibold)).foregroundStyle(tint)
                        if !hideAmounts {
                            Text(GoldReturnPresentation.percent(stats?.profitPercent)).font(.footnote.weight(.medium)).foregroundStyle(tint)
                        }
                        Image(systemName: "chevron.right").font(.caption2)
                    }
                    .lineLimit(1).minimumScaleFactor(0.65).monospacedDigit()
                    .foregroundStyle(GoldTheme.textSecondary).frame(minHeight: 32)
                }.disabled(activeRecords.isEmpty).accessibilityHint(L10n.tr("查看盈亏来源拆解"))
                GoldTheme.cardStroke.frame(height: 1).padding(.vertical, 9)
                HStack(alignment: .top, spacing: 6) {
                    GoldMetric(label: L10n.tr("总持有"), value: hideAmounts ? "••••" : GoldVaultSummary.formatGrams(stats?.grams ?? 0) + " g")
                    Spacer(minLength: 0)
                    GoldMetric(label: L10n.tr("累计投入"), value: GoldTheme.amount(stats?.totalCost, hidden: hideAmounts))
                    Spacer(minLength: 0)
                    Button { explaining = true } label: {
                        GoldMetric(label: L10n.tr("保本价 / 克"), value: GoldTheme.amount(stats?.breakEvenPrice, hidden: hideAmounts))
                    }
                }
                if model.quoteFailed || model.quote == nil {
                    Text(GoldReturnPresentation.quoteStatus(model.quote, basis: marketBasis, failed: model.quoteFailed))
                        .font(.caption).foregroundStyle(GoldTheme.textSecondary).padding(.top, 6)
                }
            }.padding(17).goldSummarySurface()
            HStack(spacing: 0) {
                Button { sheet = .calculator } label: { GoldShortcut(L10n.tr("算一算"), symbol: "plus.forwardslash.minus") }
                Button { sheet = .overview } label: { GoldShortcut(L10n.tr("持仓分析"), symbol: "chart.pie") }
                Button { sheet = .history } label: { GoldShortcut(L10n.tr("赠卖记录"), symbol: "clock.arrow.circlepath") }
                Button { sheet = .alerts } label: { GoldShortcut(L10n.tr("价格提醒"), symbol: "bell") }
            }.padding(.horizontal, -7).padding(.vertical, 17)
        }.buttonStyle(.plain).listRowBackground(GoldTheme.background).listRowSeparator(.hidden)
    }

    private var filters: some View {
        VStack(spacing: 9) {
            HStack(spacing: 8) {
                Text(L10n.tr("持仓明细")).font(GoldTheme.sectionTitle).foregroundStyle(GoldTheme.text)
                Text(L10n.fmt("%lld 笔", Int64(visibleRecords.count))).font(.caption)
                Spacer()
                Button {
                    withAnimation(.easeInOut(duration: 0.18)) { showFilters.toggle() }
                } label: {
                    HStack(spacing: 6) {
                        Text(showFilters ? L10n.tr("收起") : L10n.tr("筛选"))
                        Image(systemName: "slider.horizontal.3")
                    }.frame(minHeight: 40)
                }.foregroundStyle(filtering ? GoldTheme.gold : GoldTheme.textSecondary)
            }
            if showFilters {
                HStack {
                    Image(systemName: "magnifyingglass")
                    TextField(L10n.tr("搜索品牌或备注"), text: $search)
                    if !search.isEmpty {
                        Button { search = "" } label: { Image(systemName: "xmark.circle.fill") }
                            .accessibilityLabel(L10n.tr("清除搜索"))
                    }
                }.goldCard(padding: 12)
                HStack {
                    Menu {
                        Picker(L10n.tr("筛选"), selection: $filter) {
                            ForEach(HoldingFilter.allCases, id: \.self) { Text($0.localizedTitle).tag($0) }
                        }
                        Divider()
                        Picker(L10n.tr("黄金形态"), selection: $selectedKind) {
                            Text(L10n.tr("全部")).tag(GoldAssetType?.none)
                            ForEach(GoldAssetType.allCases) { Text($0.displayName).tag(Optional($0)) }
                        }
                    } label: { Text(selectedKind?.displayName ?? filter.localizedTitle) }
                    Spacer()
                    Menu {
                        Picker(L10n.tr("排序"), selection: $sort) {
                            ForEach(HoldingSort.allCases, id: \.self) { Text($0.localizedTitle).tag($0) }
                        }
                    } label: { Label(L10n.tr("排序"), systemImage: "arrow.up.arrow.down") }
                    Spacer()
                    Button(L10n.tr("批量管理")) { batch = true; selection = []; showFilters = false }
                }.foregroundStyle(GoldTheme.gold).frame(minHeight: 38)
            }
            if filtering {
                Button(L10n.tr("清除筛选")) { filter = .all; selectedKind = nil; search = ""; sort = .newest }
            }
            if batch {
                Button(L10n.tr("完成批量管理")) { batch = false; selection = [] }.foregroundStyle(GoldTheme.gold)
            }
        }
        .buttonStyle(.plain).font(.footnote).foregroundStyle(GoldTheme.textSecondary)
        .listRowBackground(GoldTheme.background).listRowSeparator(.hidden)
    }

    private var filtering: Bool { !search.isEmpty || selectedKind != nil || filter != .all || sort != .newest }
    private var emptyState: some View {
        VStack(spacing: 10) {
            GoldMoneyBagShape().fill(GoldTheme.gold).frame(width: 30, height: 33)
            Text(activeRecords.isEmpty ? L10n.tr("还没有记金记录") : L10n.tr("没有符合条件的记录")).font(.subheadline).foregroundStyle(GoldTheme.text)
            Text(activeRecords.isEmpty ? L10n.tr("从第一笔黄金开始，慢慢攒下你的底气") : L10n.tr("试试其他关键词或筛选条件")).font(.subheadline).foregroundStyle(GoldTheme.textSecondary)
        }.frame(maxWidth: .infinity).listRowBackground(GoldTheme.background).listRowSeparator(.hidden)
    }
    private var batchBar: some View {
        HStack {
            Button(L10n.tr("全选")) { selection = Set(visibleRecords.map(\.id)) }
            Text(L10n.fmt("已选 %lld 笔", Int64(selection.count))).font(.subheadline).foregroundStyle(GoldTheme.textSecondary)
            Spacer()
            Button(L10n.tr("迁移")) { transferTargets = activeRecords.filter { selection.contains($0.id) }; showingTransfer = true }.disabled(selection.isEmpty)
            Button(L10n.tr("删除"), role: .destructive) { deleteTargets = activeRecords.filter { selection.contains($0.id) }; showingDelete = true }.disabled(selection.isEmpty)
        }.font(.subheadline).padding(12).background(GoldTheme.card, in: GoldTheme.holdingsCardShape)
    }
    private func handleQuickStartAction(_ action: QuickStartAction) {
        switch action {
        case .recordFirstHolding:
            requestAddHolding()
        case .viewChartOverlay:
            visitedChartOverlay = true
            onOpenChartOverlay?()
        case .visitCalendar:
            visitedCalendar = true
            if let onOpenCalendar {
                onOpenCalendar()
            } else {
                sheet = .calendar
            }
        }
    }

    private func mutate(_ operation: () -> Void) {
        operation()
        do {
            try context.save()
            cloud?.refreshLocalStatus()
            NotificationCenter.default.post(name: .holdingsLocalDataDidChange, object: nil)
        } catch {
            context.rollback()
            self.error = L10n.tr("未能保存修改，请重试。")
        }
    }
}

private struct HoldingsPollingKey: Equatable {
    let isActive: Bool
    let scenePhase: ScenePhase
}

/// 隔离云同步状态观察边界，避免后台同步状态切换导致整个持仓列表重绘。
private struct HoldingsCloudStatusRow: View {
    let cloud: HoldingsCloud

    var body: some View {
        Text(cloud.status)
            .font(.subheadline)
            .foregroundStyle(GoldTheme.textSecondary)
    }
}

enum HoldingPageSheet: String, Identifiable { case add, calendar, history, calculator, overview, alerts; var id: String { rawValue } }

struct HoldingRowView: View {
    let record: HoldingRecord
    let result: GoldReturnResult?
    let hideAmounts: Bool
    var body: some View {
        let type = GoldAssetType(rawValue: record.assetType)?.displayName
        let name = [record.displayName, type == record.displayName ? nil : type, record.holdingHolder?.displayName]
            .compactMap { $0 }.joined(separator: " · ")
        HStack(spacing: 10) {
            VStack(alignment: .leading, spacing: 5) {
                Text(name).font(.system(size: 15, weight: .medium)).foregroundStyle(GoldTheme.text)
                HStack(spacing: 12) {
                    Text(record.timestamp, format: .dateTime.month(.twoDigits).day(.twoDigits).locale(AppLanguage.currentLocale))
                    Text(hideAmounts ? "••••" : GoldVaultSummary.formatGrams(record.grams) + " g")
                }.font(GoldTheme.caption).foregroundStyle(GoldTheme.textSecondary)
            }
            Spacer(minLength: 0)
            VStack(alignment: .trailing, spacing: 4) {
                Text(GoldTheme.amount(result?.proceeds, hidden: hideAmounts)).font(GoldTheme.number).foregroundStyle(GoldTheme.text)
                Text(GoldTheme.amount(result?.profit, hidden: hideAmounts, signed: true))
                    .font(GoldTheme.caption).foregroundStyle(GoldTheme.change(result?.profit, hidden: hideAmounts))
            }.layoutPriority(1)
        }
        .lineLimit(1).minimumScaleFactor(0.75).monospacedDigit().padding(.vertical, 13)
        .overlay(alignment: .bottom) { GoldTheme.cardStroke.frame(height: 0.5) }
        .contentShape(Rectangle()).accessibilityElement(children: .combine)
    }
}

private struct HoldingsHapticKey: Equatable {
    let book: String
    let hideAmounts: Bool
    let filter: HoldingFilter
    let sort: HoldingSort
    let batch: Bool
}

private struct HoldingsSheetsModifier: ViewModifier {
    @Binding var sheet: HoldingPageSheet?
    @Binding var detail: HoldingRecord?
    @Binding var localPaywallTrigger: PaywallTrigger?
    @Binding var profitBreakdown: Bool
    @Binding var explaining: Bool
    @Binding var disposing: HoldingRecord?
    let book: String
    let hideAmounts: Bool
    let marketBasis: GoldMarketBasis
    let model: HoldingsViewModel
    let activeRecords: [HoldingRecord]
    let disposedBookRecords: [HoldingRecord]
    let membership: MembershipStore?
    let remoteConfig: RemoteAppConfigStore?
    let onRequireMembership: ((PaywallTrigger) -> Void)?

    func body(content: Content) -> some View {
        content
            .sheet(item: $sheet) { page in
                switch page {
                case .alerts:
                    GoldAlertsList(basis: marketBasis, membership: membership, remoteConfig: remoteConfig)
                case .add:
                    AddHoldingSheet(
                        defaultUnitPrice: model.quote?.cnyPerGram,
                        marketBasis: marketBasis,
                        membership: membership,
                        remoteConfig: remoteConfig
                    )
                case .calendar:
                    HoldingsCalendarSheet(
                        initialBook: book,
                        hideAmounts: hideAmounts,
                        marketBasis: marketBasis,
                        membership: membership,
                        remoteConfig: remoteConfig,
                        onRequireMembership: onRequireMembership
                    )
                case .calculator:
                    GoldCalculatorSheet(
                        model: model,
                        marketBasis: marketBasis,
                        membership: membership,
                        remoteConfig: remoteConfig
                    )
                case .overview:
                    HoldingPortfolioSheet(
                        records: activeRecords,
                        model: model,
                        basis: marketBasis,
                        membership: membership,
                        remoteConfig: remoteConfig
                    )
                case .history:
                    HoldingsHistorySheet(records: disposedBookRecords, hideAmounts: hideAmounts)
                }
            }
            .sheet(item: $detail) {
                HoldingDetailView(
                    record: $0,
                    model: model,
                    marketBasis: marketBasis,
                    membership: membership,
                    remoteConfig: remoteConfig
                )
            }
            .sheet(item: $localPaywallTrigger) { trigger in
                if let membership {
                    MembershipPaywallSheet(
                        membership: membership,
                        trigger: trigger,
                        autoDismissOnUnlock: true
                    )
                }
            }
            .sheet(isPresented: $profitBreakdown) {
                GoldProfitBreakdownSheet(
                    records: activeRecords,
                    quote: model.quote,
                    basis: marketBasis,
                    hidden: hideAmounts,
                    quoteFailed: model.quoteFailed
                )
            }
            .sheet(isPresented: $explaining) {
                GoldCalculationSheet(
                    records: activeRecords,
                    quote: model.quote,
                    basis: marketBasis,
                    hideAmounts: hideAmounts,
                    quoteFailed: model.quoteFailed
                )
            }
            .sheet(item: $disposing) { record in
                DisposeHoldingSheet(record: record)
            }
    }
}

private struct HoldingsDialogsModifier: ViewModifier {
    @Binding var book: String
    @Binding var search: String
    @Binding var filter: HoldingFilter
    @Binding var selection: Set<UUID>
    @Binding var showingDelete: Bool
    @Binding var showingTransfer: Bool
    @Binding var error: String?
    let books: [String]
    let deleteTargets: [HoldingRecord]
    let transferTargets: [HoldingRecord]
    let onDelete: () -> Void
    let onTransfer: (String) -> Void
    let onRequestCreateNewBook: () -> Void

    func body(content: Content) -> some View {
        content
            .confirmationDialog(L10n.tr("删除所选持仓？"), isPresented: $showingDelete, titleVisibility: .visible) {
                Button(L10n.fmt("删除 %lld 条持仓", Int64(deleteTargets.count)), role: .destructive) {
                    onDelete()
                }
            } message: {
                Text(L10n.tr("删除后无法恢复，购入记录也会移除。"))
            }
            .confirmationDialog(L10n.tr("迁移到其他账本"), isPresented: $showingTransfer, titleVisibility: .visible) {
                ForEach(books.filter { $0 != book }, id: \.self) { target in
                    Button(HoldingRecord.localizedBookName(target)) {
                        onTransfer(target)
                    }
                }
                if books.count == 1 {
                    Button(L10n.tr("先新建账本")) {
                        onRequestCreateNewBook()
                    }
                }
            }
            .alert(
                L10n.tr("保存失败"),
                isPresented: Binding(get: { error != nil }, set: { if !$0 { error = nil } })
            ) {
                Button(L10n.tr("知道了")) {}
            } message: {
                Text(error ?? L10n.tr("请重试"))
            }
            .onChange(of: book) {
                search = ""
                selection = []
                filter = .all
            }
    }
}
