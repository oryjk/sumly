import SwiftUI
import SwiftData

struct AccountSettingsView: View {
    @Bindable var session: AuthSession
    var cloud: HoldingsCloud? = nil
    var membership: MembershipStore? = nil
    var remoteConfig: RemoteAppConfigStore? = nil
    var languageStore: AppLanguageStore = .shared
    var onOpenChanlun: (() -> Void)? = nil
    @AppStorage(GoldMarketBasis.storageKey) private var marketBasisRaw = GoldMarketBasis.initialDefault().rawValue
    @State private var confirmImport = false
    @State private var confirmConflict = false
    @State private var clearingCache = false
    @State private var cacheNotice: String?
    @State private var allowedEmailLink: AppleEmailLinkScope?
    @State private var selectedEmailLink: AppleEmailLinkScope?

    private var marketBasis: GoldMarketBasis {
        GoldMarketBasis(rawValue: marketBasisRaw) ?? GoldMarketBasis.initialDefault()
    }

    var body: some View {
        let _ = languageStore.revision
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                AccountSettingsCloudSyncSection(
                    session: session,
                    cloud: cloud,
                    onRequestImport: { confirmImport = true },
                    onRequestConflictResolution: { confirmConflict = true }
                )
                if let scope = session.appleEmailLinkScope, allowedEmailLink == scope {
                    crossDeviceLoginSection(scope: scope)
                }
                languageSection
                storageCacheSection
                feedbackSection
                aboutAndComplianceSection
                if ChanlunWebConfiguration.current != nil, let onOpenChanlun {
                    experimentalSection(onOpenChanlun: onOpenChanlun)
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 16)
        }
        .background(GoldTheme.background)
        .foregroundStyle(GoldTheme.text)
        .navigationTitle(L10n.tr("设置"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .task(id: session.appleEmailLinkScope) { await loadEmailLink() }
        .sheet(item: $selectedEmailLink, onDismiss: { Task { await loadEmailLink() } }) { scope in
            AppleEmailLinkSheet(session: session, scope: scope)
        }
        .confirmationDialog(L10n.tr("将游客记录导入当前账户？"), isPresented: $confirmImport, titleVisibility: .visible) {
            Button(L10n.tr("导入并同步")) { Task { await cloud?.importGuestRecords() } }
        } message: {
            Text(L10n.fmt("导入到 %@。记录使用原有 ID，重复导入跳过相同记录。游客原记录会保留。", session.user?.maskedIdentifier ?? ""))
        }
        .confirmationDialog(L10n.tr("处理多设备修改冲突"), isPresented: $confirmConflict, titleVisibility: .visible) {
            Button(L10n.tr("冲突记录保留本机版本")) { Task { await cloud?.sync(choice: .local) } }
            Button(L10n.tr("冲突记录使用云端版本"), role: .destructive) { Task { await cloud?.sync(choice: .remote) } }
        } message: {
            Text(L10n.tr("同一购入记录及其部分处置记录作为整体选择，其他记录自动合并。选择某一版本将放弃这些冲突记录在另一端的更改（包括删除）。"))
        }
    }

    // MARK: - 2. 跨设备登录（Apple 绑定邮箱）

    private func crossDeviceLoginSection(scope: AppleEmailLinkScope) -> some View {
        let linked = session.user?.email != nil
        return VStack(alignment: .leading, spacing: 8) {
            AccountSectionHeader(title: L10n.tr("跨设备登录"))

            VStack(alignment: .leading, spacing: 14) {
                HStack(spacing: 12) {
                    AccountRowIconBadge(systemName: "envelope.fill")
                    VStack(alignment: .leading, spacing: 2) {
                        Text(L10n.tr("Apple 账户绑定邮箱"))
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(GoldTheme.text)
                        Text(L10n.tr("支持在 Android 等其他设备登录"))
                            .font(.subheadline)
                            .foregroundStyle(GoldTheme.textSecondary)
                    }
                    Spacer(minLength: 6)
                    Text(linked ? L10n.tr("已绑定") : L10n.tr("未绑定"))
                        .font(.system(.caption, design: .rounded).weight(.semibold))
                        .foregroundStyle(linked ? GoldTheme.down : GoldTheme.textSecondary)
                        .padding(.horizontal, 9)
                        .padding(.vertical, 4)
                        .background(
                            linked ? GoldTheme.down.opacity(0.14) : GoldTheme.calendarCell,
                            in: GoldTheme.capsuleShape
                        )
                        .overlay(
                            GoldTheme.capsuleShape.strokeBorder(
                                linked ? GoldTheme.down.opacity(0.35) : GoldTheme.cardStroke,
                                lineWidth: 0.8
                            )
                        )
                }

                if linked {
                    HStack(spacing: 8) {
                        Image(systemName: "checkmark.circle.fill")
                            .font(.footnote)
                            .foregroundStyle(GoldTheme.down)
                        Text(L10n.fmt("已绑定邮箱 %@", session.user?.maskedIdentifier ?? ""))
                            .font(.footnote.monospaced())
                            .foregroundStyle(GoldTheme.text)
                    }
                    .padding(12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(GoldTheme.background, in: GoldTheme.subCardShape)
                    .overlay(GoldTheme.subCardShape.strokeBorder(GoldTheme.cardStroke, lineWidth: 1))
                } else {
                    Button { selectedEmailLink = scope } label: {
                        HStack(spacing: 8) {
                            Image(systemName: "link")
                                .font(.footnote.weight(.semibold))
                            Text(L10n.tr("绑定邮箱登录"))
                                .font(.subheadline.weight(.semibold))
                            Spacer()
                            Image(systemName: "chevron.right")
                                .font(.subheadline.weight(.semibold))
                        }
                        .foregroundStyle(GoldTheme.goldSoft)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 12)
                        .frame(maxWidth: .infinity)
                        .background(GoldTheme.gold.opacity(0.12), in: GoldTheme.subCardShape)
                        .overlay(GoldTheme.subCardShape.strokeBorder(GoldTheme.gold.opacity(0.36), lineWidth: 1))
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("settings.appleEmailLink")

                    Text(L10n.tr("在 Android 使用绑定的邮箱，即可打开此账户的持仓和账本。"))
                        .font(.subheadline)
                        .foregroundStyle(GoldTheme.textSecondary)
                }
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(GoldTheme.card, in: GoldTheme.holdingsCardShape)
            .overlay(GoldTheme.holdingsCardShape.strokeBorder(GoldTheme.cardStroke, lineWidth: 1))
        }
    }

    // MARK: - 3. 语言 / Language

    private var languageSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            AccountSectionHeader(title: languageStore.isChinese ? "语言 / Language" : L10n.tr("语言"))

            NavigationLink {
                LanguageSelectionView(languageStore: languageStore)
                    .goldTabBarContentSafeArea()
            } label: {
                HStack(spacing: 12) {
                    AccountRowIconBadge(systemName: "globe")
                    VStack(alignment: .leading, spacing: 2) {
                        Text(L10n.tr("应用语言"))
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(GoldTheme.text)
                        Text(languageStore.isChinese ? "Language" : L10n.tr("语言设置"))
                            .font(.subheadline)
                            .foregroundStyle(GoldTheme.textSecondary)
                            .lineLimit(1)
                    }
                    Spacer(minLength: 8)
                    Text(languageStore.selected.nativeDisplayName)
                        .font(.footnote.weight(.medium))
                        .foregroundStyle(GoldTheme.goldSoft)
                        .lineLimit(1)
                    Image(systemName: "chevron.right")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(GoldTheme.textFaint)
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 13)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityIdentifier("settings.language")
            .background(GoldTheme.card, in: GoldTheme.holdingsCardShape)
            .overlay(GoldTheme.holdingsCardShape.strokeBorder(GoldTheme.cardStroke, lineWidth: 1))
        }
    }

    // MARK: - 4. 数据备份与缓存

    private var storageCacheSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            AccountSectionHeader(title: L10n.tr("数据与缓存"))

            VStack(alignment: .leading, spacing: 14) {
                if let cloud {
                    AccountSettingsCSVExportRow(
                        membership: membership,
                        remoteConfig: remoteConfig
                    )
                        .modelContainer(cloud.container)
                } else {
                    AccountSettingsCSVExportRowPlaceholder()
                }

                GoldTheme.cardStroke.frame(height: 1)

                Button {
                    Task {
                        clearingCache = true
                        defer { clearingCache = false }
                        do {
                            try await MarketHistoryCache.shared.clear()
                            cacheNotice = L10n.tr("行情缓存已清除，下次查看时重新下载。")
                        } catch {
                            cacheNotice = L10n.tr("清除失败，请重试。")
                        }
                    }
                } label: {
                    HStack(spacing: 12) {
                        AccountRowIconBadge(systemName: "trash.fill")
                        VStack(alignment: .leading, spacing: 2) {
                            Text(L10n.tr("清除行情缓存"))
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(GoldTheme.text)
                            Text(L10n.tr("仅清理本地行情历史"))
                                .font(.subheadline)
                                .foregroundStyle(GoldTheme.textSecondary)
                                .lineLimit(1)
                        }
                        Spacer(minLength: 8)
                        if clearingCache {
                            ProgressView()
                                .tint(GoldTheme.gold)
                        } else {
                            Text(L10n.tr("清除"))
                                .font(.system(.subheadline, design: .rounded).weight(.semibold))
                                .foregroundStyle(GoldTheme.goldSoft)
                                .padding(.horizontal, 12)
                                .padding(.vertical, 6)
                                .background(GoldTheme.background, in: GoldTheme.capsuleShape)
                                .overlay(GoldTheme.capsuleShape.strokeBorder(GoldTheme.gold.opacity(0.32), lineWidth: 1))
                        }
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .disabled(clearingCache)
                .accessibilityIdentifier("settings.clearMarketCache")

                Text(cacheNotice ?? L10n.tr("清除已下载的行情数据，保留持仓记录和登录状态。"))
                    .font(.subheadline)
                    .foregroundStyle(cacheNotice == nil ? GoldTheme.textFaint : GoldTheme.goldSoft)
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(GoldTheme.card, in: GoldTheme.holdingsCardShape)
            .overlay(GoldTheme.holdingsCardShape.strokeBorder(GoldTheme.cardStroke, lineWidth: 1))
        }
    }

    // MARK: - 5. 意见与反馈

    private var feedbackSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            AccountSectionHeader(title: FeedbackCopy.entryTitle)

            NavigationLink {
                FeedbackCenterView(session: session, marketBasis: marketBasis)
                    .goldTabBarContentSafeArea()
            } label: {
                HStack(spacing: 12) {
                    AccountRowIconBadge(systemName: "bubble.left.and.text.bubble.right.fill")
                    VStack(alignment: .leading, spacing: 2) {
                        Text(FeedbackCopy.entryTitle)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(GoldTheme.text)
                        Text(FeedbackCopy.entrySubtitle)
                            .font(.subheadline)
                            .foregroundStyle(GoldTheme.textSecondary)
                            .lineLimit(1)
                            .minimumScaleFactor(0.85)
                    }
                    Spacer(minLength: 8)
                    Image(systemName: "chevron.right")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(GoldTheme.textFaint)
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 13)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityIdentifier("settings.feedback")
            .background(GoldTheme.card, in: GoldTheme.holdingsCardShape)
            .overlay(GoldTheme.holdingsCardShape.strokeBorder(GoldTheme.cardStroke, lineWidth: 1))
        }
    }

    // MARK: - 6. 关于与备案

    private var aboutAndComplianceSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            AccountSectionHeader(title: L10n.tr("关于与备案"))

            VStack(spacing: 0) {
                HStack(spacing: 12) {
                    AccountRowIconBadge(systemName: "info.circle.fill")
                    Text(L10n.tr("应用版本"))
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(GoldTheme.text)
                    Spacer()
                    Text(AccountAppVersionFormatter.format(includeBuild: true))
                        .font(.footnote.monospacedDigit())
                        .foregroundStyle(GoldTheme.textSecondary)
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 13)

                GoldTheme.cardStroke
                    .frame(height: 1)
                    .padding(.leading, 60)

                Link(destination: URL(string: "https://beian.miit.gov.cn/")!) {
                    HStack(spacing: 12) {
                        AccountRowIconBadge(systemName: "checkmark.shield.fill")
                        VStack(alignment: .leading, spacing: 2) {
                            Text(AccountProfileCopy.icpTitle)
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(GoldTheme.text)
                            Text(AccountProfileCopy.icpNumber)
                                .font(.subheadline.monospacedDigit())
                                .foregroundStyle(GoldTheme.goldSoft)
                        }
                        Spacer(minLength: 8)
                        Image(systemName: "arrow.up.right")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(GoldTheme.textFaint)
                    }
                    .padding(.horizontal, 14)
                    .padding(.vertical, 13)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityHint(L10n.tr("打开工信部备案查询系统"))
            }
            .background(GoldTheme.card, in: GoldTheme.holdingsCardShape)
            .overlay(GoldTheme.holdingsCardShape.strokeBorder(GoldTheme.cardStroke, lineWidth: 1))

            Text(AccountProfileCopy.disclaimer)
                .font(.footnote)
                .foregroundStyle(GoldTheme.textFaint)
                .padding(.horizontal, 4)
                .padding(.top, 2)
        }
    }

    // MARK: - 7. 实验室（非核心拓展入口）

    private func experimentalSection(onOpenChanlun: @escaping () -> Void) -> some View {
        let showsLock = false
        return VStack(alignment: .leading, spacing: 8) {
            AccountSectionHeader(title: L10n.tr("实验室"))

            Button(action: onOpenChanlun) {
                HStack(spacing: 12) {
                    AccountRowIconBadge(systemName: "chart.line.uptrend.xyaxis")
                    VStack(alignment: .leading, spacing: 2) {
                        HStack(spacing: 6) {
                            Text(L10n.tr("禅观"))
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(GoldTheme.text)
                            if showsLock {
                                Text(MembershipCopy.chanlunMemberBadge)
                                    .font(.system(.caption, design: .rounded).weight(.semibold))
                                    .foregroundStyle(GoldTheme.gold)
                                    .padding(.horizontal, 7)
                                    .padding(.vertical, 2)
                                    .background(GoldTheme.gold.opacity(0.14), in: GoldTheme.capsuleShape)
                            }
                        }
                        Text(L10n.tr("高阶多周期走势与个人复盘视图"))
                            .font(.subheadline)
                            .foregroundStyle(GoldTheme.textSecondary)
                            .lineLimit(1)
                            .minimumScaleFactor(0.85)
                    }
                    Spacer(minLength: 8)
                    Image(systemName: "chevron.right")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(GoldTheme.textFaint)
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 13)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityIdentifier("settings.chanlun")
            .background(GoldTheme.card, in: GoldTheme.holdingsCardShape)
            .overlay(GoldTheme.holdingsCardShape.strokeBorder(GoldTheme.cardStroke, lineWidth: 1))
        }
    }

    // MARK: - 能力校验

    private func loadEmailLink() async {
        allowedEmailLink = nil
        guard let scope = session.appleEmailLinkScope,
              let capabilities = try? await session.service.fetch(AuthCapabilities.self, .capabilities),
              capabilities.canLinkAppleEmail, scope == session.appleEmailLinkScope,
              (try? await session.loadAppleEmailProfile(scope)) != nil,
              !Task.isCancelled, scope == session.appleEmailLinkScope else { return }
        allowedEmailLink = scope
    }
}

/// 独立观察云同步状态的子视图：每次渲染仅计算一次 `AccountCloudStatusBadge`，
/// 并把 `HoldingsCloud` 的状态变化隔离在云同步卡片内部，避免整个设置页重绘。
private struct AccountSettingsCloudSyncSection: View {
    let session: AuthSession
    let cloud: HoldingsCloud?
    let onRequestImport: () -> Void
    let onRequestConflictResolution: () -> Void

    var body: some View {
        let badge = AccountCloudStatusBadge.from(session: session, cloud: cloud)
        let signedIn = session.user != nil
        let statusText = cloud != nil
            ? badge.detail
            : L10n.tr("登录后持仓与账本保存到服务端，本机保留离线缓存。")

        VStack(alignment: .leading, spacing: 8) {
            AccountSectionHeader(title: signedIn ? L10n.tr("账户持仓云同步") : L10n.tr("游客持仓"))

            VStack(alignment: .leading, spacing: 14) {
                HStack(spacing: 12) {
                    AccountRowIconBadge(systemName: signedIn ? "icloud.fill" : "iphone")
                    VStack(alignment: .leading, spacing: 2) {
                        Text(signedIn ? L10n.tr("云端同步状态") : L10n.tr("本机游客持仓"))
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(GoldTheme.text)
                        Text(signedIn ? L10n.tr("离线可记录，联网自动合并") : L10n.tr("记录保存在当前设备"))
                            .font(.subheadline)
                            .foregroundStyle(GoldTheme.textSecondary)
                    }
                    Spacer(minLength: 6)
                    statusCapsule(badge: badge)
                }

                Text(statusText)
                    .font(.footnote)
                    .foregroundStyle(GoldTheme.textSecondary)
                    .lineSpacing(4)
                    .padding(12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(GoldTheme.background, in: GoldTheme.subCardShape)
                    .overlay(GoldTheme.subCardShape.strokeBorder(GoldTheme.cardStroke, lineWidth: 1))

                if let cloud, signedIn {
                    VStack(spacing: 10) {
                        Button { Task { await cloud.sync() } } label: {
                            HStack(spacing: 8) {
                                if badge.isSyncing {
                                    ProgressView()
                                        .controlSize(.small)
                                        .tint(GoldTheme.onGold)
                                } else {
                                    Image(systemName: "arrow.triangle.2.circlepath")
                                        .font(.footnote.bold())
                                }
                                Text(badge.isSyncing ? L10n.tr("正在同步…") : L10n.tr("立即同步"))
                            }
                        }
                        .buttonStyle(GoldPrimaryButtonStyle())
                        .disabled(badge.isSyncing)
                        .sensoryFeedback(.success, trigger: cloud.lastSyncedAt)

                        if badge.conflictCount > 0 {
                            Button(action: onRequestConflictResolution) {
                                HStack(spacing: 8) {
                                    Image(systemName: "exclamationmark.triangle.fill")
                                        .font(.footnote.weight(.semibold))
                                    Text(L10n.fmt("处理同步冲突（%d 条）", badge.conflictCount))
                                        .font(.subheadline.weight(.semibold))
                                    Spacer()
                                    Image(systemName: "chevron.right")
                                        .font(.subheadline.weight(.semibold))
                                }
                                .foregroundStyle(GoldTheme.up)
                                .padding(.horizontal, 14)
                                .padding(.vertical, 12)
                                .frame(maxWidth: .infinity)
                                .background(GoldTheme.up.opacity(0.13), in: GoldTheme.subCardShape)
                                .overlay(GoldTheme.subCardShape.strokeBorder(GoldTheme.up.opacity(0.38), lineWidth: 1))
                            }
                            .buttonStyle(.plain)
                        }

                        if badge.guestRecordCount > 0 {
                            VStack(alignment: .leading, spacing: 8) {
                                Button(action: onRequestImport) {
                                    HStack(spacing: 8) {
                                        Image(systemName: "tray.and.arrow.down.fill")
                                            .font(.footnote.weight(.semibold))
                                        Text(L10n.fmt("导入此设备的游客记录（%d 条）", badge.guestRecordCount))
                                            .font(.subheadline.weight(.semibold))
                                            .lineLimit(1)
                                            .minimumScaleFactor(0.85)
                                        Spacer()
                                        Image(systemName: "chevron.right")
                                            .font(.subheadline.weight(.semibold))
                                    }
                                    .foregroundStyle(GoldTheme.goldSoft)
                                    .padding(.horizontal, 14)
                                    .padding(.vertical, 12)
                                    .frame(maxWidth: .infinity)
                                    .background(GoldTheme.gold.opacity(0.12), in: GoldTheme.subCardShape)
                                    .overlay(GoldTheme.subCardShape.strokeBorder(GoldTheme.gold.opacity(0.36), lineWidth: 1))
                                }
                                .buttonStyle(.plain)
                                .disabled(badge.isSyncing)

                                Text(L10n.tr("游客记录不会自动归入账户；导入后原记录仍保留，重复导入会跳过相同记录。"))
                                    .font(.subheadline)
                                    .foregroundStyle(GoldTheme.textFaint)
                                    .lineSpacing(3)
                            }
                        }
                    }
                }
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(GoldTheme.card, in: GoldTheme.holdingsCardShape)
            .overlay(GoldTheme.holdingsCardShape.strokeBorder(GoldTheme.cardStroke, lineWidth: 1))
        }
    }

    private func statusCapsule(badge: AccountCloudStatusBadge) -> some View {
        let foreground: Color = {
            switch badge.tone {
            case .synced: GoldTheme.down
            case .syncing: GoldTheme.gold
            case .pending: GoldTheme.goldSoft
            case .failed: GoldTheme.tempWarm
            case .conflict: GoldTheme.up
            case .guest: GoldTheme.textSecondary
            }
        }()
        let bg: Color = {
            switch badge.tone {
            case .synced: GoldTheme.down.opacity(0.14)
            case .syncing: GoldTheme.gold.opacity(0.14)
            case .pending: GoldTheme.gold.opacity(0.12)
            case .failed: GoldTheme.tempWarm.opacity(0.14)
            case .conflict: GoldTheme.up.opacity(0.14)
            case .guest: GoldTheme.calendarCell
            }
        }()
        let stroke: Color = {
            switch badge.tone {
            case .synced: GoldTheme.down.opacity(0.35)
            case .syncing: GoldTheme.gold.opacity(0.36)
            case .pending: GoldTheme.gold.opacity(0.3)
            case .failed: GoldTheme.tempWarm.opacity(0.42)
            case .conflict: GoldTheme.up.opacity(0.38)
            case .guest: GoldTheme.cardStroke
            }
        }()

        return HStack(spacing: 5) {
            AccountCloudToneIndicator(tone: badge.tone)
            Text(badge.title)
                .font(.system(.caption, design: .rounded).weight(.semibold))
                .foregroundStyle(foreground)
                .lineLimit(1)
        }
        .padding(.horizontal, 9)
        .padding(.vertical, 5)
        .background(bg, in: GoldTheme.capsuleShape)
        .overlay(GoldTheme.capsuleShape.strokeBorder(stroke, lineWidth: 0.8))
        .fixedSize(horizontal: true, vertical: false)
    }
}

/// 隔离持仓查询边界的一键 CSV 导出行：会员（或远程关闭门禁时）可直接导出全部记录备份，非会员触发 Paywall。
private struct AccountSettingsCSVExportRow: View {
    var membership: MembershipStore? = nil
    var remoteConfig: RemoteAppConfigStore? = nil
    @Query(sort: \HoldingRecord.timestamp, order: .reverse) private var records: [HoldingRecord]
    @State private var showingCSVPaywall = false

    private var csvAccessDecision: ProFeatureAccessDecision {
        guard let membership else { return .allow }
        return MembershipGate.evaluateCSVExport(
            isMemberActive: membership.isActive,
            proFeaturesGateEnabled: remoteConfig?.proFeaturesGateEnabled ?? true
        )
    }

    private var csvFile: HoldingsCSVShareFile? {
        guard !records.isEmpty else { return nil }
        let rows = records.map(HoldingsCSVRow.init(record:))
        return HoldingsCSVShareFile(
            data: HoldingsCSVExporter.exportData(rows: rows),
            filename: HoldingsCSVExporter.suggestedFilename()
        )
    }

    var body: some View {
        HStack(spacing: 12) {
            AccountRowIconBadge(systemName: "square.and.arrow.up.fill")
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 5) {
                    Text(L10n.tr("导出持仓数据 (CSV)"))
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(GoldTheme.text)
                    if case .openPaywall = csvAccessDecision {
                        Image(systemName: "crown.fill")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(GoldTheme.gold)
                    }
                }
                Text(records.isEmpty
                     ? L10n.tr("当前账本暂无可导出的持仓记录")
                     : L10n.fmt("共 %lld 条记录 · 兼容 Excel 与表格软件", Int64(records.count)))
                    .font(.subheadline)
                    .foregroundStyle(GoldTheme.textSecondary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.85)
            }
            Spacer(minLength: 8)
            if records.isEmpty {
                Text(L10n.tr("暂无记录"))
                    .font(.system(.footnote, design: .rounded).weight(.medium))
                    .foregroundStyle(GoldTheme.textFaint)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .background(GoldTheme.background, in: GoldTheme.capsuleShape)
                    .overlay(GoldTheme.capsuleShape.strokeBorder(GoldTheme.cardStroke, lineWidth: 0.8))
            } else if case .openPaywall = csvAccessDecision {
                Button {
                    showingCSVPaywall = true
                } label: {
                    HStack(spacing: 4) {
                        Image(systemName: "crown.fill")
                            .font(.caption.weight(.bold))
                        Text(L10n.tr("导出"))
                    }
                    .font(.system(.subheadline, design: .rounded).weight(.semibold))
                    .foregroundStyle(GoldTheme.onGold)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 6)
                    .background(GoldTheme.gold, in: GoldTheme.capsuleShape)
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("settings.exportCSV")
            } else if let csvFile {
                ShareLink(
                    item: csvFile,
                    preview: SharePreview(csvFile.filename, icon: Image(systemName: "tablecells"))
                ) {
                    Text(L10n.tr("导出"))
                        .font(.system(.subheadline, design: .rounded).weight(.semibold))
                        .foregroundStyle(GoldTheme.onGold)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 6)
                        .background(GoldTheme.gold, in: GoldTheme.capsuleShape)
                }
                .accessibilityIdentifier("settings.exportCSV")
            }
        }
        .sheet(isPresented: $showingCSVPaywall) {
            if let membership {
                MembershipPaywallSheet(
                    membership: membership,
                    trigger: .csvExport,
                    autoDismissOnUnlock: true
                )
            }
        }
    }
}

private struct AccountSettingsCSVExportRowPlaceholder: View {
    var body: some View {
        HStack(spacing: 12) {
            AccountRowIconBadge(systemName: "square.and.arrow.up.fill")
            VStack(alignment: .leading, spacing: 2) {
                Text(L10n.tr("导出持仓数据 (CSV)"))
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(GoldTheme.text)
                Text(L10n.tr("当前账本暂无可导出的持仓记录"))
                    .font(.subheadline)
                    .foregroundStyle(GoldTheme.textSecondary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.85)
            }
            Spacer(minLength: 8)
            Text(L10n.tr("暂无记录"))
                .font(.system(.footnote, design: .rounded).weight(.medium))
                .foregroundStyle(GoldTheme.textFaint)
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(GoldTheme.background, in: GoldTheme.capsuleShape)
                .overlay(GoldTheme.capsuleShape.strokeBorder(GoldTheme.cardStroke, lineWidth: 0.8))
        }
    }
}
