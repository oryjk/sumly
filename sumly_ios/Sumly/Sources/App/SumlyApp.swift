import SwiftUI
import SwiftData
import AuthenticationServices

@main
struct SumlyApp: App {
    private static var isRunningUnitTests: Bool {
        ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] != nil
    }

    /// 旧游客持仓容器；登录账户另有隔离的离线缓存。
    private static let holdingsContainer: ModelContainer = {
        do {
            if HoldingsDesignPreview.isEnabled { return try HoldingsDesignPreview.container() }
            return try ModelContainer(for: HoldingRecord.self)
        } catch {
            fatalError("无法初始化本地持仓存储: \(error)")
        }
    }()

    var body: some Scene {
        WindowGroup {
            if Self.isRunningUnitTests {
                Color.clear
            } else {
                GoldRootView(guestContainer: Self.holdingsContainer)
                    .tint(GoldTheme.gold)
                    .preferredColorScheme(.dark)
                    .modelContainer(Self.holdingsContainer)
            }
        }
    }
}


private struct GoldRootView: View {
    let guestContainer: ModelContainer
    @State private var session: AuthSession
    @State private var membership: MembershipStore

    init(guestContainer: ModelContainer) {
        self.guestContainer = guestContainer
        let auth = AuthSession(service: NativeAuthService(baseURL: BackendGoldPriceService.defaultBaseURL),
                               store: KeychainCredentialStore())
        _session = State(initialValue: auth)
        _membership = State(initialValue: MembershipStore(session: auth))
    }

    @State private var remoteConfig = RemoteAppConfigStore()
    @State private var languageStore = AppLanguageStore.shared
    @State private var selectedTab: Int = {
        #if DEBUG
        if HoldingsDesignPreview.isEnabled {
            let arguments = ProcessInfo.processInfo.arguments
            return (0...3).first { arguments.contains("--preview-tab-\($0)") } ?? 1
        }
        #endif
        return 0
    }()
    @State private var pendingChanlunAfterLogin = false
    @Environment(\.scenePhase) private var scenePhase
    var body: some View {
        HoldingWorkspaceShell(
            session: session,
            membership: membership,
            remoteConfig: remoteConfig,
            guestContainer: guestContainer,
            selectedTab: $selectedTab,
            pendingChanlunAfterLogin: $pendingChanlunAfterLogin
        )
            .id(session.user?.id ?? 0)
            .environment(languageStore)
            .environment(\.locale, languageStore.effectiveLocale)
            .task {
                ProductEventTracker.trackAppOpenIfNeeded()
                async let restoreSession: Void = session.restore()
                async let startMembership: Void = membership.start()
                async let refreshRemoteConfig: Bool = remoteConfig.refresh()
                _ = await (restoreSession, startMembership, refreshRemoteConfig)
                await session.checkAppleCredential(using: SystemAppleCredentialChecker())
            }
            .onChange(of: scenePhase) { _, phase in
                if phase == .active {
                    ProductEventTracker.trackAppOpenIfNeeded()
                    Task {
                    async let restoreSession: Void = session.restore()
                    async let refreshMembership: Void = membership.refresh()
                    async let refreshRemoteConfig: Bool = remoteConfig.refresh()
                    _ = await (restoreSession, refreshMembership, refreshRemoteConfig)
                    await session.checkAppleCredential(using: SystemAppleCredentialChecker())
                } }
            }
            .onReceive(NotificationCenter.default.publisher(for: ASAuthorizationAppleIDProvider.credentialRevokedNotification)) { _ in
                if session.stored?.appleUserID != nil {
                    session.clearLocal()
                    session.notice = L10n.tr("Apple 授权已撤销，请重新登录。")
                }
            }
    }
}

private struct HoldingWorkspaceShell: View {
    let session: AuthSession
    let membership: MembershipStore
    let remoteConfig: RemoteAppConfigStore
    let guestContainer: ModelContainer
    @Binding var selectedTab: Int
    @Binding var pendingChanlunAfterLogin: Bool
    @Environment(AppLanguageStore.self) private var languageStore
    @State private var cloud: HoldingsCloud?
    @State private var storageError: String?
    var body: some View {
        let _ = languageStore.revision
        Group {
            if let cloud {
                GoldWorkspaceView(
                    session: session,
                    membership: membership,
                    remoteConfig: remoteConfig,
                    cloud: cloud,
                    selectedTab: $selectedTab,
                    pendingChanlunAfterLogin: $pendingChanlunAfterLogin
                )
                    .modelContainer(cloud.container)
                    .defaultAppStorage(cloud.defaults)
            } else if let storageError {
                VStack(spacing: 16) {
                    Text(L10n.tr("无法打开持仓缓存")).font(.headline)
                    Text(storageError).font(.footnote)
                    Button(L10n.tr("重试")) { openWorkspace() }
                }.padding().foregroundStyle(GoldTheme.text)
            } else { ProgressView(L10n.tr("正在打开持仓…")) }
        }.frame(maxWidth: .infinity, maxHeight: .infinity).background(GoldTheme.background)
            .task { openWorkspace() }
    }
    private func openWorkspace() {
        do { cloud = try HoldingsCloud(session: session, guestContainer: guestContainer); storageError = nil }
        catch { storageError = error.localizedDescription }
    }
}

private struct GoldWorkspaceView: View {
    @Bindable var session: AuthSession
    @Bindable var membership: MembershipStore
    @Bindable var remoteConfig: RemoteAppConfigStore
    let cloud: HoldingsCloud
    @Binding var selectedTab: Int
    @Binding var pendingChanlunAfterLogin: Bool
    @Environment(\.scenePhase) private var scenePhase
    @Environment(AppLanguageStore.self) private var languageStore
    @AppStorage private var marketBasisRaw: String
    @AppStorage("market.showHoldingOverlay") private var showHoldingOverlay = true
    @AppStorage("holdings.currentBook") private var currentBook = "默认账本"
    @AppStorage("holdings.hideAmounts") private var hideAmounts = false
    @AppStorage(OnboardingStorageKey.completedVersion, store: .standard) private var onboardingCompletedVersion = 0
    @AppStorage(OnboardingStorageKey.paywallShownVersion, store: .standard) private var onboardingPaywallShownVersion = 0
    @AppStorage(OnboardingStorageKey.quickStartDismissed, store: .standard) private var quickStartDismissed = false
    @AppStorage(OnboardingStorageKey.visitedChartOverlay, store: .standard) private var visitedChartOverlay = false
    @AppStorage(OnboardingStorageKey.visitedCalendar, store: .standard) private var visitedCalendar = false
    @State private var quoteStore = LiveGoldQuoteStore()
    @State private var showingAdd = HoldingsDesignPreview.isEnabled && ProcessInfo.processInfo.arguments.contains("--preview-tab-4")
    @State private var showingCalculator = false
    @State private var showingOnboarding = false
    @State private var onboardingWasAutoLaunchedForNewUser = false
    @State private var pendingAddAfterOnboarding = false
    @State private var pendingOnboardingPaywallAfterFirstHolding = false
    @State private var hasEvaluatedOnboardingLaunch = false
    @State private var showingChartOverlayHint = false
    @State private var chartOverlayHintTask: Task<Void, Never>?
    @State private var showingMembershipPaywall = false
    @State private var paywallTrigger: PaywallTrigger = .account
    @State private var pendingMacroAfterPaywall = false
    @State private var macroOpenToken = 0
    @State private var showingLoginForChanlun = false
    @State private var showingChanlun = false

    init(
        session: AuthSession,
        membership: MembershipStore,
        remoteConfig: RemoteAppConfigStore,
        cloud: HoldingsCloud,
        selectedTab: Binding<Int>,
        pendingChanlunAfterLogin: Binding<Bool>
    ) {
        self.session = session
        self.membership = membership
        self.remoteConfig = remoteConfig
        self.cloud = cloud
        self._selectedTab = selectedTab
        self._pendingChanlunAfterLogin = pendingChanlunAfterLogin
        let initialBasis = GoldMarketBasis.resolveInitialBasis(in: cloud.defaults)
        self._marketBasisRaw = AppStorage(
            wrappedValue: initialBasis.rawValue,
            GoldMarketBasis.storageKey,
            store: cloud.defaults
        )
    }

    private var marketBasis: GoldMarketBasis {
        GoldMarketBasis(rawValue: marketBasisRaw) ?? GoldMarketBasis.initialDefault()
    }

    private var marketBasisBinding: Binding<GoldMarketBasis> {
        Binding(
            get: { GoldMarketBasis(rawValue: marketBasisRaw) ?? GoldMarketBasis.initialDefault() },
            set: { marketBasisRaw = $0.rawValue }
        )
    }

    private var canAccessMacroDashboard: Bool {
        !remoteConfig.macroRequiresMembership || membership.isActive
    }

    private var showsMacroMembershipLock: Bool {
        MembershipGate.shouldShowMacroLockBadge(
            requiresMembership: remoteConfig.macroRequiresMembership,
            isMemberActive: membership.isActive
        )
    }

    private func openPaywall(trigger: PaywallTrigger) {
        paywallTrigger = trigger
        pendingMacroAfterPaywall = (trigger == .macro)
        showingMembershipPaywall = true
    }

    private func requestOpenMacroDashboard() {
        switch MembershipGate.evaluateMacroAccess(
            isMemberActive: membership.isActive,
            requiresMembership: remoteConfig.macroRequiresMembership
        ) {
        case .openPaywall:
            openPaywall(trigger: .macro)
        case .openDashboard:
            selectedTab = 0
            macroOpenToken += 1
        }
    }

    private func requestAddHolding() {
        let totalCount = (try? cloud.container.mainContext.fetchCount(FetchDescriptor<HoldingRecord>())) ?? 0
        switch MembershipGate.evaluateCreateHolding(
            existingTotalHoldingCount: totalCount,
            isEditingExisting: false,
            isMemberActive: membership.isActive,
            proFeaturesGateEnabled: remoteConfig.proFeaturesGateEnabled
        ) {
        case .allow:
            showingAdd = true
        case .openPaywall(let trigger):
            openPaywall(trigger: trigger)
        }
    }

    private func openChanlun() {
        switch MembershipGate.evaluateChanlunAccess(
            hasChanlunConfig: ChanlunWebConfiguration.current != nil,
            isMemberActive: membership.isActive,
            isSignedIn: session.user != nil,
            requiresMembership: false
        ) {
        case .unavailable:
            break
        case .openPaywall:
            openPaywall(trigger: .account)
        case .openLogin:
            pendingChanlunAfterLogin = true
            showingLoginForChanlun = true
        case .openChanlun:
            showingChanlun = true
        }
    }

    private func openMembership() {
        openPaywall(trigger: .account)
    }

    private func openOnboarding() {
        onboardingWasAutoLaunchedForNewUser = false
        showingOnboarding = true
    }

    private func presentOnboardingPaywallIfEligible() {
        guard OnboardingPaywallGate.shouldPresentAfterOnboarding(
            onboardingPaywallEnabled: remoteConfig.onboardingPaywallEnabled,
            isMemberActive: membership.isActive,
            paywallShownVersion: onboardingPaywallShownVersion,
            hadExistingHoldingsBeforeOnboarding: false
        ) else {
            return
        }
        onboardingPaywallShownVersion = OnboardingPaywallGate.currentVersion
        openPaywall(trigger: .onboarding)
    }

    private func evaluateOnboardingLaunch() {
        guard !hasEvaluatedOnboardingLaunch,
              !HoldingsDesignPreview.isEnabled,
              ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] == nil else {
            return
        }
        hasEvaluatedOnboardingLaunch = true
        let workspaceCount = (try? cloud.container.mainContext.fetchCount(FetchDescriptor<HoldingRecord>())) ?? 0
        let existingCount = max(workspaceCount, cloud.guestRecordCount)
        switch OnboardingGate.evaluateLaunch(
            completedVersion: onboardingCompletedVersion,
            existingHoldingCount: existingCount
        ) {
        case .present:
            onboardingWasAutoLaunchedForNewUser = true
            showingOnboarding = true
        case .markCompletedSilently:
            onboardingCompletedVersion = OnboardingGate.currentVersion
            onboardingPaywallShownVersion = OnboardingPaywallGate.currentVersion
        case .skip:
            if existingCount > 0 && onboardingPaywallShownVersion < OnboardingPaywallGate.currentVersion {
                onboardingPaywallShownVersion = OnboardingPaywallGate.currentVersion
            }
        }
    }

    private func openChartOverlayGuide() {
        visitedChartOverlay = true
        showHoldingOverlay = true
        selectedTab = 0
        chartOverlayHintTask?.cancel()
        withAnimation(.easeOut(duration: 0.22)) {
            showingChartOverlayHint = true
        }
        chartOverlayHintTask = Task { @MainActor in
            try? await Task.sleep(for: .seconds(4))
            guard !Task.isCancelled else { return }
            withAnimation(.easeInOut(duration: 0.2)) {
                showingChartOverlayHint = false
            }
        }
    }

    private func dismissChartOverlayHint() {
        chartOverlayHintTask?.cancel()
        chartOverlayHintTask = nil
        withAnimation(.easeInOut(duration: 0.18)) {
            showingChartOverlayHint = false
        }
    }

    var body: some View {
        GoldWorkspaceTabsStage(
            session: session,
            membership: membership,
            remoteConfig: remoteConfig,
            cloud: cloud,
            quoteStore: quoteStore,
            languageRevision: languageStore.revision,
            selectedTab: $selectedTab,
            marketBasis: marketBasis,
            marketBasisBinding: marketBasisBinding,
            currentBook: currentBook,
            hideAmounts: hideAmounts,
            showsMacroMembershipLock: showsMacroMembershipLock,
            macroOpenToken: macroOpenToken,
            showingChartOverlayHint: showingChartOverlayHint,
            onRequestOpenMacroDashboard: requestOpenMacroDashboard,
            onOpenCalculator: { showingCalculator = true },
            onOpenAddHolding: requestAddHolding,
            onOpenCalendar: {
                visitedCalendar = true
                selectedTab = 2
            },
            onOpenChartOverlay: openChartOverlayGuide,
            onRequireMembership: { trigger in
                openPaywall(trigger: trigger)
            },
            onOpenMembership: openMembership,
            onOpenChanlun: openChanlun,
            onOpenOnboarding: openOnboarding,
            onDismissChartOverlayHint: dismissChartOverlayHint
        )
        .modifier(
            GoldWorkspaceSheetsModifier(
                session: session,
                membership: membership,
                remoteConfig: remoteConfig,
                quoteStore: quoteStore,
                marketBasis: marketBasis,
                canAccessMacroDashboard: canAccessMacroDashboard,
                selectedTab: $selectedTab,
                macroOpenToken: $macroOpenToken,
                onboardingCompletedVersion: $onboardingCompletedVersion,
                showingAdd: $showingAdd,
                showingCalculator: $showingCalculator,
                showingOnboarding: $showingOnboarding,
                pendingAddAfterOnboarding: $pendingAddAfterOnboarding,
                onboardingWasAutoLaunchedForNewUser: $onboardingWasAutoLaunchedForNewUser,
                pendingOnboardingPaywallAfterFirstHolding: $pendingOnboardingPaywallAfterFirstHolding,
                showingMembershipPaywall: $showingMembershipPaywall,
                paywallTrigger: paywallTrigger,
                pendingMacroAfterPaywall: $pendingMacroAfterPaywall,
                showingLoginForChanlun: $showingLoginForChanlun,
                pendingChanlunAfterLogin: $pendingChanlunAfterLogin,
                showingChanlun: $showingChanlun,
                onPresentOnboardingPaywallIfEligible: presentOnboardingPaywallIfEligible
            )
        )
        .modifier(
            GoldWorkspaceLifecycleModifier(
                session: session,
                cloud: cloud,
                quoteStore: quoteStore,
                scenePhase: scenePhase,
                selectedTab: $selectedTab,
                marketBasisRaw: $marketBasisRaw,
                showHoldingOverlay: showHoldingOverlay,
                showingChartOverlayHint: showingChartOverlayHint,
                visitedCalendar: $visitedCalendar,
                visitedChartOverlay: $visitedChartOverlay,
                pendingChanlunAfterLogin: $pendingChanlunAfterLogin,
                showingChanlun: $showingChanlun,
                onDismissChartOverlayHint: dismissChartOverlayHint,
                onEvaluateOnboardingLaunch: evaluateOnboardingLaunch,
                onCancelChartOverlayHintTask: {
                    chartOverlayHintTask?.cancel()
                    chartOverlayHintTask = nil
                }
            )
        )
    }
}

private struct GoldWorkspaceTabsStage: View {
    let session: AuthSession
    let membership: MembershipStore
    let remoteConfig: RemoteAppConfigStore
    let cloud: HoldingsCloud
    let quoteStore: LiveGoldQuoteStore
    let languageRevision: Int
    @Binding var selectedTab: Int
    let marketBasis: GoldMarketBasis
    let marketBasisBinding: Binding<GoldMarketBasis>
    let currentBook: String
    let hideAmounts: Bool
    let showsMacroMembershipLock: Bool
    let macroOpenToken: Int
    let showingChartOverlayHint: Bool
    let onRequestOpenMacroDashboard: () -> Void
    let onOpenCalculator: () -> Void
    let onOpenAddHolding: () -> Void
    let onOpenCalendar: () -> Void
    let onOpenChartOverlay: () -> Void
    let onRequireMembership: (PaywallTrigger) -> Void
    let onOpenMembership: () -> Void
    let onOpenChanlun: () -> Void
    let onOpenOnboarding: () -> Void
    let onDismissChartOverlayHint: () -> Void
    @State private var tabScrollRequests: [GoldPrimaryTab: Int] = [:]

    var body: some View {
        GeometryReader { geometry in
            let tabBarLayout = GoldTabBarLayout.resolve(
                containerWidth: geometry.size.width,
                safeAreaBottom: geometry.safeAreaInsets.bottom
            )
            ZStack(alignment: .bottom) {
                GoldTheme.background.ignoresSafeArea()

                // Keep all 4 primary tabs alive so switching tabs preserves scroll, navigation stacks, and chart state.
                ZStack {
                    HomeView(
                        marketBasis: marketBasisBinding,
                        quoteStore: quoteStore,
                        membership: membership,
                        remoteConfig: remoteConfig,
                        bottomTabBarInset: tabBarLayout.homeAdditionalBottomInset,
                        isActive: selectedTab == 0,
                        showsMacroMembershipLock: showsMacroMembershipLock,
                        macroOpenToken: macroOpenToken,
                        onRequestOpenMacroDashboard: onRequestOpenMacroDashboard,
                        onOpenCalculator: onOpenCalculator
                    )
                    .id(languageRevision)
                    .opacity(selectedTab == 0 ? 1 : 0)
                    .allowsHitTesting(selectedTab == 0)
                    .accessibilityHidden(selectedTab != 0)

                    HoldingsView(
                        marketBasis: marketBasis,
                        cloud: cloud,
                        quoteStore: quoteStore,
                        membership: membership,
                        remoteConfig: remoteConfig,
                        isActive: selectedTab == 1,
                        onOpenCalendar: onOpenCalendar,
                        onOpenChartOverlay: onOpenChartOverlay,
                        onRequireMembership: onRequireMembership
                    )
                    .id(languageRevision)
                    .opacity(selectedTab == 1 ? 1 : 0)
                    .allowsHitTesting(selectedTab == 1)
                    .accessibilityHidden(selectedTab != 1)

                    HoldingsCalendarSheet(
                        initialBook: currentBook,
                        hideAmounts: hideAmounts,
                        marketBasis: marketBasis,
                        quoteStore: quoteStore,
                        membership: membership,
                        remoteConfig: remoteConfig,
                        isEmbeddedTab: true,
                        isActive: selectedTab == 2,
                        onRequireMembership: onRequireMembership
                    )
                    .id(languageRevision)
                    .opacity(selectedTab == 2 ? 1 : 0)
                    .allowsHitTesting(selectedTab == 2)
                    .accessibilityHidden(selectedTab != 2)

                    AccountHoldingsProfileBridge { records in
                        AccountView(
                            session: session,
                            cloud: cloud,
                            membership: membership,
                            remoteConfig: remoteConfig,
                            quoteStore: quoteStore,
                            onCalculator: onOpenCalculator,
                            onAdd: onOpenAddHolding,
                            records: records,
                            isActive: selectedTab == 3,
                            onOpenMembership: onOpenMembership,
                            onOpenChanlun: onOpenChanlun,
                            onOpenOnboarding: onOpenOnboarding
                        )
                    }
                    .opacity(selectedTab == 3 ? 1 : 0)
                    .allowsHitTesting(selectedTab == 3)
                    .accessibilityHidden(selectedTab != 3)
                }
                .environment(\.goldTabScrollRequests, tabScrollRequests)
                .environment(\.goldBasisSelection, marketBasisBinding)
                .environment(\.goldTabBarAdditionalBottomInset, tabBarLayout.additionalSafeAreaBottomInset)

                GoldFloatingTabBar(
                    selectedTab: $selectedTab,
                    layout: tabBarLayout,
                    onAdd: onOpenAddHolding,
                    onReselect: { tabScrollRequests[$0, default: 0] += 1 }
                )

                if selectedTab == 0 && showingChartOverlayHint {
                    VStack {
                        HStack(spacing: 8) {
                            Image(systemName: "chart.xyaxis.line")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(GoldTheme.gold)
                            Text(L10n.tr("已开启「持仓」叠加 · 切至近 1 月及以上可看保本线与买入红点"))
                                .font(.caption.weight(.medium))
                                .foregroundStyle(GoldTheme.text)
                                .lineLimit(2)
                                .fixedSize(horizontal: false, vertical: true)
                            Spacer(minLength: 4)
                            Button(action: onDismissChartOverlayHint) {
                                Image(systemName: "xmark")
                                    .font(.caption2.weight(.bold))
                                    .foregroundStyle(GoldTheme.textSecondary)
                                    .frame(width: 28, height: 28)
                                    .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel(L10n.tr("关闭提示"))
                        }
                        .padding(.horizontal, 14)
                        .padding(.vertical, 10)
                        .background(GoldTheme.card.opacity(0.96), in: GoldTheme.subCardShape)
                        .overlay(
                            GoldTheme.subCardShape.strokeBorder(GoldTheme.gold.opacity(0.32), lineWidth: 1)
                        )
                        .shadow(color: GoldTheme.tabBarShadow, radius: 10, x: 0, y: 4)
                        .padding(.horizontal, 18)
                        .padding(.top, 58)
                        Spacer(minLength: 0)
                    }
                    .transition(.move(edge: .top).combined(with: .opacity))
                    .zIndex(2)
                }
            }
            .ignoresSafeArea(edges: .bottom)
        }
    }
}

private struct GoldWorkspaceSheetsModifier: ViewModifier {
    let session: AuthSession
    let membership: MembershipStore
    let remoteConfig: RemoteAppConfigStore
    let quoteStore: LiveGoldQuoteStore
    let marketBasis: GoldMarketBasis
    let canAccessMacroDashboard: Bool
    @Binding var selectedTab: Int
    @Binding var macroOpenToken: Int
    @Binding var onboardingCompletedVersion: Int
    @Binding var showingAdd: Bool
    @Binding var showingCalculator: Bool
    @Binding var showingOnboarding: Bool
    @Binding var pendingAddAfterOnboarding: Bool
    @Binding var onboardingWasAutoLaunchedForNewUser: Bool
    @Binding var pendingOnboardingPaywallAfterFirstHolding: Bool
    @Binding var showingMembershipPaywall: Bool
    let paywallTrigger: PaywallTrigger
    @Binding var pendingMacroAfterPaywall: Bool
    @Binding var showingLoginForChanlun: Bool
    @Binding var pendingChanlunAfterLogin: Bool
    @Binding var showingChanlun: Bool
    let onPresentOnboardingPaywallIfEligible: () -> Void

    func body(content: Content) -> some View {
        content
            .sheet(isPresented: $showingAdd, onDismiss: {
                if pendingOnboardingPaywallAfterFirstHolding {
                    pendingOnboardingPaywallAfterFirstHolding = false
                    onboardingWasAutoLaunchedForNewUser = false
                    onPresentOnboardingPaywallIfEligible()
                }
            }) {
                AddHoldingSheet(
                    defaultUnitPrice: quoteStore.quote(for: marketBasis)?.cnyPerGram,
                    marketBasis: marketBasis,
                    membership: membership,
                    remoteConfig: remoteConfig
                )
            }
            .sheet(isPresented: $showingCalculator) {
                GoldCalculatorSheet(
                    quote: quoteStore.quote(for: marketBasis),
                    quoteFailed: quoteStore.isFailed(for: marketBasis),
                    marketBasis: marketBasis,
                    membership: membership,
                    remoteConfig: remoteConfig
                )
            }
            .sheet(isPresented: $showingOnboarding, onDismiss: {
                if onboardingCompletedVersion < OnboardingGate.currentVersion {
                    onboardingCompletedVersion = OnboardingGate.currentVersion
                }
                if pendingAddAfterOnboarding {
                    pendingAddAfterOnboarding = false
                    showingAdd = true
                } else if onboardingWasAutoLaunchedForNewUser {
                    onboardingWasAutoLaunchedForNewUser = false
                    onPresentOnboardingPaywallIfEligible()
                }
            }) {
                OnboardingSheetView(
                    onCompleteAndRecord: {
                        onboardingCompletedVersion = OnboardingGate.currentVersion
                        pendingAddAfterOnboarding = true
                        if onboardingWasAutoLaunchedForNewUser {
                            pendingOnboardingPaywallAfterFirstHolding = true
                        }
                        showingOnboarding = false
                    },
                    onDismiss: {
                        onboardingCompletedVersion = OnboardingGate.currentVersion
                        showingOnboarding = false
                    }, session: session
                )
                .presentationBackground(GoldTheme.background)
            }
            .sheet(isPresented: $showingMembershipPaywall, onDismiss: {
                if pendingMacroAfterPaywall {
                    pendingMacroAfterPaywall = false
                    if canAccessMacroDashboard {
                        selectedTab = 0
                        macroOpenToken += 1
                    }
                }
            }) {
                MembershipPaywallSheet(
                    membership: membership,
                    trigger: paywallTrigger,
                    autoDismissOnUnlock: paywallTrigger != .account,
                    onOpenMacroDashboard: {
                        pendingMacroAfterPaywall = true
                        showingMembershipPaywall = false
                    }
                )
            }
            .sheet(isPresented: $showingLoginForChanlun, onDismiss: {
                if session.user == nil {
                    pendingChanlunAfterLogin = false
                } else if pendingChanlunAfterLogin {
                    pendingChanlunAfterLogin = false
                    showingChanlun = true
                }
            }) {
                AuthenticationSheet(session: session)
            }
            .fullScreenCover(isPresented: $showingChanlun) {
                if let configuration = ChanlunWebConfiguration.current {
                    ChanlunWebPage(configuration: configuration, session: session)
                }
            }
    }
}

private struct GoldWorkspaceLifecycleModifier: ViewModifier {
    let session: AuthSession
    let cloud: HoldingsCloud
    let quoteStore: LiveGoldQuoteStore
    let scenePhase: ScenePhase
    @Binding var selectedTab: Int
    @Binding var marketBasisRaw: String
    let showHoldingOverlay: Bool
    let showingChartOverlayHint: Bool
    @Binding var visitedCalendar: Bool
    @Binding var visitedChartOverlay: Bool
    @Binding var pendingChanlunAfterLogin: Bool
    @Binding var showingChanlun: Bool
    let onDismissChartOverlayHint: () -> Void
    let onEvaluateOnboardingLaunch: () -> Void
    let onCancelChartOverlayHintTask: () -> Void

    private var currentMarketBasis: GoldMarketBasis {
        GoldMarketBasis(rawValue: marketBasisRaw) ?? GoldMarketBasis.initialDefault()
    }

    func body(content: Content) -> some View {
        content
            .sensoryFeedback(.selection, trigger: selectedTab)
            .onChange(of: selectedTab) { _, tab in
                if tab == 2 {
                    visitedCalendar = true
                }
                if tab != 0 && showingChartOverlayHint {
                    onDismissChartOverlayHint()
                }
            }
            .onChange(of: showHoldingOverlay) { _, _ in
                visitedChartOverlay = true
            }
            .onReceive(NotificationCenter.default.publisher(for: .marketCacheCleared)) { _ in
                quoteStore.clearCache()
                Task { await quoteStore.refresh(basis: currentMarketBasis) }
            }
            .task(id: cloud.id) {
                onEvaluateOnboardingLaunch()
                if pendingChanlunAfterLogin,
                   session.user != nil,
                   ChanlunWebConfiguration.current != nil {
                    pendingChanlunAfterLogin = false
                    showingChanlun = true
                }
            }
            .task(id: scenePhase) {
                guard scenePhase == .active else { return }
                async let cloudSync: Void = cloud.run()
                async let quotePolling: Void = quoteStore.start(
                    primaryBasis: { self.currentMarketBasis },
                    shouldRefreshSecondary: {
                        let secondary: GoldMarketBasis = self.currentMarketBasis == .domestic ? .international : .domestic
                        return self.selectedTab == 0 || self.quoteStore.quote(for: secondary) == nil
                    }
                )
                _ = await (cloudSync, quotePolling)
            }
            .onDisappear(perform: onCancelChartOverlayHintTask)
            .modifier(HoldingAlertsLifecycle())
    }
}

/// 隔离报价订阅边界的零尺寸桥接视图：仅在所在 Tab 激活时挂载，
/// 非激活 Tab 不读取 `LiveGoldQuoteStore` 属性，避免后台 5 秒报价触发不可见 Tab 重绘；
/// 切回激活时立即在 `onAppear` 同步最新报价与失败状态。
struct LiveQuoteSyncBridge: View {
    let quoteStore: LiveGoldQuoteStore
    let basis: GoldMarketBasis
    let onUpdate: @MainActor (GoldQuote?, Bool) -> Void

    var body: some View {
        let latest = quoteStore.quote(for: basis)
        let failed = quoteStore.isFailed(for: basis)
        Color.clear
            .frame(width: 0, height: 0)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
            .onAppear {
                onUpdate(latest, failed)
            }
            .onChange(of: latest) { _, updated in
                onUpdate(updated, quoteStore.isFailed(for: basis))
            }
            .onChange(of: failed) { _, updatedFailed in
                onUpdate(quoteStore.quote(for: basis), updatedFailed)
            }
            .onChange(of: basis) { _, updatedBasis in
                onUpdate(quoteStore.quote(for: updatedBasis), quoteStore.isFailed(for: updatedBasis))
            }
    }
}
