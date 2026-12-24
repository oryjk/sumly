import SwiftUI
import SwiftData

struct HoldingsCalendarSheet: View {
    let initialBook: String
    let hideAmounts: Bool
    let marketBasis: GoldMarketBasis
    let quoteStore: LiveGoldQuoteStore?
    let membership: MembershipStore?
    let remoteConfig: RemoteAppConfigStore?
    let isEmbeddedTab: Bool
    let isActive: Bool
    let onRequireMembership: ((PaywallTrigger) -> Void)?

    @Query private var records: [HoldingRecord]
    @AppStorage("holdings.books") private var savedBooks = "默认账本"
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @State private var filter = HoldingCalendarFilter()
    @State private var didInitialize = false
    @State private var needsCalendarSync = false
    @State private var showingFilter = false
    @State private var showingAdd = false
    @State private var showingPoster = false
    @State private var localPaywallTrigger: PaywallTrigger?
    @State private var showingYearMonthPicker = false
    @State private var statsPeriod: CalendarStatsScope = .month
    @State private var sectionExpansion: [CalendarStatisticsKind: Bool] = [:]
    @State private var model: HoldingsViewModel
    @State private var calendarVM: HoldingsCalendarViewModel
    private let skipAutomaticNetworkSync: Bool

    init(
        initialBook: String,
        hideAmounts: Bool,
        marketBasis: GoldMarketBasis = .domestic,
        quoteStore: LiveGoldQuoteStore? = nil,
        membership: MembershipStore? = nil,
        remoteConfig: RemoteAppConfigStore? = nil,
        isEmbeddedTab: Bool = false,
        isActive: Bool = true,
        onRequireMembership: ((PaywallTrigger) -> Void)? = nil
    ) {
        self.initialBook = initialBook
        self.hideAmounts = hideAmounts
        self.marketBasis = marketBasis
        self.quoteStore = quoteStore
        self.membership = membership
        self.remoteConfig = remoteConfig
        self.isEmbeddedTab = isEmbeddedTab
        self.isActive = isActive
        self.onRequireMembership = onRequireMembership
        self.skipAutomaticNetworkSync = false
        let vm = HoldingsDesignPreview.makeModel(basis: marketBasis)
        if let quoteStore {
            vm.applyExternalQuote(quoteStore.quote(for: marketBasis), failed: quoteStore.isFailed(for: marketBasis))
        }
        _model = State(initialValue: vm)
        _calendarVM = State(initialValue: HoldingsCalendarViewModel())
    }

    /// 供单测与模拟器可视化渲染注入预置视图模型，避免外部网络干扰。
    init(
        initialBook: String,
        hideAmounts: Bool,
        marketBasis: GoldMarketBasis = .domestic,
        quoteStore: LiveGoldQuoteStore? = nil,
        membership: MembershipStore? = nil,
        remoteConfig: RemoteAppConfigStore? = nil,
        isEmbeddedTab: Bool = false,
        isActive: Bool = true,
        onRequireMembership: ((PaywallTrigger) -> Void)? = nil,
        preloadedViewModel: HoldingsCalendarViewModel
    ) {
        self.initialBook = initialBook
        self.hideAmounts = hideAmounts
        self.marketBasis = marketBasis
        self.quoteStore = quoteStore
        self.membership = membership
        self.remoteConfig = remoteConfig
        self.isEmbeddedTab = isEmbeddedTab
        self.isActive = isActive
        self.onRequireMembership = onRequireMembership
        self.skipAutomaticNetworkSync = true
        let vm = HoldingsDesignPreview.makeModel(basis: marketBasis)
        if let quoteStore {
            vm.applyExternalQuote(quoteStore.quote(for: marketBasis), failed: quoteStore.isFailed(for: marketBasis))
        }
        _model = State(initialValue: vm)
        _calendarVM = State(initialValue: preloadedViewModel)
    }

    private func requestAddHolding() {
        let shouldGate = (membership != nil || onRequireMembership != nil) && (remoteConfig?.proFeaturesGateEnabled ?? true)
        switch MembershipGate.evaluateCreateHolding(
            existingTotalHoldingCount: records.count,
            isEditingExisting: false,
            isMemberActive: membership?.isActive ?? false,
            proFeaturesGateEnabled: shouldGate
        ) {
        case .allow:
            showingAdd = true
        case .openPaywall(let trigger):
            if let onRequireMembership {
                onRequireMembership(trigger)
            } else if membership != nil {
                localPaywallTrigger = trigger
            }
        }
    }

    private var activeQuote: GoldQuote? {
        model.quote
    }

    private var books: [String] {
        Array(Set(records.map(\.bookName) + savedBooks.components(separatedBy: "\n") + [initialBook]))
            .filter { !$0.isEmpty }
            .sorted()
    }

    private var hasActiveFilter: Bool {
        !filter.keyword.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            || filter.kind != "all"
            || filter.book != initialBook
    }

    private var recordsChangeToken: Int {
        var hasher = Hasher()
        hasher.combine(records.count)
        for r in records {
            hasher.combine(r.id)
            hasher.combine(r.grams.bitPattern)
            hasher.combine(r.purity.bitPattern)
            hasher.combine(r.unitPriceCNY.bitPattern)
            hasher.combine(r.totalPurchaseCost.bitPattern)
            hasher.combine(r.timestamp.timeIntervalSinceReferenceDate.bitPattern)
            hasher.combine(r.disposition)
            hasher.combine(r.disposedAt?.timeIntervalSinceReferenceDate.bitPattern ?? 0)
            hasher.combine(r.disposalAmount.bitPattern)
            hasher.combine(r.bookName)
            hasher.combine(r.brand)
            hasher.combine(r.assetType)
        }
        return hasher.finalize()
    }

    private var syncInputsKey: CalendarSyncInputsKey {
        CalendarSyncInputsKey(
            recordsToken: recordsChangeToken,
            filter: filter,
            marketBasis: marketBasis,
            quote: model.quote
        )
    }

    private var expansionResetKey: CalendarExpansionResetKey {
        CalendarExpansionResetKey(
            filter: filter,
            selectedDate: calendarVM.selectedDate,
            statsPeriod: statsPeriod
        )
    }

    var body: some View {
        HoldingsCalendarNavigationBody(
            calendarVM: calendarVM,
            model: model,
            records: records,
            filter: filter,
            marketBasis: marketBasis,
            hideAmounts: hideAmounts,
            isEmbeddedTab: isEmbeddedTab,
            hasActiveFilter: hasActiveFilter,
            membership: membership,
            remoteConfig: remoteConfig,
            statsPeriod: $statsPeriod,
            sectionExpansion: $sectionExpansion,
            onDismiss: { dismiss() },
            onShareTap: { showingPoster = true },
            onFilterTap: { showingFilter = true },
            onOpenYearMonthPicker: { showingYearMonthPicker = true },
            onAddHolding: { requestAddHolding() }
        )
        .tint(GoldTheme.gold)
        .foregroundStyle(GoldTheme.text)
        .presentationBackground(GoldTheme.background)
        .modifier(
            HoldingsCalendarLifecycleModifier(
                initialBook: initialBook,
                isEmbeddedTab: isEmbeddedTab,
                isActive: isActive,
                marketBasis: marketBasis,
                scenePhase: scenePhase,
                skipAutomaticNetworkSync: skipAutomaticNetworkSync,
                quoteStore: quoteStore,
                model: model,
                calendarVM: calendarVM,
                syncInputsKey: syncInputsKey,
                expansionResetKey: expansionResetKey,
                onAppear: {
                    if !didInitialize {
                        filter.book = initialBook
                        didInitialize = true
                    }
                    syncCalendarInputs()
                },
                onBookChange: { updatedBook in
                    if isEmbeddedTab {
                        filter.book = updatedBook
                    }
                },
                onSyncInputs: {
                    syncCalendarInputs()
                },
                onResetExpansion: {
                    sectionExpansion = [:]
                },
                onActiveChange: { active in
                    if active && needsCalendarSync {
                        syncCalendarInputs()
                    }
                }
            )
        )
        .modifier(
            HoldingsCalendarSheetsModifier(
                filter: $filter,
                showingFilter: $showingFilter,
                showingAdd: $showingAdd,
                showingYearMonthPicker: $showingYearMonthPicker,
                showingPoster: $showingPoster,
                localPaywallTrigger: $localPaywallTrigger,
                books: books,
                initialBook: initialBook,
                marketBasis: marketBasis,
                activeQuote: activeQuote,
                calendarVM: calendarVM,
                membership: membership,
                remoteConfig: remoteConfig,
                reduceMotion: reduceMotion,
                makePosterSnapshot: { makePosterSnapshot() }
            )
        )
    }

    private func syncCalendarInputs() {
        guard !skipAutomaticNetworkSync else { return }
        guard isActive else {
            needsCalendarSync = true
            return
        }
        needsCalendarSync = false
        calendarVM.syncInputs(
            items: records.map(\.calendarItem),
            filter: filter,
            basis: marketBasis,
            liveQuote: activeQuote
        )
    }

    private func makePosterSnapshot() -> GoldCalendarPosterSnapshot? {
        guard let yearSnap = calendarVM.yearSnapshot,
              let monthSummary = yearSnap.monthSummary(calendarVM.focusedMonth) else {
            return nil
        }
        return GoldCalendarPosterSnapshot(
            year: calendarVM.focusedYear,
            month: calendarVM.focusedMonth,
            monthSummary: monthSummary,
            yearSnapshot: yearSnap,
            companion: calendarVM.companionStats,
            basis: marketBasis,
            layer: calendarVM.effectiveLayer,
            maskSensitiveAmounts: true
        )
    }
}

// MARK: - 拆分独立子视图与修饰器（截断 SwiftUI 泛型元数据深度，避免 iOS 18 栈溢出）

private struct CalendarSyncInputsKey: Equatable {
    let recordsToken: Int
    let filter: HoldingCalendarFilter
    let marketBasis: GoldMarketBasis
    let quote: GoldQuote?
}

private struct CalendarExpansionResetKey: Equatable {
    let filter: HoldingCalendarFilter
    let selectedDate: Date
    let statsPeriod: CalendarStatsScope
}

private struct CalendarHapticKey: Equatable {
    let activeTab: GoldCalendarViewTab
    let selectedDayKey: CalendarDayKey
}

private struct HoldingsCalendarLifecycleModifier: ViewModifier {
    let initialBook: String
    let isEmbeddedTab: Bool
    let isActive: Bool
    let marketBasis: GoldMarketBasis
    let scenePhase: ScenePhase
    let skipAutomaticNetworkSync: Bool
    let quoteStore: LiveGoldQuoteStore?
    let model: HoldingsViewModel
    let calendarVM: HoldingsCalendarViewModel
    let syncInputsKey: CalendarSyncInputsKey
    let expansionResetKey: CalendarExpansionResetKey
    let onAppear: () -> Void
    let onBookChange: (String) -> Void
    let onSyncInputs: () -> Void
    let onResetExpansion: () -> Void
    let onActiveChange: (Bool) -> Void

    func body(content: Content) -> some View {
        content
            .onAppear(perform: onAppear)
            .onChange(of: initialBook) { _, updatedBook in
                onBookChange(updatedBook)
            }
            .onChange(of: syncInputsKey) { _, _ in
                onSyncInputs()
            }
            .onChange(of: expansionResetKey) { _, _ in
                onResetExpansion()
            }
            .onChange(of: isActive) { _, active in
                onActiveChange(active)
            }
            .background {
                if isActive, let quoteStore {
                    LiveQuoteSyncBridge(quoteStore: quoteStore, basis: marketBasis) { latest, failed in
                        model.applyExternalQuote(latest, failed: failed)
                    }
                }
            }
            .modifier(
                HoldingsCalendarTasksModifier(
                    isActive: isActive,
                    marketBasis: marketBasis,
                    scenePhase: scenePhase,
                    skipAutomaticNetworkSync: skipAutomaticNetworkSync,
                    quoteStore: quoteStore,
                    model: model,
                    calendarVM: calendarVM
                )
            )
    }
}

private struct HoldingsCalendarTasksModifier: ViewModifier {
    let isActive: Bool
    let marketBasis: GoldMarketBasis
    let scenePhase: ScenePhase
    let skipAutomaticNetworkSync: Bool
    let quoteStore: LiveGoldQuoteStore?
    let model: HoldingsViewModel
    let calendarVM: HoldingsCalendarViewModel

    func body(content: Content) -> some View {
        content
            .task(id: CalendarPollingKey(isActive: isActive, scenePhase: scenePhase)) {
                guard !skipAutomaticNetworkSync else { return }
                if quoteStore == nil, isActive, scenePhase == .active {
                    await model.start()
                }
            }
            .task(id: CalendarMarketLoadKey(isActive: isActive, basis: marketBasis)) {
                guard !skipAutomaticNetworkSync, isActive else { return }
                await calendarVM.loadMarketData(for: marketBasis)
            }
            .task(id: CalendarYearLoadKey(isActive: isActive, year: calendarVM.focusedYear)) {
                guard !skipAutomaticNetworkSync, isActive else { return }
                await calendarVM.ensureTemperatureCoverageIfNeeded(for: calendarVM.focusedYear)
            }
            .onReceive(NotificationCenter.default.publisher(for: .marketCacheCleared)) { _ in
                Task { await calendarVM.clearCachedData() }
            }
    }
}

private struct HoldingsCalendarSheetsModifier: ViewModifier {
    @Binding var filter: HoldingCalendarFilter
    @Binding var showingFilter: Bool
    @Binding var showingAdd: Bool
    @Binding var showingYearMonthPicker: Bool
    @Binding var showingPoster: Bool
    @Binding var localPaywallTrigger: PaywallTrigger?
    let books: [String]
    let initialBook: String
    let marketBasis: GoldMarketBasis
    let activeQuote: GoldQuote?
    let calendarVM: HoldingsCalendarViewModel
    let membership: MembershipStore?
    let remoteConfig: RemoteAppConfigStore?
    let reduceMotion: Bool
    let makePosterSnapshot: () -> GoldCalendarPosterSnapshot?

    func body(content: Content) -> some View {
        content
            .sensoryFeedback(
                .selection,
                trigger: CalendarHapticKey(activeTab: calendarVM.activeTab, selectedDayKey: calendarVM.selectedDayKey)
            )
            .sheet(isPresented: $showingFilter) {
                HoldingCalendarFilterSheet(filter: $filter, books: books)
            }
            .sheet(isPresented: $showingAdd) {
                AddHoldingSheet(
                    defaultUnitPrice: activeQuote?.cnyPerGram,
                    date: calendarVM.selectedDate,
                    book: filter.book ?? initialBook,
                    marketBasis: marketBasis,
                    membership: membership,
                    remoteConfig: remoteConfig
                )
            }
            .sheet(isPresented: $showingYearMonthPicker) {
                GoldCalendarYearMonthPickerSheet(
                    currentYear: calendarVM.focusedYear,
                    currentMonth: calendarVM.focusedMonth
                ) { year, month in
                    withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.2)) {
                        calendarVM.selectYearMonth(year: year, month: month)
                    }
                }
            }
            .sheet(isPresented: $showingPoster) {
                if let posterSnapshot = makePosterSnapshot() {
                    GoldCalendarPosterSheet(
                        snapshot: posterSnapshot,
                        initialMode: calendarVM.activeTab == .year ? .yearly : .monthly,
                        membership: membership,
                        remoteConfig: remoteConfig
                    )
                }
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
    }
}

private struct HoldingsCalendarNavigationBody: View {
    @Bindable var calendarVM: HoldingsCalendarViewModel
    let model: HoldingsViewModel
    let records: [HoldingRecord]
    let filter: HoldingCalendarFilter
    let marketBasis: GoldMarketBasis
    let hideAmounts: Bool
    let isEmbeddedTab: Bool
    let hasActiveFilter: Bool
    let membership: MembershipStore?
    let remoteConfig: RemoteAppConfigStore?
    @Binding var statsPeriod: CalendarStatsScope
    @Binding var sectionExpansion: [CalendarStatisticsKind: Bool]
    let onDismiss: () -> Void
    let onShareTap: () -> Void
    let onFilterTap: () -> Void
    let onOpenYearMonthPicker: () -> Void
    let onAddHolding: () -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    GoldCalendarHeaderView(
                        hasActiveFilter: hasActiveFilter,
                        onShareTap: onShareTap,
                        onFilterTap: onFilterTap
                    )
                    .id(GoldPrimaryTab.calendar)

                    GoldCalendarSegmentedBar(activeTab: $calendarVM.activeTab)

                    HoldingsCalendarActiveTabView(
                        calendarVM: calendarVM,
                        model: model,
                        records: records,
                        filter: filter,
                        marketBasis: marketBasis,
                        hideAmounts: hideAmounts,
                        membership: membership,
                        remoteConfig: remoteConfig,
                        statsPeriod: $statsPeriod,
                        sectionExpansion: $sectionExpansion,
                        onOpenYearMonthPicker: onOpenYearMonthPicker,
                        onAddHolding: onAddHolding
                    )
                }
                .padding(.horizontal, GoldTheme.gutter)
                .padding(.bottom, 16)
            }
            .modifier(GoldTabScrollToTop(tab: .calendar))
            .background(GoldTheme.background)
            .navigationTitle(L10n.tr("攒金日历"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar(isEmbeddedTab ? .hidden : .visible, for: .navigationBar)
            .toolbar {
                if !isEmbeddedTab {
                    ToolbarItem(placement: .cancellationAction) {
                        Button(L10n.tr("关闭"), systemImage: "xmark", action: onDismiss)
                            .labelStyle(.iconOnly)
                    }
                }
            }
            .safeAreaInset(edge: .bottom, spacing: 0) {
                if !isEmbeddedTab {
                    Button(action: onAddHolding) {
                        Label(L10n.tr("添加黄金"), systemImage: "plus").frame(minHeight: 24)
                    }
                    .buttonStyle(GoldPrimaryButtonStyle())
                    .padding(.horizontal, 20)
                    .padding(.vertical, 12)
                    .background(GoldTheme.background)
                }
            }
            .modifier(EmbeddedCalendarTabBarSafeArea(isEmbeddedTab: isEmbeddedTab))
        }
    }
}

private struct HoldingsCalendarActiveTabView: View {
    @Bindable var calendarVM: HoldingsCalendarViewModel
    let model: HoldingsViewModel
    let records: [HoldingRecord]
    let filter: HoldingCalendarFilter
    let marketBasis: GoldMarketBasis
    let hideAmounts: Bool
    let membership: MembershipStore?
    let remoteConfig: RemoteAppConfigStore?
    @Binding var statsPeriod: CalendarStatsScope
    @Binding var sectionExpansion: [CalendarStatisticsKind: Bool]
    let onOpenYearMonthPicker: () -> Void
    let onAddHolding: () -> Void

    var body: some View {
        switch calendarVM.activeTab {
        case .month:
            HoldingsCalendarMonthTabView(
                calendarVM: calendarVM,
                model: model,
                records: records,
                marketBasis: marketBasis,
                hideAmounts: hideAmounts,
                onOpenYearMonthPicker: onOpenYearMonthPicker,
                onAddHolding: onAddHolding
            )
        case .year:
            HoldingsCalendarYearTabView(
                calendarVM: calendarVM,
                marketBasis: marketBasis,
                hideAmounts: hideAmounts
            )
        case .stats:
            HoldingsCalendarStatsTabView(
                calendarVM: calendarVM,
                model: model,
                records: records,
                filter: filter,
                marketBasis: marketBasis,
                hideAmounts: hideAmounts,
                membership: membership,
                remoteConfig: remoteConfig,
                statsPeriod: $statsPeriod,
                sectionExpansion: $sectionExpansion
            )
        }
    }
}

private struct HoldingsCalendarMonthTabView: View {
    let calendarVM: HoldingsCalendarViewModel
    let model: HoldingsViewModel
    let records: [HoldingRecord]
    let marketBasis: GoldMarketBasis
    let hideAmounts: Bool
    let onOpenYearMonthPicker: () -> Void
    let onAddHolding: () -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        HStack(spacing: 5) {
            Button { calendarVM.shiftMonth(by: -1) } label: {
                Image(systemName: "chevron.left").frame(width: 28, height: 36)
            }.accessibilityLabel(L10n.tr("上一月"))
            Button(action: onOpenYearMonthPicker) {
                Text(L10n.fmt("%@年%lld月", String(calendarVM.focusedYear), Int64(calendarVM.focusedMonth)))
                    .font(GoldTheme.sectionTitle)
            }
            Button { calendarVM.shiftMonth(by: 1) } label: {
                Image(systemName: "chevron.right").frame(width: 28, height: 36)
            }.accessibilityLabel(L10n.tr("下一月"))
            Spacer()
            Button { calendarVM.jumpToToday() } label: {
                Text(L10n.tr("今天")).font(.footnote.weight(.medium)).foregroundStyle(GoldTheme.gold)
                    .padding(.horizontal, 13).frame(height: 32).background(GoldTheme.card, in: GoldTheme.tileShape)
            }
        }.buttonStyle(.plain)
        if let monthSummary = calendarVM.focusedMonthSummary {
            GoldCalendarMonthReportCard(
                summary: monthSummary,
                companion: calendarVM.companionStats,
                layer: calendarVM.effectiveLayer,
                hideAmounts: hideAmounts,
                days: HoldingCalendarLogic.monthGrid(calendarVM.focusedMonthDate).days
                    .compactMap { calendarVM.daySnapshot(for: $0) }
            )
        }

        GoldCalendarMonthGridCard(
            focusedMonthDate: calendarVM.focusedMonthDate,
            selectedDayKey: calendarVM.selectedDayKey,
            availableLayers: calendarVM.availableLayers,
            effectiveLayer: calendarVM.effectiveLayer,
            basis: marketBasis,
            hideAmounts: hideAmounts,
            snapshotProvider: { day in calendarVM.daySnapshot(for: day) },
            onSelectLayer: { layer in
                withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.18)) {
                    calendarVM.selectLayer(layer)
                }
            },
            onShiftMonth: { delta in
                withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.2)) {
                    calendarVM.shiftMonth(by: delta)
                }
            },
            onSelectDay: { day in
                withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.16)) {
                    calendarVM.selectDate(day)
                }
            }
        )

        if let daySnap = calendarVM.selectedDaySnapshot {
            let lookup = Dictionary(uniqueKeysWithValues: records.map { ($0.id, $0) })
            GoldCalendarDayJournalCard(
                snapshot: daySnap,
                hasHoldingsInScope: calendarVM.hasAnyRecordsInScope,
                basis: marketBasis,
                hideAmounts: hideAmounts,
                recordLookup: { lookup[$0] },
                holdingsModel: model,
                onAddForDay: onAddHolding
            )
        }
    }
}

private struct HoldingsCalendarYearTabView: View {
    @Bindable var calendarVM: HoldingsCalendarViewModel
    let marketBasis: GoldMarketBasis
    let hideAmounts: Bool

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        if let yearSnap = calendarVM.yearSnapshot {
            GoldCalendarYearOverviewView(
                yearSnapshot: yearSnap,
                hasHoldings: calendarVM.hasAnyRecordsInScope,
                basis: marketBasis,
                hideAmounts: hideAmounts,
                heatmapMode: $calendarVM.yearHeatmapMode,
                onShiftYear: { delta in
                    withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.2)) {
                        calendarVM.shiftYear(by: delta)
                    }
                },
                onSelectMonth: { month in
                    withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.2)) {
                        calendarVM.jumpToMonth(year: yearSnap.year, month: month)
                    }
                },
                onSelectDay: { dayKey in
                    withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.2)) {
                        calendarVM.jumpToDay(dayKey)
                    }
                }
            )
        }
    }
}

private struct HoldingsCalendarStatsTabView: View {
    let calendarVM: HoldingsCalendarViewModel
    let model: HoldingsViewModel
    let records: [HoldingRecord]
    let filter: HoldingCalendarFilter
    let marketBasis: GoldMarketBasis
    let hideAmounts: Bool
    let membership: MembershipStore?
    let remoteConfig: RemoteAppConfigStore?
    @Binding var statsPeriod: CalendarStatsScope
    @Binding var sectionExpansion: [CalendarStatisticsKind: Bool]

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var activeQuote: GoldQuote? {
        model.quote
    }

    private var statsEvents: [HoldingCalendarEvent] {
        let all = HoldingCalendarLogic.events(records, filter: filter)
        switch statsPeriod {
        case .month:
            return HoldingCalendarLogic.select(all, period: .month, date: calendarVM.focusedMonthDate)
        case .year:
            return HoldingCalendarLogic.select(all, period: .year, date: calendarVM.focusedMonthDate)
        case .all:
            return all
        }
    }

    private var statsTitle: String {
        switch statsPeriod {
        case .month: L10n.fmt("%@年%lld月", String(calendarVM.focusedYear), Int64(calendarVM.focusedMonth))
        case .year: L10n.fmt("%@年", String(calendarVM.focusedYear))
        case .all: L10n.tr("全部记录")
        }
    }

    private var noRecordsText: String {
        switch statsPeriod {
        case .month: L10n.tr("当月无记录")
        case .year: L10n.tr("当年无记录")
        case .all: L10n.tr("暂无记录")
        }
    }

    var body: some View {
        let currentEvents = statsEvents
        let stats = HoldingCalendarLogic.stats(currentEvents, quote: activeQuote?.cnyPerGram)
        let lookup = Dictionary(uniqueKeysWithValues: records.map { ($0.id, $0) })

        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 6) {
                ForEach(CalendarStatsScope.allCases) { scope in
                    let selected = (statsPeriod == scope)
                    Button {
                        statsPeriod = scope
                    } label: {
                        Text(scope.localizedTitle)
                            .font(.system(.caption).weight(selected ? .bold : .medium))
                            .foregroundStyle(selected ? GoldTheme.onGold : GoldTheme.textSecondary)
                            .padding(.horizontal, 14)
                            .frame(height: 32)
                            .background(selected ? GoldTheme.gold : GoldTheme.card, in: GoldTheme.capsuleShape)
                            .overlay(
                                GoldTheme.capsuleShape.strokeBorder(
                                    selected ? Color.clear : GoldTheme.cardStroke,
                                    lineWidth: 1
                                )
                            )
                    }
                    .buttonStyle(.plain)
                }

                Spacer(minLength: 4)

                if statsPeriod != .all {
                    HStack(spacing: 4) {
                        Button {
                            if statsPeriod == .month { calendarVM.shiftMonth(by: -1) } else { calendarVM.shiftYear(by: -1) }
                        } label: {
                            Image(systemName: "chevron.left")
                                .font(.subheadline.weight(.bold))
                                .frame(width: 28, height: 28)
                                .background(GoldTheme.card, in: GoldTheme.circleShape)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(L10n.tr("上一期间"))

                        Text(statsTitle)
                            .font(.system(.caption).bold())
                            .monospacedDigit()
                            .foregroundStyle(GoldTheme.text)
                            .lineLimit(1)

                        Button {
                            if statsPeriod == .month { calendarVM.shiftMonth(by: 1) } else { calendarVM.shiftYear(by: 1) }
                        } label: {
                            Image(systemName: "chevron.right")
                                .font(.subheadline.weight(.bold))
                                .frame(width: 28, height: 28)
                                .background(GoldTheme.card, in: GoldTheme.circleShape)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(L10n.tr("下一期间"))
                    }
                }
            }

            valuationBasis
            statisticsCard(.purchases, stats: stats.purchases)
            statisticsCard(.sales, stats: stats.sales)
            statisticsCard(.gifts, stats: stats.gifts)

            if currentEvents.isEmpty {
                HStack(spacing: 10) {
                    Image(systemName: "tray")
                        .foregroundStyle(GoldTheme.textFaint)
                    Text(L10n.tr("当前所选范围暂无记录，可切换期间或调整筛选。"))
                        .font(.subheadline)
                        .foregroundStyle(GoldTheme.textSecondary)
                    Spacer()
                }
                .padding(14)
                .background(GoldTheme.card, in: GoldTheme.holdingsCardShape)
            } else {
                Text(L10n.fmt("记录明细 · %lld 条", Int64(currentEvents.count)))
                    .font(.subheadline.bold())
                    .foregroundStyle(GoldTheme.text)
                    .padding(.top, 2)

                ForEach(currentEvents) { event in
                    statsEventRow(event, record: recordForEvent(event, in: lookup))
                }
            }
        }
    }

    private var valuationBasis: some View {
        VStack(alignment: .leading, spacing: 4) {
            if let quote = activeQuote, quote.cnyPerGram.isFinite, quote.cnyPerGram > 0 {
                Text(hideAmounts ? L10n.fmt("估值基准 · %@ · •••• 元/克", marketBasis.title) : L10n.fmt("估值基准 · %@ · %@ 元/克", marketBasis.title, quote.cnyPerGram.moneyText))
                Text(L10n.fmt("最新可用报价 · %@", quote.asOf.formatted(Date.FormatStyle(date: .abbreviated, time: .standard).locale(AppLanguage.currentLocale))))
                    .foregroundStyle(GoldTheme.textFaint)
            } else {
                Text(L10n.fmt("%@报价暂不可用，预估金额与收益率显示为 —", marketBasis.title))
            }
        }
        .font(.subheadline)
        .foregroundStyle(GoldTheme.textSecondary)
    }

    private func statisticsCard(_ kind: CalendarStatisticsKind, stats: HoldingCalendarCategorySummary) -> some View {
        let expanded = sectionExpansion[kind] ?? (stats.count > 0)
        return VStack(alignment: .leading, spacing: 0) {
            Button {
                withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.2)) { sectionExpansion[kind] = !expanded }
            } label: {
                HStack(spacing: 10) {
                    Image(systemName: kind.icon).font(.headline).foregroundStyle(GoldTheme.gold)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(kind.title).font(.headline).foregroundStyle(GoldTheme.text)
                        Text(stats.count == 0 ? noRecordsText : hideAmounts ? L10n.tr("•• 笔记录") : L10n.fmt("%lld 笔 · %@ 克", Int64(stats.count), stats.grams.moneyText))
                            .font(.subheadline).foregroundStyle(GoldTheme.textSecondary)
                    }
                    Spacer(minLength: 8)
                    Image(systemName: expanded ? "chevron.up" : "chevron.down")
                        .font(.subheadline.bold()).foregroundStyle(GoldTheme.textSecondary)
                }
                .frame(minHeight: 44)
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(GoldTheme.holdingsCardShape)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(stats.count == 0 ? L10n.fmt("%@，%@", kind.title, noRecordsText) : kind.title)
            .accessibilityValue(expanded ? L10n.tr("已展开") : L10n.tr("已收起"))
            .accessibilityHint(expanded ? L10n.tr("轻点以收起统计") : L10n.tr("轻点以展开统计"))

            if expanded {
                if stats.count == 0 {
                    Text(kind.emptyRangeHint)
                        .font(.subheadline)
                        .foregroundStyle(GoldTheme.textSecondary)
                        .padding(.top, 14)
                } else {
                    statisticsDetails(kind, stats: stats).padding(.top, 18)
                }
            }
        }
        .padding(16)
        .background(GoldTheme.card, in: GoldTheme.holdingsCardShape)
    }

    @ViewBuilder
    private func statisticsDetails(_ kind: CalendarStatisticsKind, stats: HoldingCalendarCategorySummary) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            LazyVGrid(columns: [GridItem(.flexible(), alignment: .leading), GridItem(.flexible(), alignment: .leading)], alignment: .leading, spacing: 12) {
                if kind == .sales {
                    metric(L10n.tr("实收金额(元)"), stats.proceeds.moneyText, prominent: true)
                    metric(L10n.tr("已实现收益(元)"), stats.profit?.signedMoneyText ?? "—", color: profitColor(stats.profit), prominent: true)
                } else {
                    metric(kind == .purchases ? L10n.tr("预估价值(元)") : L10n.tr("当前价值(元)"), stats.value?.moneyText ?? "—", prominent: true)
                    metric(
                        kind == .purchases ? L10n.tr("预估收益(元)") : L10n.tr("购入成本(元)"),
                        kind == .purchases ? stats.profit?.signedMoneyText ?? "—" : stats.cost.moneyText,
                        color: kind == .purchases ? profitColor(stats.profit) : GoldTheme.text,
                        prominent: true
                    )
                }
            }
            if kind != .gifts {
                HStack(spacing: 8) {
                    Text(kind == .sales ? L10n.tr("已实现收益率") : L10n.tr("预估收益率")).foregroundStyle(GoldTheme.textSecondary)
                    Text(hideAmounts ? "••••" : stats.profitPercent.map { $0.signedMoneyText + "%" } ?? "—")
                        .fontWeight(.semibold).monospacedDigit().foregroundStyle(profitColor(stats.profitPercent))
                }
                .font(.subheadline)
            }
            GoldTheme.cardStroke.frame(height: 1)
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 95), alignment: .leading)], alignment: .leading, spacing: 16) {
                metric(kind.countLabel, "\(stats.count)")
                metric(L10n.tr("总重量(克)"), stats.grams.moneyText)
                metric(L10n.tr("额外费用(元)"), stats.fees.moneyText)
                metric(L10n.tr("购入均价(元/克)"), stats.average.moneyText)
                if kind == .sales { metric(L10n.tr("卖出均价(元/克)"), stats.saleAverage.moneyText) }
                if kind != .gifts { metric(L10n.tr("购入总价(元)"), stats.cost.moneyText) }
            }
            Text(kind.explanation).font(.subheadline).foregroundStyle(GoldTheme.textSecondary)
        }
    }

    private func profitColor(_ value: Double?) -> Color {
        guard let value else { return GoldTheme.textSecondary }
        return value > 0 ? GoldTheme.up : value < 0 ? GoldTheme.down : GoldTheme.text
    }

    private func metric(_ label: String, _ value: String, color: Color = GoldTheme.text, prominent: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(.subheadline).foregroundStyle(GoldTheme.textSecondary)
            Text(hideAmounts ? "••••" : value)
                .font(prominent ? .title3.weight(.semibold) : .body.weight(.medium))
                .monospacedDigit()
                .foregroundStyle(color)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder
    private func statsEventRow(_ event: HoldingCalendarEvent, record: HoldingRecord?) -> some View {
        let assetType = record.map { GoldAssetType(rawValue: $0.assetType) ?? .other } ?? .other
        let rowContent = HStack(spacing: 10) {
            GoldAssetGlyph(type: assetType, size: 28, emphasized: true)
                .frame(width: 36, height: 36)
                .background(GoldTheme.background, in: GoldTheme.badgeShape)

            VStack(alignment: .leading, spacing: 5) {
                HStack {
                    Text(event.title)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(GoldTheme.text)
                    Spacer()
                    Text(event.kind == "buy" ? L10n.tr("购入") : event.kind == "sold" ? L10n.tr("卖出") : L10n.tr("赠出"))
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(event.kind == "sold" ? GoldTheme.up : GoldTheme.gold)
                }
                HStack {
                    Text(hideAmounts
                        ? "••••"
                        : (event.kind == "sold"
                            ? L10n.fmt("%@ 克 · 实收 %@ 元", event.grams.moneyText, event.proceeds.moneyText)
                            : L10n.fmt("%@ 克 · 购入成本 %@ 元", event.grams.moneyText, event.cost.moneyText)))
                    Spacer()
                    Text(HoldingsSelection.dateText(event.date))
                }
                .font(.subheadline)
                .foregroundStyle(GoldTheme.textSecondary)
            }
        }
        .padding(14)
        .background(GoldTheme.card, in: GoldTheme.holdingsCardShape)

        if let record {
            NavigationLink {
                HoldingDetailView(
                    record: record,
                    model: model,
                    marketBasis: marketBasis,
                    membership: membership,
                    remoteConfig: remoteConfig,
                    embeddedInNavigationStack: true
                )
            } label: {
                rowContent
            }
            .buttonStyle(.plain)
        } else {
            rowContent
        }
    }

    private func recordForEvent(_ event: HoldingCalendarEvent, in lookup: [UUID: HoldingRecord]) -> HoldingRecord? {
        let prefixRemoved: String
        if event.id.hasPrefix("buy-") {
            prefixRemoved = String(event.id.dropFirst(4))
        } else if event.id.hasPrefix("dispose-") {
            prefixRemoved = String(event.id.dropFirst(8))
        } else {
            prefixRemoved = event.id
        }
        if let uuid = UUID(uuidString: prefixRemoved), let exact = lookup[uuid] {
            return exact
        }
        return lookup[event.purchaseID]
    }
}

struct HoldingCalendarFilterSheet: View {
    @Binding var filter: HoldingCalendarFilter
    let books: [String]
    @State private var draft = HoldingCalendarFilter()
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    Text(L10n.tr("关键词")).foregroundStyle(GoldTheme.textSecondary)
                    TextField(L10n.tr("购买渠道／买家／受赠人／品牌"), text: $draft.keyword)
                        .padding(16)
                        .background(GoldTheme.background, in: GoldTheme.rangeShape)
                    Text(L10n.tr("类型")).foregroundStyle(GoldTheme.textSecondary)
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 3), spacing: 10) {
                        option(L10n.tr("全部"), selected: draft.kind == "all") { draft.kind = "all" }
                        option(L10n.tr("在库"), selected: draft.kind == "holding") { draft.kind = "holding" }
                        option(L10n.tr("卖出"), selected: draft.kind == "sold") { draft.kind = "sold" }
                        option(L10n.tr("赠出"), selected: draft.kind == "gift") { draft.kind = "gift" }
                    }
                    Text(L10n.tr("账本")).foregroundStyle(GoldTheme.textSecondary)
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 2), spacing: 10) {
                        option(L10n.tr("全部账本"), selected: draft.book == nil) { draft.book = nil }
                        ForEach(books, id: \.self) { book in
                            option(HoldingRecord.localizedBookName(book), selected: draft.book == book) { draft.book = book }
                        }
                    }
                }
                .padding(24)
            }
            .background(GoldTheme.card)
            .navigationTitle(L10n.tr("选择筛选项"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(L10n.tr("关闭"), systemImage: "xmark") { dismiss() }
                        .labelStyle(.iconOnly)
                }
            }
            .safeAreaInset(edge: .bottom) {
                HStack(spacing: 16) {
                    Button(L10n.tr("取消")) { dismiss() }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 16)
                        .background(GoldTheme.background, in: GoldTheme.capsuleShape)
                    Button(L10n.tr("确定")) { filter = draft; dismiss() }
                        .buttonStyle(GoldPrimaryButtonStyle())
                }
                .padding(20)
                .background(GoldTheme.card)
            }
        }
        .foregroundStyle(GoldTheme.text)
        .tint(GoldTheme.gold)
        .presentationDetents([.large])
        .onAppear { draft = filter }
    }

    private func option(_ title: String, selected: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.subheadline.bold())
                .frame(maxWidth: .infinity)
                .padding(.vertical, 18)
                .foregroundStyle(selected ? GoldTheme.gold : GoldTheme.text)
                .background(GoldTheme.background, in: GoldTheme.rangeShape)
                .overlay {
                    if selected {
                        GoldTheme.rangeShape.strokeBorder(GoldTheme.gold, lineWidth: 1)
                    }
                }
        }
    }
}

private struct CalendarPollingKey: Equatable {
    let isActive: Bool
    let scenePhase: ScenePhase
}

private struct CalendarMarketLoadKey: Equatable {
    let isActive: Bool
    let basis: GoldMarketBasis
}

private struct CalendarYearLoadKey: Equatable {
    let isActive: Bool
    let year: Int
}

private struct EmbeddedCalendarTabBarSafeArea: ViewModifier {
    let isEmbeddedTab: Bool

    func body(content: Content) -> some View {
        if isEmbeddedTab {
            content.goldTabBarContentSafeArea()
        } else {
            content
        }
    }
}

private enum CalendarStatsScope: String, CaseIterable, Identifiable {
    case month = "当月"
    case year = "当年"
    case all = "全部"

    var id: String { rawValue }
    var localizedTitle: String {
        switch self {
        case .month: L10n.tr("当月")
        case .year: L10n.tr("当年")
        case .all: L10n.tr("全部")
        }
    }
}

private enum CalendarStatisticsKind: Hashable {
    case purchases, sales, gifts

    var title: String {
        switch self {
        case .purchases: L10n.tr("记金统计")
        case .sales: L10n.tr("卖出统计")
        case .gifts: L10n.tr("赠送统计")
        }
    }

    var recordName: String {
        switch self {
        case .purchases: L10n.tr("购入")
        case .sales: L10n.tr("卖出")
        case .gifts: L10n.tr("赠送")
        }
    }

    var countLabel: String {
        switch self {
        case .purchases: L10n.tr("购入笔数")
        case .sales: L10n.tr("卖出笔数")
        case .gifts: L10n.tr("赠送笔数")
        }
    }

    var emptyRangeHint: String {
        switch self {
        case .purchases: L10n.tr("当前所选范围没有购入记录，可切换期间或调整筛选。")
        case .sales: L10n.tr("当前所选范围没有卖出记录，可切换期间或调整筛选。")
        case .gifts: L10n.tr("当前所选范围没有赠送记录，可切换期间或调整筛选。")
        }
    }

    var icon: String {
        switch self {
        case .purchases: "tray.and.arrow.down"
        case .sales: "banknote"
        case .gifts: "gift"
        }
    }

    var explanation: String {
        switch self {
        case .purchases: L10n.tr("按所选期间购入黄金和最新可用金价估算，包含已赠卖部分；购入总价包含工费与其他成本，预估收益不代表已实现收益。")
        case .sales: L10n.tr("按所选期间卖出日期统计。已实现收益 = 实收金额 − 购入成本，购入成本包含分摊的工费与其他成本。")
        case .gifts: L10n.tr("按所选期间赠送日期统计。购入成本包含工费与其他成本；当前价值按最新可用金价估算，不计作投资收益。")
        }
    }
}
