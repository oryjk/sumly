import Foundation

/// 白名单化的匿名产品验证事件名（零 PII、零金额/克重）。
enum ProductEventName: String, CaseIterable, Codable, Sendable {
    case appOpen = "app_open"
    case holdingCreated = "holding_created"
    case calculatorOpened = "calculator_opened"
    case calculatorSavedToHolding = "calculator_saved_to_holding"
    case alertEnabled = "alert_enabled"
    case shareCardTapped = "share_card_tapped"
    case paywallImpression = "paywall_impression"
    case paywallPlanSelect = "paywall_plan_select"
    case paywallPurchaseStart = "paywall_purchase_start"
    case paywallPurchaseSuccess = "paywall_purchase_success"
    case paywallDismiss = "paywall_dismiss"
}

/// 上报至 `POST /api/v1/app/events` 的严格 JSON 载荷。
struct ProductEventPayload: Codable, Equatable, Sendable {
    let installID: String
    let event: ProductEventName
    let platform: String
    let appVersion: String
    let language: String
    let props: [String: String]

    enum CodingKeys: String, CodingKey {
        case installID = "install_id"
        case event
        case platform
        case appVersion = "app_version"
        case language
        case props
    }
}

/// 匿名产品留存与核心功能漏斗统计器：
/// - 仅保存本地随机安装 UUID，不采集账号 ID、手机号、邮箱、持仓克重或金额；
/// - 全部采用 fire-and-forget 上报，超时 5 秒，静默忽略网络错误，单元测试环境自动跳过。
actor ProductEventTracker {
    static let shared = ProductEventTracker()

    static let installIDStorageKey = "sumly.analytics.install_id.v1"
    static let lastAppOpenDayStorageKey = "sumly.analytics.last_app_open_day.v1"
    static let platformValue = "ios"
    static let requestTimeout: TimeInterval = 5

    typealias Sender = @Sendable (URLRequest) async throws -> (Data, URLResponse)

    private let baseURL: URL
    private let defaultsSuiteName: String?
    private let appVersionProvider: @Sendable () -> String
    private let languageProvider: @Sendable () -> String
    private let nowProvider: @Sendable () -> Date
    private let isTestEnvironment: @Sendable () -> Bool
    private let sender: Sender

    private var cachedInstallID: String?
    private var trackedAppOpenDay: String?

    init(
        baseURL: URL = BackendGoldPriceService.defaultBaseURL,
        defaultsSuiteName: String? = nil,
        appVersionProvider: @escaping @Sendable () -> String = {
            (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String) ?? ""
        },
        languageProvider: @escaping @Sendable () -> String = {
            AppLanguage.resolvedLanguageCode
        },
        nowProvider: @escaping @Sendable () -> Date = { .now },
        isTestEnvironment: @escaping @Sendable () -> Bool = {
            ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] != nil
        },
        sender: Sender? = nil
    ) {
        self.baseURL = baseURL
        self.defaultsSuiteName = defaultsSuiteName
        self.appVersionProvider = appVersionProvider
        self.languageProvider = languageProvider
        self.nowProvider = nowProvider
        self.isTestEnvironment = isTestEnvironment
        if let sender {
            self.sender = sender
        } else {
            let resolvedBaseURL = baseURL
            self.sender = { request in
                try await URLSession.shared.sumlyData(for: request, baseURL: resolvedBaseURL)
            }
        }
    }

    private var defaults: UserDefaults {
        if let defaultsSuiteName, let suite = UserDefaults(suiteName: defaultsSuiteName) {
            return suite
        }
        return .standard
    }

    /// 读取或生成持久化匿名安装 UUID。
    func installID() -> String {
        if let cachedInstallID {
            return cachedInstallID
        }
        let store = defaults
        if let existing = store.string(forKey: Self.installIDStorageKey),
           UUID(uuidString: existing) != nil {
            cachedInstallID = existing
            return existing
        }
        let generated = UUID().uuidString.lowercased()
        store.set(generated, forKey: Self.installIDStorageKey)
        cachedInstallID = generated
        return generated
    }

    /// 构造已清洗的匿名事件载荷（满足后端长度与键名校验）。
    func makePayload(event: ProductEventName, props: [String: String] = [:]) -> ProductEventPayload {
        ProductEventPayload(
            installID: installID(),
            event: event,
            platform: Self.platformValue,
            appVersion: Self.clamp(appVersionProvider(), maxLength: 32),
            language: Self.clamp(languageProvider(), maxLength: 16),
            props: Self.sanitizeProps(props)
        )
    }

    /// 构造 `POST /api/v1/app/events` 请求。
    func makeRequest(event: ProductEventName, props: [String: String] = [:]) throws -> URLRequest {
        var request = URLRequest(url: baseURL.appending(path: "app/events"))
        request.httpMethod = "POST"
        request.timeoutInterval = Self.requestTimeout
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        request.httpBody = try encoder.encode(makePayload(event: event, props: props))
        return request
    }

    /// 异步发送单条事件，测试环境自动跳过，网络错误静默吞掉。
    func track(_ event: ProductEventName, props: [String: String] = [:]) async {
        guard !isTestEnvironment() else { return }
        guard let request = try? makeRequest(event: event, props: props) else { return }
        _ = try? await sender(request)
    }

    /// 记录应用激活事件（按本地自然日与当前会话节流，每天至多上报一次）。
    func trackAppOpenIfNeeded() async {
        guard !isTestEnvironment() else { return }
        let today = Self.dayKey(for: nowProvider())
        let store = defaults
        if trackedAppOpenDay == today || store.string(forKey: Self.lastAppOpenDayStorageKey) == today {
            trackedAppOpenDay = today
            return
        }
        trackedAppOpenDay = today
        store.set(today, forKey: Self.lastAppOpenDayStorageKey)
        await track(.appOpen)
    }

    /// Fire-and-forget 便捷入口。
    nonisolated static func track(_ event: ProductEventName, props: [String: String] = [:]) {
        Task(priority: .utility) {
            await ProductEventTracker.shared.track(event, props: props)
        }
    }

    /// Fire-and-forget 每日激活事件入口。
    nonisolated static func trackAppOpenIfNeeded() {
        Task(priority: .utility) {
            await ProductEventTracker.shared.trackAppOpenIfNeeded()
        }
    }

    // MARK: - Helpers

    private static func dayKey(for date: Date) -> String {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = .current
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.string(from: date)
    }

    private static func clamp(_ raw: String, maxLength: Int) -> String {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.count <= maxLength { return trimmed }
        return String(trimmed.prefix(maxLength))
    }

    static func sanitizeProps(_ raw: [String: String]) -> [String: String] {
        var result: [String: String] = [:]
        for key in raw.keys.sorted() {
            guard result.count < 8 else { break }
            let cleanKey = key.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !cleanKey.isEmpty, cleanKey.count <= 32,
                  cleanKey.unicodeScalars.allSatisfy({ scalar in
                      (scalar >= "a" && scalar <= "z")
                          || (scalar >= "0" && scalar <= "9")
                          || scalar == "_"
                  }) else {
                continue
            }
            if let value = raw[key] {
                result[cleanKey] = clamp(value, maxLength: 64)
            }
        }
        return result
    }
}
