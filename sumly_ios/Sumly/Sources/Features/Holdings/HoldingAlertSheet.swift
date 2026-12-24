import SwiftUI
import SwiftData
import UserNotifications

struct HoldingAlertSheet: View {
    let record: HoldingRecord
    let basis: GoldMarketBasis
    var membership: MembershipStore? = nil
    var remoteConfig: RemoteAppConfigStore? = nil
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var context
    @State private var alerts: [HoldingAlert] = []
    @State private var values: [String] = []
    @State private var otherEnabledAlertCount = 0
    @State private var initialEnabledCountForRecord = 0
    @State private var showingAlertPaywall = false
    @State private var pendingAlertIndexAfterUnlock: Int?
    @State private var error: String?
    @State private var saving = false
    @State private var saveTask: Task<Void, Never>?

    private var shouldEnforceAlertGate: Bool {
        membership != nil && (remoteConfig?.proFeaturesGateEnabled ?? true)
    }

    private func toggleBinding(for index: Int) -> Binding<Bool> {
        Binding(
            get: { alerts.indices.contains(index) ? alerts[index].enabled : false },
            set: { nextValue in
                guard alerts.indices.contains(index) else { return }
                if nextValue && !alerts[index].enabled {
                    let nextEnabledForRecord = alerts.filter(\.enabled).count + 1
                    let decision = MembershipGate.evaluateEnableAlert(
                        otherEnabledAlertCount: otherEnabledAlertCount,
                        desiredEnabledCountForRecord: nextEnabledForRecord,
                        previousEnabledCountForRecord: initialEnabledCountForRecord,
                        isMemberActive: membership?.isActive ?? false,
                        proFeaturesGateEnabled: shouldEnforceAlertGate
                    )
                    if case .openPaywall = decision {
                        pendingAlertIndexAfterUnlock = index
                        showingAlertPaywall = true
                        return
                    }
                }
                alerts[index].enabled = nextValue
            }
        )
    }
    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    HStack(alignment: .top, spacing: 10) {
                        Image(systemName: "bell.badge")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(GoldTheme.gold)
                            .padding(.top, 1)
                        VStack(alignment: .leading, spacing: 4) {
                            Text(L10n.tr("当前为前台实时检查提醒"))
                                .font(.footnote.bold())
                                .foregroundStyle(GoldTheme.goldSoft)
                            Text(L10n.tr("仅在打开「记金」并位于前台、获取到有效新行情时检查触发；锁屏或退出期间暂不支持后台推送。"))
                                .font(.subheadline)
                                .foregroundStyle(GoldTheme.textSecondary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    .padding(12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(GoldTheme.gold.opacity(0.10), in: GoldTheme.subCardShape)
                    .overlay(GoldTheme.subCardShape.strokeBorder(GoldTheme.gold.opacity(0.32), lineWidth: 1))

                    Text(L10n.fmt("仅在你主动开启后提醒，使用%@参考金价。", basis.title))
                        .font(.subheadline).foregroundStyle(GoldTheme.textSecondary)
                    ForEach(alerts.indices, id: \.self) { i in
                        VStack(alignment: .leading, spacing: 10) {
                            Toggle(alerts[i].kind.title, isOn: toggleBinding(for: i)).tint(GoldTheme.gold)
                            if alerts[i].kind == .breakEven {
                                Text(L10n.tr("这笔黄金达到预计真实保本线。")).font(.subheadline).foregroundStyle(GoldTheme.textSecondary)
                            } else if alerts[i].enabled {
                                GoldInputField(title: alerts[i].kind == .returnPercent ? L10n.tr("收益率目标（%）") : alerts[i].kind == .price ? L10n.tr("参考金价（元/克）") : L10n.tr("预计盈利（元）"), text: $values[i])
                            }
                        }.goldCard()
                    }
                    Text(L10n.tr("首次开启先建立基线；仅从目标下方越过时通知。同一提醒冷却24小时，过时、异常或缺失行情不触发。"))
                        .font(.subheadline).foregroundStyle(GoldTheme.textSecondary)
                    if let error {
                        Text(error).font(.footnote).foregroundStyle(GoldTheme.up)
                        Button(L10n.tr("打开通知设置")) {
                            if let url = URL(string: UIApplication.openNotificationSettingsURLString) { UIApplication.shared.open(url) }
                        }.foregroundStyle(GoldTheme.gold)
                    }
                }.padding(GoldTheme.gutter).foregroundStyle(GoldTheme.text)
            }.background(GoldTheme.background)
                .goldKeyboardDismissable(showToolbar: false)
                .safeAreaInset(edge: .bottom, spacing: 0) {
                    GoldKeyboardActionBar {
                        Button(saving ? L10n.tr("正在保存…") : L10n.tr("保存提醒")) { saveTask = Task { await save() } }
                            .buttonStyle(GoldPrimaryButtonStyle())
                            .disabled(saving)
                    }
                }
                .navigationTitle(L10n.tr("持仓提醒")).navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .cancellationAction) { Button(L10n.tr("取消")) { dismiss() } } }
        }.onAppear { load() }.onDisappear { saveTask?.cancel() }.presentationBackground(GoldTheme.background)
            .sheet(isPresented: $showingAlertPaywall, onDismiss: {
                pendingAlertIndexAfterUnlock = nil
            }) {
                if let membership {
                    MembershipPaywallSheet(
                        membership: membership,
                        trigger: .alertLimit,
                        autoDismissOnUnlock: true,
                        onUnlocked: {
                            if let idx = pendingAlertIndexAfterUnlock, alerts.indices.contains(idx) {
                                alerts[idx].enabled = true
                            }
                            pendingAlertIndexAfterUnlock = nil
                        }
                    )
                }
            }
    }
    private func load() {
        alerts = HoldingAlertKind.allCases.map { kind in
            record.alerts.first { $0.kind == kind } ?? HoldingAlert(kind: kind,
                threshold: kind == .returnPercent ? 10 : kind == .profitAmount ? 3000 : kind == .price ? 900 : 0,
                enabled: false, basis: basis)
        }
        values = alerts.map { $0.threshold.moneyText }
        initialEnabledCountForRecord = record.alerts.filter(\.enabled).count
        otherEnabledAlertCount = computeOtherEnabledAlertCount()
    }

    private func computeOtherEnabledAlertCount() -> Int {
        guard let allRecords = try? context.fetch(FetchDescriptor<HoldingRecord>()) else { return 0 }
        return allRecords
            .filter { $0.id != record.id && $0.disposition == "holding" }
            .reduce(0) { partial, item in
                partial + item.alerts.filter(\.enabled).count
            }
    }

    private func save() async {
        guard record.disposition == "holding" else { error = L10n.tr("这笔持仓已处置，不能开启提醒。"); return }
        guard let candidate = HoldingAlertForm.merge(edited: alerts, values: values, latest: record.alerts, basis: basis) else {
            error = L10n.tr("请填写有效目标，参考金价应大于0。"); return
        }
        otherEnabledAlertCount = computeOtherEnabledAlertCount()
        let desiredEnabledCount = candidate.filter(\.enabled).count
        let gateDecision = MembershipGate.evaluateEnableAlert(
            otherEnabledAlertCount: otherEnabledAlertCount,
            desiredEnabledCountForRecord: desiredEnabledCount,
            previousEnabledCountForRecord: initialEnabledCountForRecord,
            isMemberActive: membership?.isActive ?? false,
            proFeaturesGateEnabled: shouldEnforceAlertGate
        )
        if case .openPaywall = gateDecision {
            showingAlertPaywall = true
            return
        }
        saving = true; defer { saving = false }
        if candidate.contains(where: \.enabled) {
            do {
                let granted = try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])
                guard granted else { error = L10n.tr("通知权限未开启。请在系统设置中允许通知后再保存。"); return }
            } catch { self.error = L10n.tr("暂时无法获得通知权限，请重试。"); return }
        }
        guard !Task.isCancelled, record.disposition == "holding" else { return }
        guard let updated = HoldingAlertForm.merge(edited: alerts, values: values, latest: record.alerts, basis: basis) else { return }
        do {
            try record.setAlerts(updated)
            try context.save()
            NotificationCenter.default.post(name: .holdingsLocalDataDidChange, object: nil)
            let enabledCount = updated.filter(\.enabled).count
            if enabledCount > 0 {
                ProductEventTracker.track(
                    .alertEnabled,
                    props: ["enabled_count": "\(enabledCount)"]
                )
            }
            dismiss()
        }
        catch { context.rollback(); self.error = L10n.tr("提醒保存失败，请重试。") }
    }
}

struct GoldAlertsList: View {
    let basis: GoldMarketBasis
    let membership: MembershipStore?
    let remoteConfig: RemoteAppConfigStore?
    @Environment(\.dismiss) private var dismiss
    @AppStorage("holdings.currentBook") private var book = "默认账本"
    @AppStorage("holdings.hideAmounts") private var hidden = false
    @Query(sort: \HoldingRecord.timestamp, order: .reverse) private var records: [HoldingRecord]
    @State private var selected: HoldingRecord?

    var body: some View {
        let active = records.filter { $0.bookName == book && $0.disposition == "holding" }
        NavigationStack {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    if active.isEmpty {
                        ContentUnavailableView(L10n.tr("还没有记金记录"), systemImage: "bell")
                    } else {
                        Text(L10n.tr("选择持仓设置提醒")).font(.subheadline).foregroundStyle(GoldTheme.textSecondary)
                        ForEach(active) { record in
                            Button { selected = record } label: {
                                HStack {
                                    VStack(alignment: .leading, spacing: 5) {
                                        Text(record.displayName).foregroundStyle(GoldTheme.text)
                                        Text(HoldingsSelection.dateText(record.timestamp) + (hidden ? "" : "  ·  " + record.grams.moneyText + " g"))
                                            .font(.footnote).foregroundStyle(GoldTheme.textSecondary)
                                    }
                                    Spacer()
                                    Image(systemName: record.alerts.contains(where: { $0.enabled }) ? "bell.fill" : "bell")
                                        .foregroundStyle(GoldTheme.gold)
                                }.padding(.vertical, 14).contentShape(Rectangle())
                            }.buttonStyle(.plain)
                            GoldTheme.cardStroke.frame(height: 0.5)
                        }
                    }
                }.padding(GoldTheme.gutter)
            }
            .background(GoldTheme.background)
            .navigationTitle(L10n.tr("价格提醒")).navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button(L10n.tr("完成")) { dismiss() } } }
        }
        .tint(GoldTheme.gold)
        .sheet(item: $selected) { record in
            HoldingAlertSheet(record: record, basis: basis, membership: membership, remoteConfig: remoteConfig)
        }
    }
}
