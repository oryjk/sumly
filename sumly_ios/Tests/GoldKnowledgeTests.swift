import Foundation
import Testing
@testable import Sumly

@Suite("GoldKnowledgeCatalog")
struct GoldKnowledgeTests {
    @Test func catalogHasUniqueIDsAndCoversAllTechnicalKinds() {
        let all = GoldKnowledgeCatalog.allArticles
        #expect(all.count >= 12)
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
            let body = ([article.title, article.subtitle, article.whatItIs, article.defaultExample]
                + article.points.map(\.detail)
                + article.bands.map(\.note)).joined(separator: " ")
            for word in forbidden {
                #expect(!body.contains(word), "Article \(article.id) contains advisory phrase \(word)")
            }
        }
    }
}
