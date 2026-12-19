import SwiftUI

/// CFTC 黄金持仓（COT）科普弹窗（复用统一 GoldKnowledgeSheet，支持动态真数举例与直达黄金课堂）。
struct MacroCotGuideSheet: View {
    let latest: MacroCotPoint?
    let summary: MacroCotSummary?
    var disclaimer: String = MacroPresentation.defaultDisclaimer

    var body: some View {
        GoldKnowledgeSheet(
            article: GoldKnowledgeCatalog.article(id: GoldKnowledgeCatalog.ArticleID.cftcCot) ?? GoldKnowledgeCatalog.allArticles[0],
            dynamicExample: dynamicExampleText,
            currentBandID: summary?.crowdingLevel?.rawValue,
            disclaimer: disclaimer
        )
    }

    private var dynamicExampleText: String? {
        guard let latest, let tonnes = summary?.mmNetTonnes else { return nil }
        let contracts = MacroPresentation.formatContracts(latest.mmNet, signed: true)
        let tonnesText = String(format: "%.1f", abs(tonnes))
        return L10n.fmt("举例：最新一期管理基金净头寸为 %@，约折合 %@ 吨黄金的期货合约规模；若图中显示 +20 万手，则相当于对冲基金净看多约 622 吨黄金。", contracts, tonnesText)
    }
}
