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
}
