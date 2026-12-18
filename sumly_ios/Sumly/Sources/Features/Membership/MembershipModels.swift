import Foundation

// MARK: - 1. 订阅与买断方案定义（严格对齐 App Store Connect 商品 ID）

enum MembershipPlan: String, CaseIterable, Identifiable, Codable, Sendable {
    case yearly = "com.oryjk.sumly.membership.yearly"
    case lifetime = "com.oryjk.sumly.membership.lifetime"
    case monthly = "com.oryjk.sumly.membership.monthly"

    var id: String { rawValue }

    static let defaultSelection: MembershipPlan = .yearly

    static var productIDs: [String] {
        allCases.map(\.rawValue)
    }

    /// 是否为一次性买断（非消耗型）终身方案。
    var isLifetime: Bool {
        self == .lifetime
    }

    /// 是否为自动续期订阅方案。
    var isAutoRenewable: Bool {
        !isLifetime
    }

    /// 方案优先级：同时存在有效终身、年卡与月卡时优先展示更高级方案（终身 > 年卡 > 月卡）。
    var tierRank: Int {
        switch self {
        case .lifetime: 3
        case .yearly: 2
        case .monthly: 1
        }
    }

    var title: String {
        switch self {
        case .yearly: L10n.tr("年度会员")
        case .lifetime: L10n.tr("终身会员")
        case .monthly: L10n.tr("月度会员")
        }
    }

    var shortTitle: String {
        switch self {
        case .yearly: L10n.tr("年卡")
        case .lifetime: L10n.tr("终身")
        case .monthly: L10n.tr("月卡")
        }
    }

    var periodLabel: String {
        switch self {
        case .yearly: L10n.tr("1 年")
        case .lifetime: L10n.tr("终身有效")
        case .monthly: L10n.tr("1 个月")
        }
    }

    var billingUnit: String {
        switch self {
        case .yearly: L10n.tr("年")
        case .lifetime: L10n.tr("终身")
        case .monthly: L10n.tr("月")
        }
    }

    var subtitle: String {
        switch self {
        case .yearly: L10n.tr("一次订阅全年畅享，性价比之选")
        case .lifetime: L10n.tr("一次买断永久有效，无需续费")
        case .monthly: L10n.tr("按月灵活订阅，随时可取消")
        }
    }

    /// App Store 价格尚未返回时的默认参考价（CNY）。
    var fallbackPrice: Decimal {
        switch self {
        case .yearly: Decimal(88)
        case .lifetime: Decimal(128)
        case .monthly: Decimal(18)
        }
    }

    var fallbackDisplayPrice: String {
        switch self {
        case .yearly: "¥88"
        case .lifetime: "¥128"
        case .monthly: "¥18"
        }
    }

    var fallbackMonthlyEquivalentText: String? {
        switch self {
        case .yearly: L10n.fmt("折合 %@/月", "¥7.33")
        case .lifetime, .monthly: nil
        }
    }

    /// 默认年卡相比 12 个月月卡的省钱百分比（(18 * 12 - 88) / (18 * 12) = 59.26% -> 59%）。
    static let defaultYearlySavingsPercent = 59
}

// MARK: - 1.5 免费试用期信息（对应 StoreKit 2 IntroductoryOffer .freeTrial）

struct MembershipFreeTrialInfo: Equatable, Sendable {
    enum PeriodUnit: String, Equatable, Sendable {
        case day
        case week
        case month
        case year
    }

    let unitCount: Int
    let unit: PeriodUnit

    init(unitCount: Int, unit: PeriodUnit) {
        self.unitCount = max(1, unitCount)
        self.unit = unit
    }

    var localizedDurationText: String {
        switch unit {
        case .day:
            return unitCount == 1 ? L10n.tr("1 天") : L10n.fmt("%d 天", unitCount)
        case .week:
            return unitCount == 1 ? L10n.tr("1 周") : L10n.fmt("%d 周", unitCount)
        case .month:
            return unitCount == 1 ? L10n.tr("1 个月") : L10n.fmt("%d 个月", unitCount)
        case .year:
            return unitCount == 1 ? L10n.tr("1 年") : L10n.fmt("%d 年", unitCount)
        }
    }

    var badgeText: String {
        L10n.fmt("%@免费试用", localizedDurationText)
    }

    var ctaTitle: String {
        L10n.fmt("0 元开启 %@免费试用", localizedDurationText)
    }
}

// MARK: - 1.6 Paywall 触发来源（驱动差异化副标题、高亮权益与漏斗埋点）

enum PaywallTrigger: String, CaseIterable, Identifiable, Codable, Sendable {
    case macro = "macro"
    case multiLedger = "multi_ledger"
    case holdingLimit = "holding_limit"
    case csvExport = "csv_export"
    case posterWatermark = "poster_watermark"
    case alertLimit = "alert_limit"
    case onboarding = "onboarding"
    case account = "account"

    var id: String { rawValue }

    var analyticsValue: String { rawValue }

    /// 触发场景对应的顶部针对性副标题。
    var subtitle: String {
        switch self {
        case .macro:
            return L10n.tr("解锁黄金温度历史、美债与 CFTC 宏观深度看板及全部会员工具")
        case .multiLedger:
            return L10n.tr("免费版支持 1 个账本，升级会员即可创建无限账本分类管理全家黄金")
        case .holdingLimit:
            return L10n.tr("免费版最多记录 5 笔持仓，升级会员解锁不限笔数记账；已有记录随时可查可改")
        case .csvExport:
            return L10n.tr("升级会员一键导出完整 CSV 表格，支持 Excel 对账与长期个人备份")
        case .posterWatermark:
            return L10n.tr("升级会员导出纯净无水印攒金日历战报与入库纪念卡")
        case .alertLimit:
            return L10n.tr("免费版支持 1 条启用中的目标提醒，升级会员解锁多条价格与保本目标提醒")
        case .onboarding:
            return L10n.tr("解锁宏观深度看板、无限账本持仓、CSV 导出与无水印战报等全部进阶工具")
        case .account:
            return MembershipCopy.subtitle
        }
    }

    /// 顶部轻量情境提示胶囊（通用入口返回 nil）。
    var badgeTitle: String? {
        switch self {
        case .macro: L10n.tr("宏观深度看板")
        case .multiLedger: L10n.tr("无限账本")
        case .holdingLimit: L10n.tr("不限笔数持仓")
        case .csvExport: L10n.tr("CSV 表格导出")
        case .posterWatermark: L10n.tr("纯净无水印战报")
        case .alertLimit: L10n.tr("多条目标提醒")
        case .onboarding: L10n.tr("新用户专享体验")
        case .account: nil
        }
    }

    /// 在权益列表中高亮展示的对应权益 ID。
    var highlightedBenefitID: String? {
        switch self {
        case .macro:
            return MembershipBenefitID.macroPanorama
        case .multiLedger, .holdingLimit:
            return MembershipBenefitID.unlimitedLedgersAndHoldings
        case .csvExport:
            return MembershipBenefitID.cloudAndCSVExport
        case .posterWatermark, .alertLimit:
            return MembershipBenefitID.cleanPostersAndAlerts
        case .onboarding, .account:
            return nil
        }
    }
}

enum MembershipBenefitID {
    static let macroPanorama = "macro-panorama"
    static let unlimitedLedgersAndHoldings = "unlimited-ledgers-holdings"
    static let cloudAndCSVExport = "cloud-csv-export"
    static let cleanPostersAndAlerts = "clean-posters-alerts"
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

    /// 将年卡价格折算为月均展示文案（如 `"折合 ¥7.33/月"`）。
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

    /// 推荐徽章文案（如 `"推荐 · 省 59%"`）。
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
    let freeTrial: MembershipFreeTrialInfo?

    init(
        plan: MembershipPlan,
        displayName: String? = nil,
        description: String? = nil,
        price: Decimal? = nil,
        displayPrice: String? = nil,
        currencyCode: String? = "CNY",
        subscriptionPeriodDescription: String? = nil,
        freeTrial: MembershipFreeTrialInfo? = nil
    ) {
        self.id = plan.rawValue
        self.plan = plan
        self.displayName = displayName ?? plan.title
        self.description = description ?? plan.subtitle
        self.price = price ?? plan.fallbackPrice
        self.displayPrice = displayPrice ?? plan.fallbackDisplayPrice
        self.currencyCode = currencyCode
        self.subscriptionPeriodDescription = subscriptionPeriodDescription ?? plan.periodLabel
        self.freeTrial = plan.isLifetime ? nil : freeTrial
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
        let isLifetimeProduct = MembershipPlan(rawValue: productID)?.isLifetime == true
        self.willAutoRenew = isLifetimeProduct ? false : willAutoRenew
        self.isSandbox = isSandbox
    }

    var plan: MembershipPlan? {
        MembershipPlan(rawValue: productID)
    }

    func isValid(at now: Date) -> Bool {
        guard let plan else { return false }
        guard revocationDate == nil, !isUpgraded else { return false }
        if plan.isLifetime {
            // 非消耗型终身买断商品 expirationDate == nil，只要未被撤销即永久有效。
            return true
        }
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

    var isAccountGrant = false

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

    /// 永久权益可来自 Apple 买断或当前账号赠送。
    var isLifetime: Bool {
        isActive && (isAccountGrant ? expirationDate == nil : activePlan?.isLifetime == true)
    }

    /// 格式化到期日期（中文年月日，例如 `2027年11月22日`；终身会员返回 nil）。
    func formattedExpirationDate(
        locale: Locale = AppLanguage.currentLocale,
        timeZone: TimeZone = .current
    ) -> String? {
        guard !isLifetime, let expirationDate else { return nil }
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
        if isLifetime {
            return MembershipCopy.lifetimeStatusSummary
        }
        let title = planTitle ?? MembershipCopy.title
        if let dateText = formattedExpirationDate(locale: locale, timeZone: timeZone) {
            return L10n.fmt("%@ · 有效期至 %@", title, dateText)
        }
        return L10n.fmt("%@ · 已生效", title)
    }

    var renewalStatusDescription: String {
        guard isActive else { return L10n.tr("尚未开通自动续期订阅") }
        if isLifetime {
            return MembershipCopy.lifetimeStatusSummary
        }
        return willAutoRenew ? L10n.tr("到期将自动续费，可在系统订阅设置中随时取消") : L10n.tr("已关闭自动续费，到期后自动失效")
    }

    /// 从一组 StoreKit 2 交易快照中实时计算当前有效会员权益：
    /// - 过滤未知商品、已撤销、已升级替代、已过期的交易；
    /// - 兼容 Non-Consumable 终身交易（`expirationDate == nil` 永久有效）；
    /// - 同时存在有效终身、年卡与月卡时，按 `tierRank` 优先取最高级（终身 > 年卡 > 月卡），同级优先取较晚过期时间。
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
            expirationDate: plan.isLifetime ? nil : best.expirationDate,
            willAutoRenew: plan.isLifetime ? false : best.willAutoRenew,
            isSandbox: best.isSandbox
        )
    }
}

// MARK: - 5. 宏观深度看板与 Pro 权益权限门禁纯逻辑（遵循 Guideline 5.1.1(v) + 老用户零伤害）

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

enum ProFeatureAccessDecision: Equatable, Sendable {
    case allow
    case openPaywall(PaywallTrigger)
}

enum MembershipGate {
    /// 免费版额度常量：1 个账本、最多 5 笔在持/历史持仓记录、1 条启用中的目标提醒。
    static let freeMaxLedgerCount = 1
    static let freeMaxHoldingCount = 5
    static let freeMaxActiveAlertCount = 1

    /// 评估点击「黄金温度与宏观深度看板」时的下一步跳转：
    /// 1. 远程开关要求会员订阅且未开通会员 -> 直接弹出 Paywall（允许游客无需注册先完成 StoreKit 2 购买或恢复，符合 5.1.1(v)）；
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

    /// 评估新建账本权限：
    /// - 免费版支持 1 个账本，仅在已有 >= 1 个账本且尝试新建第 2 个及以上账本时触发 Paywall；
    /// - 老用户已存在的多个账本始终允许自由切换、查看、编辑和处置。
    static func evaluateCreateLedger(
        existingLedgerCount: Int,
        isMemberActive: Bool,
        proFeaturesGateEnabled: Bool = true
    ) -> ProFeatureAccessDecision {
        guard proFeaturesGateEnabled, !isMemberActive else { return .allow }
        if max(0, existingLedgerCount) >= freeMaxLedgerCount {
            return .openPaywall(.multiLedger)
        }
        return .allow
    }

    /// 评估新增持仓权限：
    /// - 关键底线：老用户已录入的超额数据永远允许查看、编辑（`isEditingExisting == true`）与卖出/赠出处置；
    /// - 仅在新建第 6 笔及以上记录（已有总数 >= 5）且非会员时触发 Paywall。
    static func evaluateCreateHolding(
        existingTotalHoldingCount: Int,
        isEditingExisting: Bool = false,
        isMemberActive: Bool,
        proFeaturesGateEnabled: Bool = true
    ) -> ProFeatureAccessDecision {
        if isEditingExisting {
            return .allow
        }
        guard proFeaturesGateEnabled, !isMemberActive else { return .allow }
        if max(0, existingTotalHoldingCount) >= freeMaxHoldingCount {
            return .openPaywall(.holdingLimit)
        }
        return .allow
    }

    /// 评估 CSV 导出权限：非会员点击导出 CSV 时触发 Paywall。
    static func evaluateCSVExport(
        isMemberActive: Bool,
        proFeaturesGateEnabled: Bool = true
    ) -> ProFeatureAccessDecision {
        guard proFeaturesGateEnabled, !isMemberActive else { return .allow }
        return .openPaywall(.csvExport)
    }

    /// 评估战报海报/入库纪念卡「去水印」权限：免费版保留克制角标水印，非会员尝试去水印时触发 Paywall。
    static func evaluateRemovePosterWatermark(
        isMemberActive: Bool,
        proFeaturesGateEnabled: Bool = true
    ) -> ProFeatureAccessDecision {
        guard proFeaturesGateEnabled, !isMemberActive else { return .allow }
        return .openPaywall(.posterWatermark)
    }

    /// 评估启用目标提醒权限：
    /// - 免费版允许 1 条启用中的价格/保本目标提醒，尝试新增第 2 条及以上时触发 Paywall；
    /// - 老用户若已有超额启用提醒，关闭或保持原有数量（不新增）永远放行，不锁死已有配置。
    static func evaluateEnableAlert(
        otherEnabledAlertCount: Int,
        desiredEnabledCountForRecord: Int,
        previousEnabledCountForRecord: Int = 0,
        isMemberActive: Bool,
        proFeaturesGateEnabled: Bool = true
    ) -> ProFeatureAccessDecision {
        guard proFeaturesGateEnabled, !isMemberActive else { return .allow }
        let safeOther = max(0, otherEnabledAlertCount)
        let safeDesired = max(0, desiredEnabledCountForRecord)
        let safePrevious = max(0, previousEnabledCountForRecord)
        if safeDesired <= safePrevious {
            return .allow
        }
        if safeOther + safeDesired > freeMaxActiveAlertCount {
            return .openPaywall(.alertLimit)
        }
        return .allow
    }

    /// 简化版提醒额度判断：当用户试图在已有 `currentActiveAlertCount` 条启用提醒基础上再开启 1 条新提醒时评估。
    static func evaluateAddAlert(
        currentActiveAlertCount: Int,
        isMemberActive: Bool,
        proFeaturesGateEnabled: Bool = true
    ) -> ProFeatureAccessDecision {
        evaluateEnableAlert(
            otherEnabledAlertCount: max(0, currentActiveAlertCount),
            desiredEnabledCountForRecord: 1,
            previousEnabledCountForRecord: 0,
            isMemberActive: isMemberActive,
            proFeaturesGateEnabled: proFeaturesGateEnabled
        )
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

    /// 「我的」页「记金会员」入口：开启宏观/Pro 会员门禁、后台开启入口或用户已是有效会员时显示（确保老会员始终可查看有效期与管理订阅）。
    static func shouldShowMembershipEntry(
        entryVisible: Bool,
        macroRequiresMembership: Bool = false,
        proFeaturesGateEnabled: Bool = false,
        isMemberActive: Bool
    ) -> Bool {
        entryVisible || macroRequiresMembership || proFeaturesGateEnabled || isMemberActive
    }
}

// MARK: - 6. 客观合规文案与审核必备链接（单一数据源，供视图与合规测试共用）

struct MembershipBenefit: Identifiable, Equatable, Sendable {
    let id: String
    let iconSystemName: String
    let title: String
    let detail: String
}

struct MembershipTrialTimelineStep: Identifiable, Equatable, Sendable {
    let id: String
    let iconSystemName: String
    let dayLabel: String
    let detail: String
}

enum MembershipCopy {
    static var title: String { L10n.tr("记金会员") }
    static var subtitle: String { L10n.tr("解锁宏观深度看板、无限账本持仓、CSV 导出与无水印战报") }
    static var activeMemberSubtitle: String { L10n.tr("您的会员权益已生效，畅享完整宏观看板与全部进阶记录工具") }
    static var activeBadgeTitle: String { L10n.tr("已开通") }
    static var chanlunMemberBadge: String { L10n.tr("会员专属") }
    static var accountInactiveSubtitle: String { L10n.tr("解锁宏观看板、无限账本持仓、CSV 导出与无水印战报") }
    static var lifetimeStatusSummary: String { L10n.tr("终身有效 · 无需续费") }
    static var lifetimeBadgeTitle: String { L10n.tr("早鸟终身买断") }
    static var lifetimePriceCaption: String { L10n.tr("一次买断") }

    static var benefits: [MembershipBenefit] {
        [
            MembershipBenefit(
                id: MembershipBenefitID.macroPanorama,
                iconSystemName: "thermometer.medium",
                title: L10n.tr("黄金温度、美债与 CFTC 宏观看板"),
                detail: L10n.tr("查看多年黄金温度历史分位、美国国债实际利率与 CFTC 黄金期货持仓结构对照")
            ),
            MembershipBenefit(
                id: MembershipBenefitID.unlimitedLedgersAndHoldings,
                iconSystemName: "books.vertical.fill",
                title: L10n.tr("无限账本与不限笔数持仓记账"),
                detail: L10n.tr("突破 1 个账本与 5 笔免费额度，按家庭成员或黄金品类自由分账管理每一克")
            ),
            MembershipBenefit(
                id: MembershipBenefitID.cloudAndCSVExport,
                iconSystemName: "tablecells.badge.ellipsis",
                title: L10n.tr("多端云同步与 CSV 表格全量导出"),
                detail: L10n.tr("支持完整导出含工费、纯度与处置流水的 Excel 兼容 CSV，数据长期自主备份")
            ),
            MembershipBenefit(
                id: MembershipBenefitID.cleanPostersAndAlerts,
                iconSystemName: "sparkles.rectangle.stack",
                title: L10n.tr("无水印高清战报与多条目标提醒"),
                detail: L10n.tr("一键去除攒金日历战报与纪念卡水印，并可同时开启多条金价与保本目标提醒")
            )
        ]
    }

    static func trialTimelineSteps(
        trial: MembershipFreeTrialInfo,
        priceText: String,
        billingUnit: String
    ) -> [MembershipTrialTimelineStep] {
        [
            MembershipTrialTimelineStep(
                id: "today",
                iconSystemName: "lock.open.fill",
                dayLabel: L10n.tr("今天"),
                detail: L10n.tr("0 元立即解锁全部会员权益")
            ),
            MembershipTrialTimelineStep(
                id: "reminder",
                iconSystemName: "bell.badge.fill",
                dayLabel: L10n.tr("到期前提醒"),
                detail: L10n.fmt("%@试用结束前可随时在系统设置取消", trial.localizedDurationText)
            ),
            MembershipTrialTimelineStep(
                id: "renew",
                iconSystemName: "checkmark.seal.fill",
                dayLabel: L10n.tr("满意再续费"),
                detail: L10n.fmt("试用结束后按 %@/%@ 自动续费，不满意不扣费", priceText, billingUnit)
            )
        ]
    }

    static var autoRenewalDisclosure: String {
        L10n.tr("订阅将在当前周期结束前 24 小时自动续费，费用从您的 Apple ID 账户扣除；您可随时前往系统「设置 → Apple ID → 订阅」管理或取消订阅。")
    }

    static var lifetimePurchaseDisclosure: String {
        L10n.tr("终身会员为一次性非消耗型买断商品，费用从您的 Apple ID 账户扣除，无需续费且永久有效；同 Apple ID 设备可随时通过「恢复购买」恢复权益。")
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
    static var restoreNotFoundNotice: String { L10n.tr("未找到可恢复的有效订阅或买断记录，请确认当前设备已登录购买时使用的 Apple ID。") }
    static var purchaseSucceededNotice: String { L10n.tr("会员权益已生效，欢迎成为记金会员。") }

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
            lifetimeStatusSummary,
            lifetimeBadgeTitle,
            lifetimePriceCaption,
            autoRenewalDisclosure,
            lifetimePurchaseDisclosure,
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
        for trigger in PaywallTrigger.allCases {
            items.append(trigger.subtitle)
            if let badge = trigger.badgeTitle {
                items.append(badge)
            }
        }
        let sampleTrial = MembershipFreeTrialInfo(unitCount: 3, unit: .day)
        items.append(sampleTrial.badgeText)
        items.append(sampleTrial.ctaTitle)
        for step in trialTimelineSteps(trial: sampleTrial, priceText: "¥88", billingUnit: MembershipPlan.yearly.billingUnit) {
            items.append(step.dayLabel)
            items.append(step.detail)
        }
        items.append(MembershipPricing.yearlyBadgeText(savingsPercent: MembershipPlan.defaultYearlySavingsPercent))
        for benefit in benefits {
            items.append(benefit.title)
            items.append(benefit.detail)
        }
        return items
    }
}
