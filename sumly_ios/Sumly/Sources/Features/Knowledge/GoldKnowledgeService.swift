import Foundation
import Observation

// MARK: - 远端目录模型

/// 一次远端（或磁盘缓存）解码得到的黄金课堂目录。
struct GoldKnowledgeRemoteCatalog: Sendable, Equatable {
    let languageCode: String
    let version: String?
    let updatedAt: String?
    let articles: [GoldKnowledgeArticle]
}

protocol GoldKnowledgeServicing: Sendable {
    func fetchCatalog(languageCode: String) async throws -> GoldKnowledgeRemoteCatalog
}

/// `GET /api/v1/app/knowledge/articles` 的线上 JSON 契约（snake_case），兼作磁盘缓存格式。
/// 解码对单条脏数据宽容：缺失必填字段或未知分类的文章被丢弃，未知 accent / tone 回退默认值，绝不让整个目录失败。
enum GoldKnowledgeWire {
    static let supportedLanguages = ["zh-Hans", "en", "es", "fr", "pt", "ja"]

    /// 归一为 App 支持的 6 种语言代码之一（用于请求参数与按语言隔离的缓存文件名）：
    /// `zh*` → `zh-Hans`，`en-US` → `en`，空值或未知回退 `en`（与后端回退口径一致）。
    /// 注意后端目前只维护 `zh-Hans` / `en` 两套内容，`ja` 等请求会收到 `lang = "en"` 的响应，属正常回退而非错误。
    static func normalizedLanguage(_ raw: String?) -> String {
        let value = (raw ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if value.hasPrefix("zh") { return "zh-Hans" }
        for code in supportedLanguages.dropFirst() where value == code || value.hasPrefix(code + "-") || value.hasPrefix(code + "_") {
            return code
        }
        return "en"
    }

    struct Payload: Codable {
        var lang: String?
        var version: String?
        var updatedAt: String?
        var articles: [LossyArticle]

        enum CodingKeys: String, CodingKey {
            case lang, version, articles
            case updatedAt = "updated_at"
        }

        init(lang: String?, version: String?, updatedAt: String?, articles: [LossyArticle]) {
            self.lang = lang
            self.version = version
            self.updatedAt = updatedAt
            self.articles = articles
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            lang = try? c.decodeIfPresent(String.self, forKey: .lang)
            version = try? c.decodeIfPresent(String.self, forKey: .version)
            updatedAt = try? c.decodeIfPresent(String.self, forKey: .updatedAt)
            articles = (try? c.decodeIfPresent([LossyArticle].self, forKey: .articles)) ?? []
        }
    }

    /// 单条文章解码失败时保留为 `nil`，不影响同数组其他文章。
    struct LossyArticle: Codable {
        let value: ArticleDTO?

        init(_ value: ArticleDTO?) { self.value = value }

        init(from decoder: Decoder) throws {
            value = try? ArticleDTO(from: decoder)
        }

        func encode(to encoder: Encoder) throws {
            try value.encode(to: encoder)
        }
    }

    struct ArticleDTO: Codable {
        var id: String
        var category: String
        var systemImage: String?
        var title: String
        var subtitle: String?
        var keywords: [String]?
        var whatTitle: String?
        var whatItIsMD: String?
        var exampleTitle: String?
        var exampleBadge: String?
        var defaultExampleMD: String?
        var pointsTitle: String?
        var points: [LossyPoint]?
        var bandsTitle: String?
        var bandsIntroMD: String?
        var bands: [LossyBand]?

        enum CodingKeys: String, CodingKey {
            case id, category, title, subtitle, keywords, points, bands
            case systemImage = "system_image"
            case whatTitle = "what_title"
            case whatItIsMD = "what_it_is_md"
            case exampleTitle = "example_title"
            case exampleBadge = "example_badge"
            case defaultExampleMD = "default_example_md"
            case pointsTitle = "points_title"
            case bandsTitle = "bands_title"
            case bandsIntroMD = "bands_intro_md"
        }
    }

    struct PointDTO: Codable {
        var id: String
        var accent: String?
        var title: String
        var detailMD: String?

        enum CodingKeys: String, CodingKey {
            case id, accent, title
            case detailMD = "detail_md"
        }
    }

    struct BandDTO: Codable {
        var id: String
        var range: String?
        var title: String
        var noteMD: String?
        var tone: String?

        enum CodingKeys: String, CodingKey {
            case id, range, title, tone
            case noteMD = "note_md"
        }
    }

    struct LossyPoint: Codable {
        let value: PointDTO?
        init(_ value: PointDTO?) { self.value = value }
        init(from decoder: Decoder) throws { value = try? PointDTO(from: decoder) }
        func encode(to encoder: Encoder) throws { try value.encode(to: encoder) }
    }

    struct LossyBand: Codable {
        let value: BandDTO?
        init(_ value: BandDTO?) { self.value = value }
        init(from decoder: Decoder) throws { value = try? BandDTO(from: decoder) }
        func encode(to encoder: Encoder) throws { try value.encode(to: encoder) }
    }

    private struct Envelope: Decodable {
        let code: Int
        let message: String?
        let data: Payload?
    }

    enum DecodeError: Error, Equatable {
        case envelope(Int)
        case emptyCatalog
    }

    // MARK: 解码

    /// 解码完整响应信封 `{ code, message, data }`。
    static func decodeEnvelope(_ data: Data, requestedLanguage: String) throws -> GoldKnowledgeRemoteCatalog {
        let envelope = try JSONDecoder().decode(Envelope.self, from: data)
        guard envelope.code == 0, let payload = envelope.data else { throw DecodeError.envelope(envelope.code) }
        return try catalog(from: payload, requestedLanguage: requestedLanguage)
    }

    /// 解码 `data` 负载本身（磁盘缓存格式）。
    static func decodePayload(_ data: Data, requestedLanguage: String) throws -> GoldKnowledgeRemoteCatalog {
        try catalog(from: JSONDecoder().decode(Payload.self, from: data), requestedLanguage: requestedLanguage)
    }

    static func catalog(from payload: Payload, requestedLanguage: String) throws -> GoldKnowledgeRemoteCatalog {
        var seen = Set<String>()
        var templates: [String: GoldKnowledgeArticle] = [:]
        for item in GoldKnowledgeCatalog.builtInArticles { templates[item.id] = item }
        let articles = payload.articles
            .compactMap { $0.value.flatMap { article(from: $0, templates: templates) } }
            .filter { seen.insert($0.id).inserted }
        guard !articles.isEmpty else { throw DecodeError.emptyCatalog }
        return GoldKnowledgeRemoteCatalog(
            languageCode: normalizedLanguage(payload.lang ?? requestedLanguage),
            version: payload.version,
            updatedAt: payload.updatedAt,
            articles: articles
        )
    }

    static func article(from dto: ArticleDTO, templates: [String: GoldKnowledgeArticle] = [:]) -> GoldKnowledgeArticle? {
        let id = dto.id.trimmingCharacters(in: .whitespacesAndNewlines)
        let title = dto.title.trimmingCharacters(in: .whitespacesAndNewlines)
        let builtIn = templates[id]
        guard !id.isEmpty, !title.isEmpty,
              let category = GoldKnowledgeCategory(rawValue: dto.category) ?? builtIn?.category,
              let whatItIs = nonEmpty(dto.whatItIsMD) ?? builtIn?.whatItIs,
              let defaultExample = nonEmpty(dto.defaultExampleMD) ?? builtIn?.defaultExample else { return nil }

        let points: [GoldKnowledgePoint] = (dto.points ?? []).compactMap { $0.value }.compactMap { point in
            let pointID = point.id.trimmingCharacters(in: .whitespacesAndNewlines)
            let pointTitle = point.title.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !pointID.isEmpty, !pointTitle.isEmpty, let detail = nonEmpty(point.detailMD) else { return nil }
            let accent = point.accent.flatMap(GoldKnowledgePoint.Accent.init(rawValue:)) ?? .gold
            return GoldKnowledgePoint(id: pointID, accent: accent, title: pointTitle, detail: detail)
        }
        let bands: [GoldKnowledgeBand] = (dto.bands ?? []).compactMap { $0.value }.compactMap { band in
            let bandID = band.id.trimmingCharacters(in: .whitespacesAndNewlines)
            let bandTitle = band.title.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !bandID.isEmpty, !bandTitle.isEmpty else { return nil }
            let tone = band.tone.flatMap(GoldKnowledgeBand.Tone.init(rawValue:)) ?? .neutral
            return GoldKnowledgeBand(id: bandID, range: band.range ?? "", title: bandTitle, note: band.noteMD ?? "", tone: tone)
        }
        let keywords = (dto.keywords ?? []).map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }

        return GoldKnowledgeArticle(
            id: id,
            category: category,
            systemImage: nonEmpty(dto.systemImage) ?? builtIn?.systemImage ?? category.systemImage,
            title: title,
            subtitle: nonEmpty(dto.subtitle) ?? "",
            keywords: keywords,
            whatTitle: nonEmpty(dto.whatTitle) ?? title,
            whatItIs: whatItIs,
            exampleTitle: nonEmpty(dto.exampleTitle) ?? builtIn?.exampleTitle ?? title,
            exampleBadge: nonEmpty(dto.exampleBadge),
            defaultExample: defaultExample,
            pointsTitle: points.isEmpty ? nil : nonEmpty(dto.pointsTitle),
            points: points,
            bandsTitle: bands.isEmpty ? nil : nonEmpty(dto.bandsTitle),
            bandsIntro: bands.isEmpty ? nil : nonEmpty(dto.bandsIntroMD),
            bands: bands
        )
    }

    private static func nonEmpty(_ value: String?) -> String? {
        guard let value, !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }
        return value
    }

    // MARK: 编码（磁盘缓存）

    static func encodePayload(_ catalog: GoldKnowledgeRemoteCatalog) throws -> Data {
        let payload = Payload(
            lang: catalog.languageCode,
            version: catalog.version,
            updatedAt: catalog.updatedAt,
            articles: catalog.articles.map { LossyArticle(dto(from: $0)) }
        )
        return try JSONEncoder().encode(payload)
    }

    static func dto(from article: GoldKnowledgeArticle) -> ArticleDTO {
        ArticleDTO(
            id: article.id,
            category: article.category.rawValue,
            systemImage: article.systemImage,
            title: article.title,
            subtitle: article.subtitle,
            keywords: article.keywords,
            whatTitle: article.whatTitle,
            whatItIsMD: article.whatItIs,
            exampleTitle: article.exampleTitle,
            exampleBadge: article.exampleBadge,
            defaultExampleMD: article.defaultExample,
            pointsTitle: article.pointsTitle,
            points: article.points.map {
                LossyPoint(PointDTO(id: $0.id, accent: $0.accent.rawValue, title: $0.title, detailMD: $0.detail))
            },
            bandsTitle: article.bandsTitle,
            bandsIntroMD: article.bandsIntro,
            bands: article.bands.map {
                LossyBand(BandDTO(id: $0.id, range: $0.range, title: $0.title, noteMD: $0.note, tone: $0.tone.rawValue))
            }
        )
    }
}

// MARK: - 后端服务

struct BackendGoldKnowledgeService: GoldKnowledgeServicing {
    var baseURL: URL = BackendGoldPriceService.defaultBaseURL
    var session: URLSession = .shared

    enum ServiceError: Error, Equatable {
        case badResponse
        case httpStatus(Int)
    }

    static func requestURL(baseURL: URL, languageCode: String) -> URL {
        let lang = GoldKnowledgeWire.normalizedLanguage(languageCode)
        return BackendGoldPriceService.requestURL(baseURL: baseURL, path: "app/knowledge/articles?lang=\(lang)")
    }

    func fetchCatalog(languageCode: String) async throws -> GoldKnowledgeRemoteCatalog {
        var request = URLRequest(url: Self.requestURL(baseURL: baseURL, languageCode: languageCode))
        request.timeoutInterval = 10
        let (data, response) = try await session.sumlyData(for: request, baseURL: baseURL)
        guard let http = response as? HTTPURLResponse else { throw ServiceError.badResponse }
        guard (200..<300).contains(http.statusCode) else { throw ServiceError.httpStatus(http.statusCode) }
        return try GoldKnowledgeWire.decodeEnvelope(data, requestedLanguage: GoldKnowledgeWire.normalizedLanguage(languageCode))
    }
}

// MARK: - 磁盘缓存（按语言隔离）

struct GoldKnowledgeCache: Sendable {
    static let standard = GoldKnowledgeCache(
        directory: FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
            .appending(path: "SumlyKnowledge")
    )

    let directory: URL

    func fileURL(languageCode: String) -> URL {
        directory.appending(path: "articles-\(GoldKnowledgeWire.normalizedLanguage(languageCode)).json")
    }

    /// 按「请求语言」读取；内容语言（`catalog.languageCode`）可能是后端回退后的 `en`。
    func load(languageCode: String) -> GoldKnowledgeRemoteCatalog? {
        let code = GoldKnowledgeWire.normalizedLanguage(languageCode)
        guard let data = try? Data(contentsOf: fileURL(languageCode: code)) else { return nil }
        return try? GoldKnowledgeWire.decodePayload(data, requestedLanguage: code)
    }

    func save(_ catalog: GoldKnowledgeRemoteCatalog, languageCode: String) {
        guard let data = try? GoldKnowledgeWire.encodePayload(catalog) else { return }
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try? data.write(to: fileURL(languageCode: languageCode), options: .atomic)
    }
}

// MARK: - 可观察目录仓库

/// 黄金课堂目录：内置兜底秒出（零白屏、100% 离线可用）→ 磁盘缓存 → 后台静默拉取远端并平滑替换，按语言隔离。
@MainActor
@Observable
final class GoldKnowledgeStore {
    enum Source: Equatable, Sendable { case builtIn, cache, remote }

    static let shared = GoldKnowledgeStore()
    /// 同一语言成功刷新后的最短间隔，避免反复打开弹窗时重复请求。
    static let refreshInterval: TimeInterval = 300

    private(set) var languageCode: String
    private(set) var articles: [GoldKnowledgeArticle]
    private(set) var source: Source
    private(set) var version: String?
    private(set) var isRefreshing = false

    @ObservationIgnored private let service: any GoldKnowledgeServicing
    @ObservationIgnored private let cache: GoldKnowledgeCache?
    @ObservationIgnored private let languageProvider: @MainActor () -> String
    @ObservationIgnored private let builtIn: @MainActor () -> [GoldKnowledgeArticle]
    @ObservationIgnored private let now: @MainActor () -> Date
    @ObservationIgnored private var lastSuccess: [String: Date] = [:]
    @ObservationIgnored private var inFlight: [String: Task<Void, Never>] = [:]

    init(
        service: any GoldKnowledgeServicing = BackendGoldKnowledgeService(),
        cache: GoldKnowledgeCache? = .standard,
        languageProvider: @escaping @MainActor () -> String = { AppLanguage.resolvedLanguageCode },
        builtIn: @escaping @MainActor () -> [GoldKnowledgeArticle] = { GoldKnowledgeCatalog.builtInArticles },
        now: @escaping @MainActor () -> Date = { Date() }
    ) {
        self.service = service
        self.cache = cache
        self.languageProvider = languageProvider
        self.builtIn = builtIn
        self.now = now
        let code = GoldKnowledgeWire.normalizedLanguage(languageProvider())
        self.languageCode = code
        if let cached = cache?.load(languageCode: code) {
            self.articles = Self.completed(cached.articles, with: builtIn())
            self.source = .cache
            self.version = cached.version
        } else {
            self.articles = builtIn()
            self.source = .builtIn
            self.version = nil
        }
    }

    /// 语言变化时立即切到对应语言的缓存（或内置兜底），不等待网络。
    func syncLanguage() {
        let code = GoldKnowledgeWire.normalizedLanguage(languageProvider())
        guard code != languageCode else { return }
        languageCode = code
        if let cached = cache?.load(languageCode: code) {
            articles = Self.completed(cached.articles, with: builtIn())
            source = .cache
            version = cached.version
        } else {
            articles = builtIn()
            source = .builtIn
            version = nil
        }
    }

    func article(id: String) -> GoldKnowledgeArticle? {
        articles.first { $0.id == id } ?? GoldKnowledgeCatalog.article(id: id)
    }

    func article(for kind: TechnicalKind) -> GoldKnowledgeArticle {
        let template = GoldKnowledgeCatalog.article(for: kind)
        return article(id: template.id) ?? template
    }

    /// 按 `id` 优先返回最新远端版本，找不到时保留调用方传入的内容。
    func resolved(_ article: GoldKnowledgeArticle) -> GoldKnowledgeArticle {
        self.article(id: article.id) ?? article
    }

    /// 后台静默刷新当前语言目录；失败时保持现有内容不变。
    func refreshIfNeeded(force: Bool = false) async {
        syncLanguage()
        let code = languageCode
        if !force, let last = lastSuccess[code], now().timeIntervalSince(last) < Self.refreshInterval { return }
        if let running = inFlight[code] {
            await running.value
            return
        }
        let service = self.service
        let task = Task { @MainActor [weak self] in
            guard let self else { return }
            self.isRefreshing = true
            defer {
                self.isRefreshing = false
                self.inFlight[code] = nil
            }
            do {
                let remote = try await service.fetchCatalog(languageCode: code)
                guard !Task.isCancelled else { return }
                self.apply(remote, requestedLanguage: code)
            } catch {
                // 离线或远端异常：保留内置 / 缓存内容。
            }
        }
        inFlight[code] = task
        await task.value
    }

    /// 以「请求语言」为键接收远端目录；响应 `lang` 为后端回退语言（如 `ja` → `en`）时照常采用，不视为错误。
    func apply(_ remote: GoldKnowledgeRemoteCatalog, requestedLanguage code: String) {
        guard !remote.articles.isEmpty else { return }
        lastSuccess[code] = now()
        if let cache {
            Task.detached(priority: .utility) { cache.save(remote, languageCode: code) }
        }
        // 刷新期间用户已切换语言：只写缓存，不替换当前展示。
        guard code == languageCode else { return }
        articles = Self.completed(remote.articles, with: builtIn())
        source = .remote
        version = remote.version
    }

    /// 远端缺失的内置词条补在末尾，保证图表 `?` 弹窗与搜索始终可用。
    static func completed(_ remote: [GoldKnowledgeArticle], with builtIn: [GoldKnowledgeArticle]) -> [GoldKnowledgeArticle] {
        let ids = Set(remote.map(\.id))
        return remote + builtIn.filter { !ids.contains($0.id) }
    }
}
