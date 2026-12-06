import Foundation

// MARK: - 1. 订阅方案定义（严格对齐 App Store Connect 商品 ID）

enum MembershipPlan: String, CaseIterable, Identifiable, Codable, Sendable {
    case yearly = "com.oryjk.sumly.membership.yearly"
    case monthly = "com.oryjk.sumly.membership.monthly"

    var id: String { rawValue }

    static let defaultSelection: MembershipPlan = .yearly

    static var productIDs: [String] {
        allCases.map(\.rawValue)
    }

    /// 方案优先级：同时存在有效年卡与月卡时优先展示更高级方案。
    var tierRank: Int {
        switch self {
        case .yearly: 2
        case .monthly: 1
        }
    }

    var title: String {
        switch self {
        case .yearly: L10n.tr("年度会员")
        case .monthly: L10n.tr("月度会员")
        }
    }

    var shortTitle: String {
        switch self {
        case .yearly: L10n.tr("年卡")
        case .monthly: L10n.tr("月卡")
        }
    }

    var periodLabel: String {
        switch self {
        case .yearly: L10n.tr("1 年")
        case .monthly: L10n.tr("1 个月")
        }
    }

    var billingUnit: String {
        switch self {
        case .yearly: L10n.tr("年")
        case .monthly: L10n.tr("月")
        }
    }

    var subtitle: String {
        switch self {
        case .yearly: L10n.tr("一次订阅全年畅享，性价比之选")
        case .monthly: L10n.tr("按月灵活订阅，随时可取消")
        }
    }

    /// App Store 价格尚未返回时的默认参考价（CNY）。
    var fallbackPrice: Decimal {
        switch self {
        case .yearly: Decimal(88)
        case .monthly: Decimal(18)
        }
    }

    var fallbackDisplayPrice: String {
        switch self {
        case .yearly: "¥88"
        case .monthly: "¥18"
        }
    }

    var fallbackMonthlyEquivalentText: String? {
        switch self {
        case .yearly: L10n.fmt("折合 %@/月", "¥7.33")
        case .monthly: nil
        }
    }

    /// 默认年卡相比 12 个月月卡的省钱百分比（(18 * 12 - 88) / (18 * 12) = 59.26% -> 59%）。
    static let defaultYearlySavingsPercent = 59
}

// MARK: - 2. 价格与省钱比例纯逻辑

enum MembershipPricing {
    /// 计算年卡相比 12 个月月卡节省的整数百分比（四舍五入，范围 0...99）。
    static func yearlySavingsPercent(yearlyPrice: Decimal, monthlyPrice: Decimal) -> Int {
        let yearlyDouble = NSDecimalNumber(decimal: yearlyPrice).doubleValue
        let monthlyDouble = NSDecimalNumber(decimal: monthlyPrice).doubleValue
        guard yearlyDouble.isFinite, monthlyDouble.isFinite, yearlyDouble > 0, monthlyDouble > 0 else {
            return MembershipPlan.defaultYearlySavingsPercent
        }
        let twelveMonths = monthlyDouble * 12.0
        guard twelveMonths > yearlyDouble else { return 0 }
        let ratio = (twelveMonths - yearlyDouble) / twelveMonths * 100.0
        return min(99, max(0, Int(ratio.rounded())))
    }

    /// 将年卡价格折算为月均展示文案（如 `"折合 ¥8.25/月"`）。
    static func monthlyEquivalentText(
        yearlyPrice: Decimal,
        currencyCode: String? = "CNY",
        locale: Locale = AppLanguage.currentLocale
    ) -> String {
        let yearlyDouble = NSDecimalNumber(decimal: yearlyPrice).doubleValue
        guard yearlyDouble.isFinite, yearlyDouble > 0 else {
            return MembershipPlan.yearly.fallbackMonthlyEquivalentText ?? L10n.fmt("折合 %@/月", "¥7.33")
        }
        let monthly = yearlyDouble / 12.0
        let formatter = NumberFormatter()
        formatter.numberStyle = .currency
        formatter.locale = locale
        formatter.currencyCode = currencyCode ?? "CNY"
        if (currencyCode ?? "CNY").uppercased() == "CNY" {
            formatter.currencySymbol = "¥"
        }
        formatter.minimumFractionDigits = 2
        formatter.maximumFractionDigits = 2
        let formatted = formatter.string(from: NSNumber(value: monthly))
            ?? String(format: "¥%.2f", monthly)
        return L10n.fmt("折合 %@/月", formatted)
    }

    /// 推荐徽章文案（如 `"推荐 · 省 79%"`）。
    static func yearlyBadgeText(savingsPercent: Int) -> String {
        if savingsPercent > 0 {
            return L10n.fmt("推荐 · 省 %d%%", savingsPercent)
        }
        return L10n.tr("推荐方案")
    }
}

// MARK: - 3. StoreKit 商品与交易快照模型（解耦 StoreKit 原生类型，便于离线单测）

struct MembershipProductInfo: Equatable, Sendable {
    let id: String
    let plan: MembershipPlan
    let displayName: String
    let description: String
    let price: Decimal
    let displayPrice: String
    let currencyCode: String?
    let subscriptionPeriodDescription: String

    init(
        plan: MembershipPlan,
        displayName: String? = nil,
        description: String? = nil,
        price: Decimal? = nil,
        displayPrice: String? = nil,
        currencyCode: String? = "CNY",
        subscriptionPeriodDescription: String? = nil
    ) {
        self.id = plan.rawValue
        self.plan = plan
        self.displayName = displayName ?? plan.title
        self.description = description ?? plan.subtitle
        self.price = price ?? plan.fallbackPrice
        self.displayPrice = displayPrice ?? plan.fallbackDisplayPrice
        self.currencyCode = currencyCode
        self.subscriptionPeriodDescription = subscriptionPeriodDescription ?? plan.periodLabel
    }
}

struct MembershipTransactionRecord: Equatable, Sendable {
    let transactionID: UInt64
    let originalTransactionID: UInt64
    let productID: String
    let purchaseDate: Date
    let expirationDate: Date?
    let revocationDate: Date?
    let isUpgraded: Bool
    let willAutoRenew: Bool
    let isSandbox: Bool

    init(
        transactionID: UInt64,
        originalTransactionID: UInt64? = nil,
        productID: String,
        purchaseDate: Date,
        expirationDate: Date?,
        revocationDate: Date? = nil,
        isUpgraded: Bool = false,
        willAutoRenew: Bool = true,
        isSandbox: Bool = false
    ) {
        self.transactionID = transactionID
        self.originalTransactionID = originalTransactionID ?? transactionID
        self.productID = productID
        self.purchaseDate = purchaseDate
        self.expirationDate = expirationDate
        self.revocationDate = revocationDate
        self.isUpgraded = isUpgraded
        self.willAutoRenew = willAutoRenew
        self.isSandbox = isSandbox
    }

    var plan: MembershipPlan? {
        MembershipPlan(rawValue: productID)
    }

    func isValid(at now: Date) -> Bool {
        guard plan != nil else { return false }
        guard revocationDate == nil, !isUpgraded else { return false }
        if let expirationDate, expirationDate <= now {
            return false
        }
        return true
    }
}

enum MembershipPurchaseOutcome: Equatable, Sendable {
    case purchased(MembershipTransactionRecord)
    case userCancelled
    case pending
    case unverified(String)
}

// MARK: - 4. 当前有效会员权益状态

struct MembershipEntitlement: Equatable, Sendable {
    let isActive: Bool
    let activeProductID: String?
    let planTitle: String?
    let expirationDate: Date?
    let willAutoRenew: Bool
    let isSandbox: Bool

    static let inactive = MembershipEntitlement(
        isActive: false,
        activeProductID: nil,
        planTitle: nil,
        expirationDate: nil,
        willAutoRenew: false,
        isSandbox: false
    )

    var activePlan: MembershipPlan? {
        activeProductID.flatMap(MembershipPlan.init(rawValue:))
    }

    /// 格式化到期日期（中文年月日，例如 `2027年11月22日`；其他语言遵循系统区域格式）。
    func formattedExpirationDate(
        locale: Locale = AppLanguage.currentLocale,
        timeZone: TimeZone = .current
    ) -> String? {
        guard let expirationDate else { return nil }
        let formatter = DateFormatter()
        formatter.locale = locale
        formatter.timeZone = timeZone
        if locale.identifier.lowercased().hasPrefix("zh") {
            formatter.dateFormat = "yyyy年M月d日"
        } else {
            formatter.dateStyle = .medium
            formatter.timeStyle = .none
        }
        return formatter.string(from: expirationDate)
    }

    /// 供「我的」行副标题与管理页展示的简洁状态摘要。
    func statusSummary(
        locale: Locale = AppLanguage.currentLocale,
        timeZone: TimeZone = .current
    ) -> String {
        guard isActive else {
            return MembershipCopy.accountInactiveSubtitle
        }
        let title = planTitle ?? MembershipCopy.title
        if let dateText = formattedExpirationDate(locale: locale, timeZone: timeZone) {
            return L10n.fmt("%@ · 有效期至 %@", title, dateText)
        }
        return L10n.fmt("%@ · 已生效", title)
    }

    var renewalStatusDescription: String {
        guard isActive else { return L10n.tr("尚未开通自动续期订阅") }
        return willAutoRenew ? L10n.tr("到期将自动续费，可在系统订阅设置中随时取消") : L10n.tr("已关闭自动续费，到期后自动失效")
    }

    /// 从一组 StoreKit 2 交易快照中实时计算当前有效会员权益：
    /// - 过滤未知商品、已撤销、已升级替代、已过期的交易；
    /// - 若同时存在有效年卡与月卡，优先取更高级方案（年卡 > 月卡），同级优先取较晚过期时间。
    static func resolve(
        from records: [MembershipTransactionRecord],
        now: Date = .now
    ) -> MembershipEntitlement {
        let validRecords = records.filter { $0.isValid(at: now) }
        guard let best = validRecords.max(by: { lhs, rhs in
            let lhsRank = lhs.plan?.tierRank ?? 0
            let rhsRank = rhs.plan?.tierRank ?? 0
            if lhsRank != rhsRank {
                return lhsRank < rhsRank
            }
            let lhsExp = lhs.expirationDate ?? .distantFuture
            let rhsExp = rhs.expirationDate ?? .distantFuture
            if lhsExp != rhsExp {
                return lhsExp < rhsExp
            }
            return lhs.purchaseDate < rhs.purchaseDate
        }), let plan = best.plan else {
            return .inactive
        }

        return MembershipEntitlement(
            isActive: true,
            activeProductID: best.productID,
            planTitle: plan.title,
            expirationDate: best.expirationDate,
            willAutoRenew: best.willAutoRenew,
            isSandbox: best.isSandbox
        )
    }
}

// MARK: - 5. 宏观深度看板与会员入口权限门禁纯逻辑（遵循 Guideline 5.1.1(v)）

enum MacroAccessDecision: Equatable, Sendable {
    case openPaywall
    case openDashboard
}

enum MembershipGateDecision: Equatable, Sendable {
    case unavailable
    case openPaywall
    case openLogin
    case openChanlun
}

enum MembershipGate {
    /// 评估点击「黄金温度与宏观深度看板」时的下一步跳转：
    /// 1. 远程开关要求会员订阅且未开通会员 -> 直接弹出 Paywall（允许游客无需注册先完成 StoreKit 2 订阅或恢复，符合 5.1.1(v)）；
    /// 2. 已开通会员或后台关闭付费门槛 -> 直接进入宏观深度看板。
    static func evaluateMacroAccess(
        isMemberActive: Bool,
        requiresMembership: Bool = true
    ) -> MacroAccessDecision {
        if requiresMembership && !isMemberActive {
            return .openPaywall
        }
        return .openDashboard
    }

    /// 首页温度胶囊与黄金温度计摘要卡上的会员皇冠标，仅在需要会员且当前未开通时显示。
    static func shouldShowMacroLockBadge(
        requiresMembership: Bool,
        isMemberActive: Bool
    ) -> Bool {
        requiresMembership && !isMemberActive
    }

    /// 评估点击「禅观」时的下一步跳转（当前版本禅观不设会员门禁，保留参数以兼容单测与历史逻辑）。
    static func evaluateChanlunAccess(
        hasChanlunConfig: Bool,
        isMemberActive: Bool,
        isSignedIn: Bool,
        requiresMembership: Bool = false
    ) -> MembershipGateDecision {
        guard hasChanlunConfig else { return .unavailable }
        if requiresMembership && !isMemberActive {
            return .openPaywall
        }
        return isSignedIn ? .openChanlun : .openLogin
    }

    /// 兼容保留的锁标判断。
    static func shouldShowChanlunLockBadge(
        requiresMembership: Bool,
        isMemberActive: Bool
    ) -> Bool {
        requiresMembership && !isMemberActive
    }

    /// 「我的」页「记金会员」入口：开启宏观会员门禁、后台开启入口或用户已是有效会员时显示（确保老会员始终可查看有效期与管理订阅）。
    static func shouldShowMembershipEntry(
        entryVisible: Bool,
        macroRequiresMembership: Bool = false,
        isMemberActive: Bool
    ) -> Bool {
        entryVisible || macroRequiresMembership || isMemberActive
    }
}

// MARK: - 6. 客观合规文案与审核必备链接（单一数据源，供视图与合规测试共用）

struct MembershipBenefit: Identifiable, Equatable, Sendable {
    let id: String
    let iconSystemName: String
    let title: String
    let detail: String
}

enum MembershipCopy {
    static var title: String { L10n.tr("记金会员") }
    static var subtitle: String { L10n.tr("解锁黄金温度历史、美债与 CFTC 宏观深度看板") }
    static var activeMemberSubtitle: String { L10n.tr("您的会员权益已生效，可随时查看完整宏观与黄金温度深度看板") }
    static var activeBadgeTitle: String { L10n.tr("已开通") }
    static var chanlunMemberBadge: String { L10n.tr("会员专属") }
    static var accountInactiveSubtitle: String { L10n.tr("解锁黄金温度历史、美债与 CFTC 宏观深度看板") }

    static var benefits: [MembershipBenefit] {
        [
            MembershipBenefit(
                id: "macro-temperature-history",
                iconSystemName: "thermometer.medium",
                title: L10n.tr("黄金温度历史与多因子拆解"),
                detail: L10n.tr("查看 0~100° 温度走势对照金价历史，以及短期热度与长期宏观因子的逐项权重拆解")
            ),
            MembershipBenefit(
                id: "macro-treasury-rates",
                iconSystemName: "building.columns",
                title: L10n.tr("美国国债与利率深度面板"),
                detail: L10n.tr("追踪美债总规模、10 年期实际利率与关键宏观指标的多年历史分位与明细走势")
            ),
            MembershipBenefit(
                id: "macro-cftc-panorama",
                iconSystemName: "chart.bar.doc.horizontal",
                title: L10n.tr("CFTC 黄金期货持仓与全景雷达"),
                detail: L10n.tr("每日同步宏观全景指标与 CFTC 黄金期货持仓结构变化，便于日常复盘与历史对照")
            )
        ]
    }

    static var autoRenewalDisclosure: String {
        L10n.tr("订阅将在当前周期结束前 24 小时自动续费，费用从您的 Apple ID 账户扣除；您可随时前往系统「设置 → Apple ID → 订阅」管理或取消订阅。")
    }

    static var complianceDisclaimer: String {
        L10n.tr("会员工具仅提供公开宏观与行情数据整理及个人复盘记录，不构成任何交易或投资建议。")
    }

    static var restoreButtonTitle: String { L10n.tr("恢复购买") }
    static var privacyPolicyTitle: String { L10n.tr("隐私政策") }
    static var termsOfUseTitle: String { L10n.tr("使用条款") }
    static var manageSubscriptionsTitle: String { L10n.tr("管理订阅") }
    static var openMacroDashboardTitle: String { L10n.tr("打开宏观深度看板") }
    static var openChanlunTitle: String { openMacroDashboardTitle }
    static var retryLoadProductsTitle: String { L10n.tr("当前显示参考价 · 点击重新拉取 App Store 价格") }
    static var purchasingStatusTitle: String { L10n.tr("正在连接 App Store…") }
    static var restoringStatusTitle: String { L10n.tr("正在恢复购买…") }
    static var pendingPurchaseNotice: String { L10n.tr("购买请求已提交，等待家长或家庭组织者批准后将自动生效。") }
    static var restoreSucceededNotice: String { L10n.tr("已恢复您的记金会员权益。") }
    static var restoreNotFoundNotice: String { L10n.tr("未找到可恢复的有效订阅，请确认当前设备已登录购买时使用的 Apple ID。") }
    static var purchaseSucceededNotice: String { L10n.tr("订阅已生效，欢迎成为记金会员。") }

    static let privacyPolicyURL = SumlyProductionEndpoints.privacyPolicyURL
    static let termsOfUseURL = URL(string: "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/")!
    static let manageSubscriptionsFallbackURL = URL(string: "https://apps.apple.com/account/subscriptions")!

    /// 面向用户的全部营销与界面文案（不含免责声明中的反向陈述），供零投资建议与中性化合规测试静态断言。
    static var allPromotionalAndUICopy: [String] {
        var items: [String] = [
            title,
            subtitle,
            activeMemberSubtitle,
            activeBadgeTitle,
            chanlunMemberBadge,
            accountInactiveSubtitle,
            autoRenewalDisclosure,
            restoreButtonTitle,
            privacyPolicyTitle,
            termsOfUseTitle,
            manageSubscriptionsTitle,
            openChanlunTitle,
            retryLoadProductsTitle,
            purchasingStatusTitle,
            restoringStatusTitle,
            pendingPurchaseNotice,
            restoreSucceededNotice,
            restoreNotFoundNotice,
            purchaseSucceededNotice
        ]
        for plan in MembershipPlan.allCases {
            items.append(plan.title)
            items.append(plan.shortTitle)
            items.append(plan.periodLabel)
            items.append(plan.subtitle)
            items.append(plan.fallbackDisplayPrice)
            if let monthly = plan.fallbackMonthlyEquivalentText {
                items.append(monthly)
            }
        }
        items.append(MembershipPricing.yearlyBadgeText(savingsPercent: MembershipPlan.defaultYearlySavingsPercent))
        for benefit in benefits {
            items.append(benefit.title)
            items.append(benefit.detail)
        }
        return items
    }
}
