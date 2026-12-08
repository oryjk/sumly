import Foundation

/// 轻量纯逻辑 App Store 评分引导决策器（完全独立可单测，零 UI 依赖）。
/// 规则：
/// 1. 90 天冷却期（距上次触发须满 90 天）；
/// 2. 同一主版本号（`CFBundleShortVersionString`）最多触发 1 次；
/// 3. 仅在正向爽点触发：完成第 2 笔持仓入库，或成功导出/保存第 1 张攒金战报海报。
enum AppReviewPrompter: Sendable {
    static let cooldownDays = 90
    static let cooldownSeconds: TimeInterval = TimeInterval(cooldownDays) * 86_400

    static let lastPromptedDateKey = "sumly.review.last_prompted_at.v1"
    static let lastPromptedVersionKey = "sumly.review.last_prompted_version.v1"
    static let posterExportedCountKey = "sumly.review.poster_exported_count.v1"

    enum Trigger: Equatable, Sendable {
        case secondHoldingAdded(totalHoldingCount: Int)
        case firstPosterExported(exportedCount: Int)

        var isSatisfied: Bool {
            switch self {
            case .secondHoldingAdded(let totalHoldingCount):
                return totalHoldingCount == 2
            case .firstPosterExported(let exportedCount):
                return exportedCount == 1
            }
        }
    }

    static func normalizedVersion(_ raw: String?) -> String {
        (raw ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    static var currentBundleVersion: String {
        normalizedVersion(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String)
    }

    /// 纯函数判断本次爽点事件是否应当触发系统评分弹窗。
    static func shouldPrompt(
        trigger: Trigger,
        lastPromptedDate: Date?,
        lastPromptedVersion: String?,
        currentVersion: String,
        now: Date = .now
    ) -> Bool {
        guard trigger.isSatisfied else { return false }

        let normalizedCurrent = normalizedVersion(currentVersion)
        guard !normalizedCurrent.isEmpty else { return false }

        let normalizedLast = normalizedVersion(lastPromptedVersion)
        if !normalizedLast.isEmpty && normalizedLast == normalizedCurrent {
            return false
        }

        if let lastPromptedDate {
            guard now.timeIntervalSince(lastPromptedDate) >= cooldownSeconds else {
                return false
            }
        }

        return true
    }

    /// 在指定 UserDefaults 中评估并原子记录触发态（返回 true 时调用方触发 `@Environment(\.requestReview)`）。
    @discardableResult
    static func evaluateAndRecordIfEligible(
        trigger: Trigger,
        defaults: UserDefaults = .standard,
        currentVersion: String = AppReviewPrompter.currentBundleVersion,
        now: Date = .now
    ) -> Bool {
        let lastDate = defaults.object(forKey: lastPromptedDateKey) as? Date
        let lastVersion = defaults.string(forKey: lastPromptedVersionKey)

        guard shouldPrompt(
            trigger: trigger,
            lastPromptedDate: lastDate,
            lastPromptedVersion: lastVersion,
            currentVersion: currentVersion,
            now: now
        ) else {
            return false
        }

        defaults.set(now, forKey: lastPromptedDateKey)
        defaults.set(normalizedVersion(currentVersion), forKey: lastPromptedVersionKey)
        return true
    }

    /// 记录一次战报海报导出/保存行为，并判断是否命中「第 1 张战报海报」评分爽点。
    @discardableResult
    static func recordPosterExportAndEvaluate(
        defaults: UserDefaults = .standard,
        currentVersion: String = AppReviewPrompter.currentBundleVersion,
        now: Date = .now
    ) -> Bool {
        let nextCount = max(0, defaults.integer(forKey: posterExportedCountKey)) + 1
        defaults.set(nextCount, forKey: posterExportedCountKey)
        return evaluateAndRecordIfEligible(
            trigger: .firstPosterExported(exportedCount: nextCount),
            defaults: defaults,
            currentVersion: currentVersion,
            now: now
        )
    }
}
