import SwiftUI
import StoreKit
import UIKit

/// 高保真暗黑金「记金会员」订阅与买断弹窗（严格遵循 Apple App Store Review 3.1.1 / 3.1.2 / 5.1.1）。
struct MembershipPaywallSheet: View {
    @Bindable var membership: MembershipStore
    /// 触发本弹窗的功能来源（驱动差异化副标题、高亮权益与漏斗埋点）。
    var trigger: PaywallTrigger = .account
    /// 当由功能门禁拉起时设为 true：购买或恢复解锁后平滑关闭弹窗并衔接原操作。
    var autoDismissOnUnlock: Bool = false
    /// 购买或恢复解锁成功后的回调。
    var onUnlocked: (() -> Void)? = nil
    /// 已订阅态点击「打开宏观深度看板」或解锁后衔接回调。
    var onOpenMacroDashboard: (() -> Void)? = nil

    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @State private var selectedPlan: MembershipPlan = MembershipPlan.defaultSelection
    @State private var isOpeningManageSubscriptions = false
    @State private var didTrackImpression = false
    @State private var didTrackDismiss = false
    @State private var didUnlockInSession = false
    @State private var startedActive = false

    var body: some View {
        MembershipPaywallContent(
            membership: membership,
            trigger: trigger,
            selectedPlan: $selectedPlan,
            isOpeningManageSubscriptions: isOpeningManageSubscriptions,
            showsMacroAction: onOpenMacroDashboard != nil,
            onSelectPlan: { plan in
                guard plan != selectedPlan else { return }
                selectedPlan = plan
                ProductEventTracker.track(
                    .paywallPlanSelect,
                    props: [
                        "trigger": trigger.analyticsValue,
                        "plan": plan.rawValue
                    ]
                )
            },
            onClose: {
                trackDismissIfNeeded()
                dismiss()
            },
            onPurchase: { plan in
                Task {
                    ProductEventTracker.track(
                        .paywallPurchaseStart,
                        props: [
                            "trigger": trigger.analyticsValue,
                            "plan": plan.rawValue
                        ]
                    )
                    let unlocked = await membership.purchase(plan: plan)
                    if unlocked {
                        didUnlockInSession = true
                        ProductEventTracker.track(
                            .paywallPurchaseSuccess,
                            props: [
                                "trigger": trigger.analyticsValue,
                                "plan": plan.rawValue
                            ]
                        )
                        onUnlocked?()
                        if autoDismissOnUnlock {
                            dismiss()
                        }
                    }
                }
            },
            onRestore: {
                Task {
                    let unlocked = await membership.restorePurchases()
                    if unlocked {
                        didUnlockInSession = true
                        onUnlocked?()
                        if autoDismissOnUnlock {
                            dismiss()
                        }
                    }
                }
            },
            onRetryLoadProducts: {
                Task { await membership.loadProducts() }
            },
            onOpenMacroDashboard: {
                if let onOpenMacroDashboard {
                    onOpenMacroDashboard()
                } else {
                    dismiss()
                }
            },
            onManageSubscriptions: {
                Task { await openManageSubscriptions() }
            }
        )
        .presentationBackground(GoldTheme.background)
        .preferredColorScheme(.dark)
        .tint(GoldTheme.gold)
        .onAppear {
            if !didTrackImpression {
                didTrackImpression = true
                startedActive = membership.isActive
                if !membership.isActive {
                    ProductEventTracker.track(
                        .paywallImpression,
                        props: [
                            "trigger": trigger.analyticsValue,
                            "plan": selectedPlan.rawValue
                        ]
                    )
                }
            }
        }
        .onDisappear {
            trackDismissIfNeeded()
        }
        .task {
            membership.clearFeedback()
            if membership.products.isEmpty {
                await membership.loadProducts()
            }
            await membership.refreshEntitlements()
        }
    }

    private func trackDismissIfNeeded() {
        guard !didTrackDismiss, !startedActive, !didUnlockInSession, !membership.isActive else { return }
        didTrackDismiss = true
        ProductEventTracker.track(
            .paywallDismiss,
            props: [
                "trigger": trigger.analyticsValue,
                "plan": selectedPlan.rawValue
            ]
        )
    }

    private func openManageSubscriptions() async {
        guard !isOpeningManageSubscriptions else { return }
        isOpeningManageSubscriptions = true
        defer { isOpeningManageSubscriptions = false }

        if let scene = UIApplication.shared.connectedScenes
            .compactMap({ $0 as? UIWindowScene })
            .first(where: { $0.activationState == .foregroundActive })
            ?? UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first {
            do {
                try await AppStore.showManageSubscriptions(in: scene)
                await membership.refreshEntitlements()
                return
            } catch {
                // 在模拟器或无订阅管理上下文时平滑回退至系统订阅管理页面
            }
        }
        openURL(MembershipCopy.manageSubscriptionsFallbackURL)
    }
}

/// 可独立渲染的暗黑金会员弹窗内容视图（供正式弹窗与多态视觉核验共用）。
struct MembershipPaywallContent: View {
    @Bindable var membership: MembershipStore
    var trigger: PaywallTrigger = .account
    @Binding var selectedPlan: MembershipPlan
    var isOpeningManageSubscriptions: Bool = false
    var showsMacroAction: Bool = true
    var onSelectPlan: ((MembershipPlan) -> Void)? = nil
    var onClose: () -> Void = {}
    var onPurchase: (MembershipPlan) -> Void = { _ in }
    var onRestore: () -> Void = {}
    var onRetryLoadProducts: () -> Void = {}
    var onOpenMacroDashboard: () -> Void = {}
    var onManageSubscriptions: () -> Void = {}

    private var savingsPercent: Int {
        membership.yearlySavingsPercent()
    }

    private var selectedPlanTrial: MembershipFreeTrialInfo? {
        membership.freeTrial(for: selectedPlan)
    }

    private var showsLifetimeDisclosure: Bool {
        if membership.isActive {
            return membership.entitlement.isLifetime
        }
        return selectedPlan.isLifetime
    }

    var body: some View {
        ZStack(alignment: .top) {
            // 顶部暗金氛围微光
            LinearGradient(
                colors: [
                    GoldTheme.gold.opacity(0.14),
                    GoldTheme.background,
                    GoldTheme.background
                ],
                startPoint: .top,
                endPoint: UnitPoint(x: 0.5, y: 0.36)
            )
            .ignoresSafeArea()

            VStack(spacing: 0) {
                topBar

                ScrollView {
                    VStack(spacing: 10) {
                        if membership.isActive {
                            activeMemberHero
                            activeEntitlementCard
                            benefitsCard(isUnlocked: true)
                        } else {
                            paywallHero
                            benefitsCard(isUnlocked: false)
                            planSelectionSection
                            if let trial = selectedPlanTrial {
                                freeTrialTimelineCard(trial: trial, plan: selectedPlan)
                            }
                        }

                        Text(MembershipCopy.complianceDisclaimer)
                            .font(.caption2)
                            .foregroundStyle(GoldTheme.textFaint.opacity(0.9))
                            .multilineTextAlignment(.center)
                            .fixedSize(horizontal: false, vertical: true)
                            .padding(.horizontal, 6)
                            .padding(.top, 2)
                    }
                    .padding(.horizontal, 16)
                    .padding(.top, 2)
                    .padding(.bottom, 12)
                }
                .scrollIndicators(.hidden)

                stickyBottomDock
            }
        }
        .background(GoldTheme.background)
        .foregroundStyle(GoldTheme.text)
        .sensoryFeedback(.selection, trigger: selectedPlan)
    }

    // MARK: - 顶部栏

    private var topBar: some View {
        HStack {
            HStack(spacing: 6) {
                Image(systemName: "crown.fill")
                    .font(.caption.weight(.bold))
                    .foregroundStyle(GoldTheme.gold)
                Text(MembershipCopy.title)
                    .font(.subheadline.bold())
                    .foregroundStyle(GoldTheme.goldSoft)
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 5)
            .background(GoldTheme.gold.opacity(0.12), in: GoldTheme.capsuleShape)
            .overlay(
                GoldTheme.capsuleShape.strokeBorder(GoldTheme.gold.opacity(0.28), lineWidth: 0.8)
            )

            Spacer()

            Button(action: onClose) {
                Image(systemName: "xmark")
                    .font(.system(size: 13, weight: .bold))
                    .foregroundStyle(GoldTheme.textSecondary)
                    .frame(width: 32, height: 32)
                    .background(GoldTheme.card, in: GoldTheme.circleShape)
                    .overlay(
                        GoldTheme.circleShape.strokeBorder(GoldTheme.cardStroke, lineWidth: 1)
                    )
                    .contentShape(GoldTheme.circleShape)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(L10n.tr("关闭"))
            .accessibilityIdentifier("membership.close")
        }
        .padding(.horizontal, 18)
        .padding(.top, 12)
        .padding(.bottom, 4)
    }

    // MARK: - 未订阅顶部 Hero

    private var paywallHero: some View {
        VStack(spacing: 6) {
            crownEmblem(isActive: false)

            VStack(spacing: 3.5) {
                if let badge = trigger.badgeTitle {
                    Text(badge)
                        .font(.system(size: 10.5, weight: .semibold, design: .rounded))
                        .foregroundStyle(GoldTheme.goldSoft)
                        .padding(.horizontal, 9)
                        .padding(.vertical, 2.5)
                        .background(GoldTheme.gold.opacity(0.14), in: GoldTheme.capsuleShape)
                        .overlay(
                            GoldTheme.capsuleShape.strokeBorder(GoldTheme.gold.opacity(0.32), lineWidth: 0.8)
                        )
                }

                Text(MembershipCopy.title)
                    .font(.headline.bold())
                    .foregroundStyle(GoldTheme.text)

                Text(trigger.subtitle)
                    .font(.caption)
                    .foregroundStyle(GoldTheme.textSecondary)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity)
    }

    // MARK: - 已订阅顶部 Hero

    private var activeMemberHero: some View {
        VStack(spacing: 6) {
            crownEmblem(isActive: true)

            VStack(spacing: 4) {
                HStack(spacing: 8) {
                    Text(MembershipCopy.title)
                        .font(.headline.bold())
                        .foregroundStyle(GoldTheme.text)

                    HStack(spacing: 4) {
                        Image(systemName: "checkmark.circle.fill")
                            .font(.system(size: 10, weight: .bold))
                        Text(MembershipCopy.activeBadgeTitle)
                            .font(.system(size: 10.5, weight: .bold, design: .rounded))
                    }
                    .foregroundStyle(GoldTheme.down)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 3)
                    .background(GoldTheme.down.opacity(0.14), in: GoldTheme.capsuleShape)
                    .overlay(
                        GoldTheme.capsuleShape.strokeBorder(GoldTheme.down.opacity(0.38), lineWidth: 0.9)
                    )
                }

                Text(MembershipCopy.activeMemberSubtitle)
                    .font(.caption)
                    .foregroundStyle(GoldTheme.textSecondary)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity)
    }

    private func crownEmblem(isActive: Bool) -> some View {
        ZStack {
            GoldTheme.circleShape
                .fill(
                    RadialGradient(
                        colors: [
                            GoldTheme.gold.opacity(isActive ? 0.30 : 0.24),
                            GoldTheme.gold.opacity(0.05),
                            .clear
                        ],
                        center: .center,
                        startRadius: 6,
                        endRadius: 28
                    )
                )
                .frame(width: 56, height: 56)

            GoldTheme.circleShape
                .fill(
                    LinearGradient(
                        colors: [GoldTheme.card, GoldTheme.background],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing
                    )
                )
                .frame(width: 42, height: 42)
                .overlay(
                    GoldTheme.circleShape.strokeBorder(
                        LinearGradient(
                            colors: [GoldTheme.goldSoft.opacity(0.85), GoldTheme.gold.opacity(0.38)],
                            startPoint: .topLeading,
                            endPoint: .bottomTrailing
                        ),
                        lineWidth: 1.3
                    )
                )

            Image(systemName: "crown.fill")
                .font(.system(size: 18, weight: .bold))
                .foregroundStyle(
                    LinearGradient(
                        colors: [GoldTheme.goldSoft, GoldTheme.gold, GoldTheme.tempWarm],
                        startPoint: .top,
                        endPoint: .bottom
                    )
                )
        }
        .accessibilityHidden(true)
    }

    // MARK: - 已开通状态卡

    private var activeEntitlementCard: some View {
        let isLifetime = membership.entitlement.isLifetime
        return VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .center, spacing: 8) {
                Text(L10n.tr("当前生效方案"))
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(GoldTheme.textSecondary)

                Spacer()

                if membership.entitlement.isSandbox {
                    Text(L10n.tr("沙盒环境"))
                        .font(.system(size: 10, weight: .semibold, design: .rounded))
                        .foregroundStyle(GoldTheme.goldSoft)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 3)
                        .background(GoldTheme.gold.opacity(0.14), in: GoldTheme.capsuleShape)
                        .overlay(
                            GoldTheme.capsuleShape.strokeBorder(GoldTheme.gold.opacity(0.32), lineWidth: 0.8)
                        )
                }
            }

            HStack(alignment: .firstTextBaseline) {
                Text(membership.entitlement.planTitle ?? MembershipCopy.title)
                    .font(.title3.bold())
                    .foregroundStyle(GoldTheme.goldSoft)

                Spacer()

                if let plan = membership.entitlement.activePlan {
                    if plan.isLifetime {
                        Text(MembershipCopy.lifetimePriceCaption)
                            .font(.system(.subheadline, design: .rounded).bold())
                            .foregroundStyle(GoldTheme.gold)
                    } else {
                        Text("\(membership.displayPrice(for: plan))/\(plan.billingUnit)")
                            .font(.system(.subheadline, design: .rounded).bold())
                            .monospacedDigit()
                            .foregroundStyle(GoldTheme.text)
                    }
                }
            }

            GoldTheme.cardStroke.frame(height: 1)

            VStack(spacing: 8) {
                if isLifetime {
                    infoRow(
                        label: L10n.tr("权益状态"),
                        value: MembershipCopy.lifetimeStatusSummary,
                        valueColor: GoldTheme.down
                    )
                } else {
                    infoRow(
                        label: L10n.tr("有效期至"),
                        value: membership.entitlement.formattedExpirationDate() ?? L10n.tr("持续有效"),
                        valueColor: GoldTheme.text
                    )
                    infoRow(
                        label: L10n.tr("续费方式"),
                        value: membership.entitlement.willAutoRenew ? L10n.tr("到期自动续费") : L10n.tr("已关闭自动续费"),
                        valueColor: membership.entitlement.willAutoRenew ? GoldTheme.down : GoldTheme.goldSoft
                    )
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            ZStack {
                LinearGradient(
                    colors: [GoldTheme.card, GoldTheme.background.opacity(0.95)],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                )
                RadialGradient(
                    colors: [GoldTheme.gold.opacity(0.13), .clear],
                    center: .topTrailing,
                    startRadius: 6,
                    endRadius: 180
                )
            }
            .clipShape(GoldTheme.cardShape)
        )
        .overlay(
            GoldTheme.cardShape.strokeBorder(
                LinearGradient(
                    colors: [GoldTheme.gold.opacity(0.45), GoldTheme.cardStroke],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                ),
                lineWidth: 1.1
            )
        )
    }

    private func infoRow(label: String, value: String, valueColor: Color) -> some View {
        HStack {
            Text(label)
                .font(.caption)
                .foregroundStyle(GoldTheme.textSecondary)
            Spacer()
            Text(value)
                .font(.caption.weight(.semibold))
                .monospacedDigit()
                .foregroundStyle(valueColor)
        }
    }

    // MARK: - 客观权益清单（按 trigger 高亮匹配项）

    private func benefitsCard(isUnlocked: Bool) -> some View {
        VStack(alignment: .leading, spacing: 7) {
            HStack(spacing: 6) {
                Image(systemName: "sparkles")
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(GoldTheme.gold)
                Text(isUnlocked ? L10n.tr("已解锁会员权益") : L10n.tr("会员核心权益"))
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(GoldTheme.goldSoft)
                Spacer()
            }

            VStack(spacing: 6) {
                ForEach(MembershipCopy.benefits) { benefit in
                    let isHighlighted = !isUnlocked && trigger.highlightedBenefitID == benefit.id
                    HStack(alignment: .top, spacing: 9) {
                        Image(systemName: benefit.iconSystemName)
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundStyle(isHighlighted ? GoldTheme.onGold : GoldTheme.gold)
                            .frame(width: 26, height: 26)
                            .background(
                                isHighlighted ? GoldTheme.gold : GoldTheme.gold.opacity(0.12),
                                in: GoldTheme.badgeShape
                            )
                            .overlay(
                                GoldTheme.badgeShape.strokeBorder(
                                    GoldTheme.gold.opacity(isHighlighted ? 0.75 : 0.26),
                                    lineWidth: 0.8
                                )
                            )

                        VStack(alignment: .leading, spacing: 1.5) {
                            Text(benefit.title)
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(isHighlighted ? GoldTheme.goldSoft : GoldTheme.text)
                                .fixedSize(horizontal: false, vertical: true)
                            Text(benefit.detail)
                                .font(.system(size: 10.5))
                                .foregroundStyle(GoldTheme.textSecondary)
                                .fixedSize(horizontal: false, vertical: true)
                        }

                        Spacer(minLength: 4)

                        if isUnlocked {
                            Image(systemName: "checkmark.circle.fill")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(GoldTheme.down)
                                .padding(.top, 2)
                        } else if isHighlighted {
                            Image(systemName: "sparkle")
                                .font(.caption2.weight(.bold))
                                .foregroundStyle(GoldTheme.gold)
                                .padding(.top, 3)
                        }
                    }
                    .padding(.horizontal, isHighlighted ? 8 : 2)
                    .padding(.vertical, isHighlighted ? 6 : 1.5)
                    .background(
                        isHighlighted ? GoldTheme.gold.opacity(0.10) : Color.clear,
                        in: GoldTheme.subCardShape
                    )
                    .overlay(
                        GoldTheme.subCardShape.strokeBorder(
                            isHighlighted ? GoldTheme.gold.opacity(0.40) : Color.clear,
                            lineWidth: 1
                        )
                    )
                }
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(GoldTheme.card, in: GoldTheme.holdingsCardShape)
        .overlay(
            GoldTheme.holdingsCardShape.strokeBorder(GoldTheme.cardStroke, lineWidth: 1)
        )
    }

    // MARK: - 三方案可选卡片（年度默认选中 + 早鸟终身 + 月度）

    private var planSelectionSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text(L10n.tr("选择会员方案"))
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(GoldTheme.textSecondary)
                    .padding(.leading, 2)
                Spacer()
                if membership.isLoadingProducts {
                    HStack(spacing: 6) {
                        ProgressView()
                            .controlSize(.mini)
                            .tint(GoldTheme.gold)
                        Text(L10n.tr("正在获取价格…"))
                            .font(.caption2)
                            .foregroundStyle(GoldTheme.textSecondary)
                    }
                }
            }

            VStack(spacing: 9) {
                ForEach(MembershipPlan.allCases) { plan in
                    planCard(for: plan)
                }
            }

            if membership.productsLoadFailed && membership.products.isEmpty && !membership.isLoadingProducts {
                VStack(spacing: 6) {
                    if let notice = membership.productsLoadNotice {
                        Text(notice)
                            .font(.caption2)
                            .foregroundStyle(GoldTheme.textSecondary)
                            .multilineTextAlignment(.center)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    Button(action: onRetryLoadProducts) {
                        HStack(spacing: 6) {
                            Image(systemName: "arrow.clockwise")
                                .font(.caption2.weight(.bold))
                            Text(MembershipCopy.retryLoadProductsTitle)
                                .font(.caption2.weight(.medium))
                        }
                        .foregroundStyle(GoldTheme.goldSoft)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 8)
                        .background(GoldTheme.gold.opacity(0.08), in: GoldTheme.subCardShape)
                        .overlay(
                            GoldTheme.subCardShape.strokeBorder(GoldTheme.gold.opacity(0.24), lineWidth: 0.8)
                        )
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("membership.retryProducts")
                }
            }
        }
    }

    private func planCard(for plan: MembershipPlan) -> some View {
        let isSelected = selectedPlan == plan
        let isYearly = plan == .yearly
        let isLifetime = plan.isLifetime
        let priceText = membership.displayPrice(for: plan)
        let periodText = membership.periodLabel(for: plan)
        let monthlyEquivalent = membership.monthlyEquivalentText(for: plan)
        let freeTrial = membership.freeTrial(for: plan)

        return Button {
            if let onSelectPlan {
                onSelectPlan(plan)
            } else {
                selectedPlan = plan
            }
        } label: {
            HStack(alignment: .center, spacing: 12) {
                // 单选圆形指示器
                ZStack {
                    GoldTheme.circleShape
                        .fill(isSelected ? GoldTheme.gold : .clear)
                        .frame(width: 22, height: 22)
                    GoldTheme.circleShape
                        .strokeBorder(
                            isSelected ? GoldTheme.gold : GoldTheme.textFaint,
                            lineWidth: 1.5
                        )
                        .frame(width: 22, height: 22)
                    if isSelected {
                        Image(systemName: "checkmark")
                            .font(.system(size: 11, weight: .bold))
                            .foregroundStyle(GoldTheme.onGold)
                    }
                }

                VStack(alignment: .leading, spacing: 4) {
                    Text(plan.title)
                        .font(.subheadline.bold())
                        .foregroundStyle(isSelected ? GoldTheme.text : GoldTheme.text.opacity(0.92))
                        .lineLimit(1)
                        .minimumScaleFactor(0.85)
                        .layoutPriority(2)

                    if isYearly || isLifetime || freeTrial != nil {
                        HStack(spacing: 5) {
                            if isYearly {
                                Text(MembershipPricing.yearlyBadgeText(savingsPercent: savingsPercent))
                                    .font(.system(size: 9.5, weight: .bold, design: .rounded))
                                    .foregroundStyle(GoldTheme.onGold)
                                    .padding(.horizontal, 6.5)
                                    .padding(.vertical, 2)
                                    .background(
                                        LinearGradient(
                                            colors: [GoldTheme.goldSoft, GoldTheme.gold],
                                            startPoint: .leading,
                                            endPoint: .trailing
                                        ),
                                        in: GoldTheme.capsuleShape
                                    )
                                    .fixedSize(horizontal: true, vertical: false)
                            } else if isLifetime {
                                Text(MembershipCopy.lifetimeBadgeTitle)
                                    .font(.system(size: 9.5, weight: .semibold, design: .rounded))
                                    .foregroundStyle(GoldTheme.goldSoft)
                                    .padding(.horizontal, 6.5)
                                    .padding(.vertical, 2)
                                    .background(GoldTheme.gold.opacity(0.16), in: GoldTheme.capsuleShape)
                                    .overlay(
                                        GoldTheme.capsuleShape.strokeBorder(GoldTheme.gold.opacity(0.42), lineWidth: 0.8)
                                    )
                                    .fixedSize(horizontal: true, vertical: false)
                            }

                            if let freeTrial {
                                Text(freeTrial.badgeText)
                                    .font(.system(size: 9.5, weight: .semibold, design: .rounded))
                                    .foregroundStyle(GoldTheme.down)
                                    .padding(.horizontal, 6.5)
                                    .padding(.vertical, 2)
                                    .background(GoldTheme.down.opacity(0.14), in: GoldTheme.capsuleShape)
                                    .overlay(
                                        GoldTheme.capsuleShape.strokeBorder(GoldTheme.down.opacity(0.36), lineWidth: 0.8)
                                    )
                                    .fixedSize(horizontal: true, vertical: false)
                            }
                        }
                    }

                    if isLifetime {
                        Text(plan.subtitle)
                            .font(.caption2)
                            .foregroundStyle(GoldTheme.textSecondary)
                            .lineLimit(1)
                            .minimumScaleFactor(0.82)
                    } else {
                        HStack(spacing: 5) {
                            Text(L10n.fmt("订阅周期：%@", periodText))
                                .font(.caption2)
                                .foregroundStyle(GoldTheme.textSecondary)

                            if let monthlyEquivalent {
                                Text("·")
                                    .font(.caption2)
                                    .foregroundStyle(GoldTheme.textFaint)
                                Text(monthlyEquivalent)
                                    .font(.caption2.weight(.semibold))
                                    .monospacedDigit()
                                    .foregroundStyle(GoldTheme.goldSoft)
                            }
                        }
                        .lineLimit(1)
                        .minimumScaleFactor(0.82)
                    }
                }

                Spacer(minLength: 6)

                VStack(alignment: .trailing, spacing: 1) {
                    Text(priceText)
                        .font(.system(size: 20, weight: .bold, design: .rounded))
                        .monospacedDigit()
                        .foregroundStyle(isSelected ? GoldTheme.gold : GoldTheme.text)
                    Text(isLifetime ? MembershipCopy.lifetimePriceCaption : "/ \(plan.billingUnit)")
                        .font(.caption2.weight(.medium))
                        .foregroundStyle(GoldTheme.textSecondary)
                }
                .fixedSize(horizontal: true, vertical: false)
            }
            .padding(.horizontal, 13)
            .padding(.vertical, 9)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(
                ZStack {
                    GoldTheme.card
                    if isSelected {
                        LinearGradient(
                            colors: [GoldTheme.gold.opacity(0.14), GoldTheme.gold.opacity(0.03)],
                            startPoint: .topLeading,
                            endPoint: .bottomTrailing
                        )
                    }
                }
                .clipShape(GoldTheme.holdingsCardShape)
            )
            .overlay(
                GoldTheme.holdingsCardShape.strokeBorder(
                    isSelected
                        ? AnyShapeStyle(
                            LinearGradient(
                                colors: [GoldTheme.goldSoft.opacity(0.9), GoldTheme.gold.opacity(0.65)],
                                startPoint: .topLeading,
                                endPoint: .bottomTrailing
                            )
                        )
                        : AnyShapeStyle(GoldTheme.cardStroke),
                    lineWidth: isSelected ? 1.5 : 1
                )
            )
            .contentShape(GoldTheme.holdingsCardShape)
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("membership.plan.\(plan.shortTitle)")
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }

    // MARK: - 3 步紧凑免费试用时间轴

    private func freeTrialTimelineCard(trial: MembershipFreeTrialInfo, plan: MembershipPlan) -> some View {
        let steps = MembershipCopy.trialTimelineSteps(
            trial: trial,
            priceText: membership.displayPrice(for: plan),
            billingUnit: plan.billingUnit
        )
        return VStack(alignment: .leading, spacing: 7) {
            HStack(spacing: 6) {
                Image(systemName: "clock.badge.checkmark")
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(GoldTheme.down)
                Text(L10n.tr("免费试用流程 · 随时可取消"))
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(GoldTheme.goldSoft)
                Spacer()
            }

            VStack(alignment: .leading, spacing: 0) {
                ForEach(Array(steps.enumerated()), id: \.element.id) { index, step in
                    HStack(alignment: .top, spacing: 9) {
                        VStack(spacing: 0) {
                            ZStack {
                                GoldTheme.circleShape
                                    .fill(index == 0 ? GoldTheme.gold : GoldTheme.gold.opacity(0.18))
                                    .frame(width: 19, height: 19)
                                Image(systemName: step.iconSystemName)
                                    .font(.system(size: 9, weight: .bold))
                                    .foregroundStyle(index == 0 ? GoldTheme.onGold : GoldTheme.goldSoft)
                            }
                            if index < steps.count - 1 {
                                Rectangle()
                                    .fill(GoldTheme.gold.opacity(0.32))
                                    .frame(width: 1.5, height: 12)
                            }
                        }

                        HStack(alignment: .firstTextBaseline, spacing: 6) {
                            Text(step.dayLabel)
                                .font(.caption2.weight(.bold))
                                .foregroundStyle(index == 0 ? GoldTheme.goldSoft : GoldTheme.text)
                                .fixedSize(horizontal: true, vertical: false)
                            Text(step.detail)
                                .font(.system(size: 10.5))
                                .foregroundStyle(GoldTheme.textSecondary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        .padding(.bottom, index < steps.count - 1 ? 5 : 0)

                        Spacer(minLength: 0)
                    }
                }
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(GoldTheme.card, in: GoldTheme.subCardShape)
        .overlay(
            GoldTheme.subCardShape.strokeBorder(GoldTheme.gold.opacity(0.28), lineWidth: 1)
        )
        .accessibilityIdentifier("membership.freeTrialTimeline")
    }

    // MARK: - 反馈提示条

    @ViewBuilder
    private var feedbackBanner: some View {
        if let status = membership.statusMessage {
            HStack(alignment: .top, spacing: 8) {
                Image(systemName: "info.circle.fill")
                    .font(.footnote)
                    .foregroundStyle(GoldTheme.gold)
                    .padding(.top, 1)
                Text(status)
                    .font(.footnote)
                    .foregroundStyle(GoldTheme.goldSoft)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(GoldTheme.gold.opacity(0.1), in: GoldTheme.subCardShape)
            .overlay(
                GoldTheme.subCardShape.strokeBorder(GoldTheme.gold.opacity(0.32), lineWidth: 1)
            )
        }

        if let error = membership.errorMessage {
            HStack(alignment: .top, spacing: 8) {
                Image(systemName: "exclamationmark.triangle.fill")
                    .font(.footnote)
                    .foregroundStyle(GoldTheme.up)
                    .padding(.top, 1)
                Text(error)
                    .font(.footnote)
                    .foregroundStyle(GoldTheme.up)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(GoldTheme.up.opacity(0.1), in: GoldTheme.subCardShape)
            .overlay(
                GoldTheme.subCardShape.strokeBorder(GoldTheme.up.opacity(0.32), lineWidth: 1)
            )
        }
    }

    // MARK: - 主操作按钮

    private var purchaseButtonSection: some View {
        VStack(spacing: 8) {
            Button {
                onPurchase(selectedPlan)
            } label: {
                HStack(spacing: 8) {
                    if membership.isPurchasing {
                        ProgressView()
                            .controlSize(.small)
                            .tint(GoldTheme.onGold)
                        Text(MembershipCopy.purchasingStatusTitle)
                    } else {
                        Text(membership.ctaTitle(for: selectedPlan))
                    }
                }
            }
            .buttonStyle(GoldPrimaryButtonStyle())
            .disabled(membership.isPurchasing || membership.isRestoring)
            .opacity(membership.isRestoring ? 0.65 : 1)
            .accessibilityIdentifier("membership.subscribe")
        }
    }

    private var activeActionsSection: some View {
        VStack(spacing: 10) {
            if showsMacroAction {
                Button(action: onOpenMacroDashboard) {
                    HStack(spacing: 6) {
                        Image(systemName: "thermometer.medium")
                            .font(.subheadline.weight(.bold))
                        Text(MembershipCopy.openMacroDashboardTitle)
                    }
                }
                .buttonStyle(GoldPrimaryButtonStyle())
                .accessibilityIdentifier("membership.openMacroDashboard")
            }

            if !membership.entitlement.isLifetime {
                Button(action: onManageSubscriptions) {
                    HStack(spacing: 6) {
                        if isOpeningManageSubscriptions {
                            ProgressView()
                                .controlSize(.small)
                                .tint(GoldTheme.goldSoft)
                        } else {
                            Image(systemName: "gearshape")
                                .font(.subheadline.weight(.semibold))
                        }
                        Text(MembershipCopy.manageSubscriptionsTitle)
                            .font(.system(.subheadline, design: .rounded).weight(.semibold))
                    }
                    .foregroundStyle(GoldTheme.goldSoft)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 12)
                    .background(GoldTheme.card, in: GoldTheme.capsuleShape)
                    .overlay(
                        GoldTheme.capsuleShape.strokeBorder(GoldTheme.gold.opacity(0.38), lineWidth: 1)
                    )
                }
                .buttonStyle(.plain)
                .disabled(isOpeningManageSubscriptions)
                .accessibilityIdentifier("membership.manageSubscriptions")
            }
        }
    }

    // MARK: - 底部吸底操作与 Apple 3.1.2 必填合规区（任何屏高首屏均可见 CTA 与条款）

    private var stickyBottomDock: some View {
        VStack(spacing: 8) {
            feedbackBanner

            if membership.isActive {
                activeActionsSection
            } else {
                purchaseButtonSection
            }

            complianceFooter
        }
        .padding(.horizontal, 16)
        .padding(.top, 10)
        .padding(.bottom, 12)
        .background(
            GoldTheme.background
                .overlay(alignment: .top) {
                    GoldTheme.cardStroke.frame(height: 1)
                }
        )
    }

    // MARK: - Apple 3.1.2 必填合规页脚

    private var complianceFooter: some View {
        VStack(spacing: 6) {
            HStack(spacing: 12) {
                Button(action: onRestore) {
                    HStack(spacing: 4) {
                        if membership.isRestoring {
                            ProgressView()
                                .controlSize(.mini)
                                .tint(GoldTheme.goldSoft)
                            Text(MembershipCopy.restoringStatusTitle)
                        } else {
                            Text(MembershipCopy.restoreButtonTitle)
                        }
                    }
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(GoldTheme.goldSoft)
                }
                .buttonStyle(.plain)
                .disabled(membership.isPurchasing || membership.isRestoring)
                .accessibilityIdentifier("membership.restore")

                Text("·")
                    .font(.caption)
                    .foregroundStyle(GoldTheme.textFaint)

                Link(MembershipCopy.privacyPolicyTitle, destination: MembershipCopy.privacyPolicyURL)
                    .font(.caption.weight(.medium))
                    .foregroundStyle(GoldTheme.textSecondary)
                    .accessibilityIdentifier("membership.privacyPolicy")

                Text("·")
                    .font(.caption)
                    .foregroundStyle(GoldTheme.textFaint)

                Link(MembershipCopy.termsOfUseTitle, destination: MembershipCopy.termsOfUseURL)
                    .font(.caption.weight(.medium))
                    .foregroundStyle(GoldTheme.textSecondary)
                    .accessibilityIdentifier("membership.termsOfUse")
            }
            .frame(maxWidth: .infinity)

            Text(showsLifetimeDisclosure ? MembershipCopy.lifetimePurchaseDisclosure : MembershipCopy.autoRenewalDisclosure)
                .font(.system(size: 10))
                .foregroundStyle(GoldTheme.textFaint)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 4)
        }
    }
}
