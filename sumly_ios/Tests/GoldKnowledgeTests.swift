import Foundation
import Testing
@testable import Sumly

@Suite("GoldKnowledgeCatalog")
struct GoldKnowledgeTests {
    @Test func catalogHasUniqueIDsAndCoversAllTechnicalKinds() {
        let all = GoldKnowledgeCatalog.allArticles
        #expect(all.count >= 13)
        let ids = Set(all.map(\.id))
        #expect(ids.count == all.count)

        for kind in TechnicalKind.allCases {
            let article = GoldKnowledgeCatalog.article(for: kind)
            #expect(article.category == .technical)
            #expect(!article.whatItIs.isEmpty)
            #expect(!article.defaultExample.isEmpty)
        }
    }

    @Test func searchSupportsAcronymsChineseMultiTermAndCategoryFilter() {
        let cotResults = GoldKnowledgeCatalog.filter(query: "cftc")
        #expect(cotResults.contains { $0.id == GoldKnowledgeCatalog.ArticleID.cftcCot })

        let macdResults = GoldKnowledgeCatalog.filter(query: "MACD")
        #expect(macdResults.first?.id == GoldKnowledgeCatalog.ArticleID.techMACD)

        let multiTerm = GoldKnowledgeCatalog.filter(query: "100 盎司 622")
        #expect(multiTerm.contains { $0.id == GoldKnowledgeCatalog.ArticleID.cftcCot })

        let spreadResults = GoldKnowledgeCatalog.filter(category: .market, query: "溢价")
        #expect(spreadResults.contains { $0.id == GoldKnowledgeCatalog.ArticleID.shanghaiPremium })
        #expect(!spreadResults.contains { $0.category != .market })

        let emptyResults = GoldKnowledgeCatalog.filter(query: "不存在的金融术语xyz123")
        #expect(emptyResults.isEmpty)

        let blankQuery = GoldKnowledgeCatalog.filter(query: "   ")
        #expect(blankQuery.count == GoldKnowledgeCatalog.allArticles.count)
    }

    @Test func articlesRemainObjectiveWithoutProhibitedAdvisoryWords() {
        let forbidden = ["建议买入", "建议卖出", "立即抄底", "赶紧逃顶", "稳赚", "必涨", "必跌"]
        for article in GoldKnowledgeCatalog.allArticles {
            var parts: [String] = [article.title, article.subtitle, article.whatTitle, article.whatItIs, article.defaultExample]
            parts.append(article.bandsIntro ?? "")
            parts.append(contentsOf: article.points.map(\.title))
            parts.append(contentsOf: article.points.map(\.detail))
            parts.append(contentsOf: article.bands.map(\.title))
            parts.append(contentsOf: article.bands.map(\.note))
            let body = parts.joined(separator: " ")
            for word in forbidden {
                #expect(!body.contains(word), "Article \(article.id) contains advisory phrase \(word)")
            }
        }
    }

    @Test func marketRegimeArticleExplainsADXEfficiencyAndBreakout() throws {
        let all = GoldKnowledgeCatalog.allArticles
        #expect(all.count == 13)
        let article = try #require(GoldKnowledgeCatalog.article(id: GoldKnowledgeCatalog.ArticleID.marketRegime))
        #expect(article.id == "market-regime")
        #expect(article.category == .technical)
        #expect(article.title == L10n.tr("如何判断箱体震荡与单边趋势？"))
        #expect(GoldKnowledgeCatalog.marketRegimeArticle.id == article.id)
        #expect(article.whatItIs.contains("ADX"))
        #expect(article.points.map(\.id) == ["adx", "er", "breakout"])
        #expect(article.defaultExample.contains("685") && article.defaultExample.contains("740"))

        // 4 个形态档位与后端 regime.state 取值一一对应，支持 currentBandID 高亮。
        #expect(article.bands.map(\.id) == ["ranging", "transition", "trending_up", "trending_down"])
        for state in [MarketRegime.StateKind.ranging, .transition, .trendingUp, .trendingDown] {
            #expect(article.bands.contains { $0.id == state.rawValue })
        }

        let technical = GoldKnowledgeCatalog.filter(category: .technical, query: "")
        #expect(technical.contains { $0.id == GoldKnowledgeCatalog.ArticleID.marketRegime })
        #expect(GoldKnowledgeCatalog.filter(query: "adx").first?.id == GoldKnowledgeCatalog.ArticleID.marketRegime)
        #expect(GoldKnowledgeCatalog.filter(query: "ADX 箱体").contains { $0.id == GoldKnowledgeCatalog.ArticleID.marketRegime })
        #expect(GoldKnowledgeCatalog.filter(query: "效率比").contains { $0.id == GoldKnowledgeCatalog.ArticleID.marketRegime })
        #expect(!GoldKnowledgeCatalog.filter(category: .macro, query: "adx").contains { $0.id == GoldKnowledgeCatalog.ArticleID.marketRegime })
    }

    @Test func builtInMarkdownCatalogHasNoCircledDigitIcons() {
        for article in GoldKnowledgeCatalog.builtInArticles {
            var parts: [String] = [article.title, article.subtitle, article.whatTitle, article.whatItIs, article.exampleTitle, article.defaultExample]
            parts.append(article.bandsIntro ?? "")
            parts.append(contentsOf: article.points.flatMap { [$0.title, $0.detail] })
            parts.append(contentsOf: article.bands.flatMap { [$0.range, $0.title, $0.note] })
            let body = parts.joined(separator: "\n")
            let circled = body.unicodeScalars.filter { (0x2460...0x2473).contains($0.value) }
            #expect(circled.isEmpty, "Article \(article.id) still contains circled digits")
            #expect(!body.contains("\n•"), "Article \(article.id) still uses legacy bullet lines")
        }
        let regime = GoldKnowledgeCatalog.article(id: GoldKnowledgeCatalog.ArticleID.marketRegime)
        let blocks = SumlyMarkdownParser.blocks(regime?.whatItIs ?? "")
        #expect(blocks.contains { if case .orderedList(let items) = $0 { items.count == 2 } else { false } })
    }

    // MARK: - 远端目录契约

    private static func contractJSON(lang: String = "zh-Hans", regimeTitle: String = "远端：如何判断箱体震荡？") -> String {
        """
        {"code":0,"message":"ok","data":{"lang":"\(lang)","version":"2026-12-20.1","updated_at":"2026-12-20T05:00:00Z","articles":[
          {"id":"market-regime","category":"technical","system_image":"arrow.left.and.right.square","title":"\(regimeTitle)",
           "subtitle":"副标题","keywords":["ADX","ER"," "],"what_title":"什么是箱体？",
           "what_it_is_md":"第一段。\\n\\n1. **ADX 14**：趋势强度\\n2. **效率比**：净位移 ÷ 总路程",
           "example_title":"带入金价","example_badge":"ADX 14 + ER 20","default_example_md":"- **A 段**：685–708 元\\n- **B 段**：680→740 元",
           "points_title":"三条规则","points":[
             {"id":"adx","accent":"gold","title":"ADX","detail_md":"低于 **20** 偏震荡"},
             {"id":"er","accent":"rainbow","title":"效率比","detail_md":"净位移 ÷ 总路程"},
             {"id":"","accent":"up","title":"坏点","detail_md":"x"},
             {"id":"bad","title":"缺 detail"}
           ],
           "bands_title":"四种形态","bands_intro_md":null,"bands":[
             {"id":"ranging","range":"< 20","title":"箱体震荡","note_md":"参考度较高","tone":"neutral"},
             {"id":"transition","range":"20–25","title":"方向过渡","note_md":"谨慎参考","tone":"lava"},
             {"id":"trending_up","title":"单边偏强"}
           ]},
          {"id":"broken-article","category":"technical"},
          {"id":"future-only","category":"crypto","title":"未知分类且无内置模板","what_it_is_md":"x","default_example_md":"y"},
          {"id":"tech-kdj","category":"crypto","title":"KDJ 远端版","what_it_is_md":"KDJ **9 / 3 / 3**","default_example_md":"例子"},
          {"id":"market-regime","category":"technical","title":"重复 id 只保留第一条","what_it_is_md":"x","default_example_md":"y"},
          42
        ]}}
        """
    }

    @Test func remoteCatalogDecodesContractAndDegradesDirtyItems() throws {
        let catalog = try GoldKnowledgeWire.decodeEnvelope(Data(Self.contractJSON().utf8), requestedLanguage: "zh-Hans")
        #expect(catalog.languageCode == "zh-Hans")
        #expect(catalog.version == "2026-12-20.1")
        #expect(catalog.updatedAt == "2026-12-20T05:00:00Z")
        #expect(catalog.articles.map(\.id) == ["market-regime", "tech-kdj"])

        let regime = catalog.articles[0]
        #expect(regime.title == "远端：如何判断箱体震荡？")
        #expect(regime.category == .technical)
        #expect(regime.keywords == ["ADX", "ER"])
        #expect(regime.whatItIs.contains("**ADX 14**"))
        #expect(regime.exampleBadge == "ADX 14 + ER 20")
        #expect(regime.points.map(\.id) == ["adx", "er"])
        #expect(regime.points.map(\.accent) == [.gold, .gold])
        #expect(regime.bands.map(\.id) == ["ranging", "transition", "trending_up"])
        #expect(regime.bands.map(\.tone) == [.neutral, .neutral, .neutral])
        #expect(regime.bands[2].note.isEmpty && regime.bands[2].range.isEmpty)
        #expect(regime.bandsIntro == nil)

        // 未知分类但 id 有内置模板：沿用内置分类与图标。
        let kdj = catalog.articles[1]
        #expect(kdj.category == .technical)
        #expect(kdj.systemImage == GoldKnowledgeCatalog.article(for: .kdj).systemImage)
        #expect(kdj.points.isEmpty && kdj.pointsTitle == nil)
    }

    @Test func remoteCatalogRejectsFailedEnvelopeAndEmptyCatalog() {
        let failed = #"{"code":5001,"message":"boom","data":null}"#
        #expect(throws: GoldKnowledgeWire.DecodeError.envelope(5001)) {
            _ = try GoldKnowledgeWire.decodeEnvelope(Data(failed.utf8), requestedLanguage: "en")
        }
        let empty = #"{"code":0,"message":"ok","data":{"lang":"en","articles":[{"id":"x"}]}}"#
        #expect(throws: GoldKnowledgeWire.DecodeError.emptyCatalog) {
            _ = try GoldKnowledgeWire.decodeEnvelope(Data(empty.utf8), requestedLanguage: "en")
        }
    }

    @Test func languageNormalizationMatchesBackendFallback() {
        #expect(GoldKnowledgeWire.normalizedLanguage("zh") == "zh-Hans")
        #expect(GoldKnowledgeWire.normalizedLanguage("zh-Hant") == "zh-Hans")
        #expect(GoldKnowledgeWire.normalizedLanguage("en-US") == "en")
        #expect(GoldKnowledgeWire.normalizedLanguage("ja") == "ja")
        #expect(GoldKnowledgeWire.normalizedLanguage("de") == "en")
        #expect(GoldKnowledgeWire.normalizedLanguage(nil) == "en")
        let url = BackendGoldKnowledgeService.requestURL(baseURL: URL(string: "https://api.example.com/api/v1")!, languageCode: "zh-Hans")
        #expect(url.absoluteString == "https://api.example.com/api/v1/app/knowledge/articles?lang=zh-Hans")
    }

    @Test func diskCacheRoundTripsPerRequestedLanguage() throws {
        let directory = FileManager.default.temporaryDirectory.appending(path: "knowledge-cache-\(UUID().uuidString)")
        defer { try? FileManager.default.removeItem(at: directory) }
        let cache = GoldKnowledgeCache(directory: directory)
        // 请求 ja 时后端回退 en：按请求语言 ja 缓存，读取时不因内容语言不同而判为无效。
        let remote = try GoldKnowledgeWire.decodeEnvelope(Data(Self.contractJSON(lang: "en").utf8), requestedLanguage: "ja")
        #expect(remote.languageCode == "en")
        cache.save(remote, languageCode: "ja")
        let loaded = try #require(cache.load(languageCode: "ja"))
        #expect(loaded.articles == remote.articles)
        #expect(loaded.version == remote.version)
        #expect(cache.load(languageCode: "zh-Hans") == nil)
    }
}

// MARK: - GoldKnowledgeStore

private actor KnowledgeCallLog {
    private(set) var languages: [String] = []
    func record(_ language: String) { languages.append(language) }
}

private struct StubKnowledgeService: GoldKnowledgeServicing {
    let log = KnowledgeCallLog()
    let respond: @Sendable (String) throws -> GoldKnowledgeRemoteCatalog

    func fetchCatalog(languageCode: String) async throws -> GoldKnowledgeRemoteCatalog {
        await log.record(languageCode)
        return try respond(languageCode)
    }
}

@MainActor
private final class LanguageBox {
    var code = "zh-Hans"
}

@MainActor
@Suite("GoldKnowledgeStore")
struct GoldKnowledgeStoreTests {
    private func temporaryCache() -> GoldKnowledgeCache {
        GoldKnowledgeCache(directory: FileManager.default.temporaryDirectory.appending(path: "knowledge-store-\(UUID().uuidString)"))
    }

    private func remoteCatalog(lang: String, title: String) throws -> GoldKnowledgeRemoteCatalog {
        let json = """
        {"code":0,"message":"ok","data":{"lang":"\(lang)","version":"v-\(lang)","articles":[
          {"id":"market-regime","category":"technical","title":"\(title)","what_it_is_md":"**远端**正文","default_example_md":"远端例子"}
        ]}}
        """
        return try GoldKnowledgeWire.decodeEnvelope(Data(json.utf8), requestedLanguage: lang)
    }

    @Test func offlineFallsBackToBuiltInCatalogWithoutBlankScreen() async {
        let service = StubKnowledgeService { _ in throw URLError(.notConnectedToInternet) }
        let store = GoldKnowledgeStore(service: service, cache: temporaryCache(), languageProvider: { "zh-Hans" })
        #expect(store.source == .builtIn)
        #expect(store.articles.map(\.id) == GoldKnowledgeCatalog.builtInArticles.map(\.id))
        await store.refreshIfNeeded()
        #expect(store.source == .builtIn)
        #expect(store.articles.count == GoldKnowledgeCatalog.builtInArticles.count)
        #expect(await service.log.languages == ["zh-Hans"])
        #expect(store.article(for: .kdj).id == GoldKnowledgeCatalog.ArticleID.techKDJ)
    }

    @Test func remoteRefreshReplacesByIDAndKeepsMissingBuiltIns() async throws {
        let remote = try remoteCatalog(lang: "zh-Hans", title: "远端标题")
        let service = StubKnowledgeService { _ in remote }
        let store = GoldKnowledgeStore(service: service, cache: temporaryCache(), languageProvider: { "zh-Hans" })
        await store.refreshIfNeeded()
        #expect(store.source == .remote)
        #expect(store.version == "v-zh-Hans")
        #expect(store.articles.first?.title == "远端标题")
        #expect(store.articles.count == GoldKnowledgeCatalog.builtInArticles.count)
        #expect(store.article(id: GoldKnowledgeCatalog.ArticleID.marketRegime)?.title == "远端标题")
        #expect(store.resolved(GoldKnowledgeCatalog.marketRegimeArticle).whatItIs == "**远端**正文")
        // 节流：刷新间隔内重复打开不再请求；强制刷新才会再次请求。
        await store.refreshIfNeeded()
        #expect(await service.log.languages.count == 1)
        await store.refreshIfNeeded(force: true)
        #expect(await service.log.languages.count == 2)
    }

    @Test func languageSwitchUsesIsolatedCatalogAndAcceptsBackendFallbackLanguage() async throws {
        let box = LanguageBox()
        let service = StubKnowledgeService { code in
            // 后端只维护 zh-Hans / en：ja 请求回退 en。
            try GoldKnowledgeWire.decodeEnvelope(
                Data(#"{"code":0,"message":"ok","data":{"lang":"\#(code == "zh-Hans" ? "zh-Hans" : "en")","articles":[{"id":"tech-kdj","category":"technical","title":"T-\#(code)","what_it_is_md":"x","default_example_md":"y"}]}}"#.utf8),
                requestedLanguage: code
            )
        }
        let store = GoldKnowledgeStore(service: service, cache: temporaryCache(), languageProvider: { box.code })
        await store.refreshIfNeeded()
        #expect(store.article(id: GoldKnowledgeCatalog.ArticleID.techKDJ)?.title == "T-zh-Hans")

        box.code = "ja"
        store.syncLanguage()
        #expect(store.languageCode == "ja")
        #expect(store.source == .builtIn)
        #expect(store.article(id: GoldKnowledgeCatalog.ArticleID.techKDJ)?.title != "T-zh-Hans")

        await store.refreshIfNeeded()
        #expect(store.source == .remote)
        #expect(store.article(id: GoldKnowledgeCatalog.ArticleID.techKDJ)?.title == "T-ja")
        #expect(await service.log.languages == ["zh-Hans", "ja"])
    }

    @Test func startsFromDiskCacheForCurrentLanguage() throws {
        let cache = temporaryCache()
        defer { try? FileManager.default.removeItem(at: cache.directory) }
        cache.save(try remoteCatalog(lang: "en", title: "Cached title"), languageCode: "en")
        let service = StubKnowledgeService { _ in throw URLError(.timedOut) }
        let store = GoldKnowledgeStore(service: service, cache: cache, languageProvider: { "en" })
        #expect(store.source == .cache)
        #expect(store.version == "v-en")
        #expect(store.article(id: GoldKnowledgeCatalog.ArticleID.marketRegime)?.title == "Cached title")
        #expect(store.articles.count == GoldKnowledgeCatalog.builtInArticles.count)
    }
}
