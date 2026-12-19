import SwiftUI

/// 统一「黄金课堂」学习中心：支持关键词搜索、分类筛选与文章阅读。
struct GoldKnowledgeHubView: View {
    var showsDoneButton: Bool = true
    var initialQuery: String = ""

    @Environment(\.dismiss) private var dismiss
    @State private var query: String
    @State private var selectedCategory: GoldKnowledgeCategory? = nil

    init(showsDoneButton: Bool = true, initialQuery: String = "") {
        self.showsDoneButton = showsDoneButton
        self.initialQuery = initialQuery
        _query = State(initialValue: initialQuery)
    }

    private var filteredArticles: [GoldKnowledgeArticle] {
        GoldKnowledgeCatalog.filter(category: selectedCategory, query: query)
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    searchBox
                    if query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                        hotKeywordBar
                    }
                    categoryBar
                    articleListSection
                }
                .padding(.horizontal, 16)
                .padding(.top, 10)
                .padding(.bottom, 28)
            }
            .scrollIndicators(.hidden)
            .background(GoldTheme.background)
            .foregroundStyle(GoldTheme.text)
            .navigationTitle(L10n.tr("黄金课堂"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if showsDoneButton {
                    ToolbarItem(placement: .confirmationAction) {
                        Button(L10n.tr("完成")) {
                            dismiss()
                        }
                        .fontWeight(.semibold)
                        .foregroundStyle(GoldTheme.gold)
                        .accessibilityIdentifier("knowledge.hub.doneButton")
                    }
                }
            }
            .navigationDestination(for: GoldKnowledgeArticle.self) { article in
                GoldKnowledgeArticleDetailView(article: article)
            }
        }
        .preferredColorScheme(.dark)
        .tint(GoldTheme.gold)
    }

    private var searchBox: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass")
                .font(.subheadline)
                .foregroundStyle(GoldTheme.textSecondary)

            TextField(
                L10n.tr("搜索指标或关键词，如 CFTC、MACD、沪伦价差…"),
                text: $query
            )
            .font(.subheadline)
            .foregroundStyle(GoldTheme.text)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .accessibilityIdentifier("knowledge.hub.searchField")

            if !query.isEmpty {
                Button {
                    query = ""
                } label: {
                    Image(systemName: "xmark.circle.fill")
                        .font(.subheadline)
                        .foregroundStyle(GoldTheme.textSecondary)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(L10n.tr("清空搜索"))
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .background(GoldTheme.card, in: GoldTheme.subCardShape)
        .overlay(GoldTheme.subCardShape.strokeBorder(GoldTheme.cardStroke, lineWidth: 1))
    }

    private var hotKeywordBar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                Text(L10n.tr("热搜"))
                    .font(.caption2.weight(.medium))
                    .foregroundStyle(GoldTheme.textFaint)

                ForEach(GoldKnowledgeCatalog.hotKeywords, id: \.self) { word in
                    Button {
                        query = word
                    } label: {
                        Text(word)
                            .font(.caption2.weight(.medium))
                            .foregroundStyle(GoldTheme.goldSoft)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 5)
                            .background(GoldTheme.gold.opacity(0.10), in: GoldTheme.capsuleShape)
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    private var categoryBar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                categoryChip(title: L10n.tr("全部"), isSelected: selectedCategory == nil) {
                    selectedCategory = nil
                }
                ForEach(GoldKnowledgeCategory.allCases) { cat in
                    categoryChip(title: cat.localizedTitle, isSelected: selectedCategory == cat) {
                        selectedCategory = (selectedCategory == cat) ? nil : cat
                    }
                }
            }
        }
    }

    private func categoryChip(title: String, isSelected: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.caption.weight(.semibold))
                .foregroundStyle(isSelected ? GoldTheme.onGold : GoldTheme.textSecondary)
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .background(
                    isSelected ? GoldTheme.gold : GoldTheme.card,
                    in: GoldTheme.capsuleShape
                )
                .overlay(
                    GoldTheme.capsuleShape.strokeBorder(
                        isSelected ? Color.clear : GoldTheme.cardStroke,
                        lineWidth: 1
                    )
                )
        }
        .buttonStyle(.plain)
    }

    @ViewBuilder
    private var articleListSection: some View {
        let items = filteredArticles
        if items.isEmpty {
            VStack(spacing: 10) {
                Image(systemName: "doc.text.magnifyingglass")
                    .font(.title2)
                    .foregroundStyle(GoldTheme.textFaint)
                Text(L10n.tr("没有找到相关知识文章"))
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(GoldTheme.textSecondary)
                Text(L10n.tr("试试搜索 CFTC、MACD、RSI、沪伦价差、实际利率或保本价"))
                    .font(.caption)
                    .foregroundStyle(GoldTheme.textFaint)
                    .multilineTextAlignment(.center)
                Button(L10n.tr("清空筛选")) {
                    query = ""
                    selectedCategory = nil
                }
                .font(.caption.weight(.semibold))
                .foregroundStyle(GoldTheme.gold)
                .padding(.top, 4)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 36)
            .goldCard(padding: 16)
        } else {
            LazyVStack(spacing: 10) {
                ForEach(items) { article in
                    NavigationLink(value: article) {
                        GoldKnowledgeArticleRow(article: article)
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("knowledge.article.\(article.id)")
                }
            }
        }
    }
}

private struct GoldKnowledgeArticleRow: View {
    let article: GoldKnowledgeArticle

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: article.systemImage)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(GoldTheme.gold)
                .frame(width: 34, height: 34)
                .background(GoldTheme.gold.opacity(0.12), in: RoundedRectangle(cornerRadius: 10, style: .continuous))

            VStack(alignment: .leading, spacing: 5) {
                HStack(spacing: 6) {
                    Text(article.title)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(GoldTheme.text)
                        .multilineTextAlignment(.leading)
                    Spacer(minLength: 4)
                    Image(systemName: "chevron.right")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(GoldTheme.textFaint)
                }

                Text(article.subtitle)
                    .font(.caption)
                    .foregroundStyle(GoldTheme.textSecondary)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)

                HStack(spacing: 6) {
                    Text(article.category.localizedTitle)
                        .font(.system(size: 10, weight: .semibold))
                        .foregroundStyle(GoldTheme.goldSoft)
                        .padding(.horizontal, 7)
                        .padding(.vertical, 2)
                        .background(GoldTheme.gold.opacity(0.10), in: GoldTheme.capsuleShape)

                    if let badge = article.exampleBadge {
                        Text(badge)
                            .font(.system(size: 10, weight: .medium))
                            .monospacedDigit()
                            .foregroundStyle(GoldTheme.textFaint)
                    }
                }
            }
        }
        .goldCard(padding: 14)
        .contentShape(Rectangle())
    }
}

/// 推入式文章详情页（在「黄金课堂」内阅读）。
struct GoldKnowledgeArticleDetailView: View {
    let article: GoldKnowledgeArticle
    var dynamicExample: String? = nil
    var currentBandID: String? = nil

    var body: some View {
        ScrollView {
            GoldKnowledgeArticleBody(
                article: article,
                dynamicExample: dynamicExample,
                currentBandID: currentBandID
            )
            .padding(.horizontal, 16)
            .padding(.top, 8)
            .padding(.bottom, 28)
        }
        .scrollIndicators(.hidden)
        .background(GoldTheme.background)
        .foregroundStyle(GoldTheme.text)
        .navigationTitle(article.title)
        .navigationBarTitleDisplayMode(.inline)
    }
}

/// 统一图表 `?` 科普弹窗：支持注入当下真实数据举例、高亮当前档位，并提供直达「黄金课堂」入口。
struct GoldKnowledgeSheet: View {
    let article: GoldKnowledgeArticle
    var dynamicExample: String? = nil
    var currentBandID: String? = nil
    var disclaimer: String = MacroPresentation.defaultDisclaimer

    @Environment(\.dismiss) private var dismiss
    @State private var showingHub = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    GoldKnowledgeArticleBody(
                        article: article,
                        dynamicExample: dynamicExample,
                        currentBandID: currentBandID,
                        disclaimer: disclaimer
                    )

                    Button {
                        showingHub = true
                    } label: {
                        HStack(spacing: 8) {
                            Image(systemName: "book.pages.fill")
                                .font(.subheadline)
                                .foregroundStyle(GoldTheme.gold)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(L10n.tr("进入黄金课堂，搜索更多知识"))
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(GoldTheme.text)
                                Text(L10n.tr("涵盖行情价差、技术指标、宏观美债与记账回本"))
                                    .font(.caption2)
                                    .foregroundStyle(GoldTheme.textSecondary)
                            }
                            Spacer()
                            Image(systemName: "chevron.right")
                                .font(.caption2.weight(.semibold))
                                .foregroundStyle(GoldTheme.goldSoft)
                        }
                        .goldCard(padding: 13)
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("knowledge.sheet.openHubButton")
                }
                .padding(.horizontal, 16)
                .padding(.top, 8)
                .padding(.bottom, 24)
            }
            .scrollIndicators(.hidden)
            .background(GoldTheme.background)
            .foregroundStyle(GoldTheme.text)
            .navigationTitle(article.title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button(L10n.tr("完成")) {
                        dismiss()
                    }
                    .fontWeight(.semibold)
                    .foregroundStyle(GoldTheme.gold)
                    .accessibilityIdentifier("knowledge.sheet.doneButton")
                }
            }
            .navigationDestination(isPresented: $showingHub) {
                GoldKnowledgeHubContentView()
            }
        }
        .preferredColorScheme(.dark)
        .tint(GoldTheme.gold)
        .presentationDragIndicator(.visible)
    }
}

/// 嵌入已有 NavigationStack 的黄金课堂列表视图（供弹窗内跳转使用）。
private struct GoldKnowledgeHubContentView: View {
    @State private var query = ""
    @State private var selectedCategory: GoldKnowledgeCategory? = nil

    private var filteredArticles: [GoldKnowledgeArticle] {
        GoldKnowledgeCatalog.filter(category: selectedCategory, query: query)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                HStack(spacing: 8) {
                    Image(systemName: "magnifyingglass")
                        .font(.subheadline)
                        .foregroundStyle(GoldTheme.textSecondary)
                    TextField(L10n.tr("搜索指标或关键词，如 CFTC、MACD、沪伦价差…"), text: $query)
                        .font(.subheadline)
                        .foregroundStyle(GoldTheme.text)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    if !query.isEmpty {
                        Button { query = "" } label: {
                            Image(systemName: "xmark.circle.fill")
                                .font(.subheadline)
                                .foregroundStyle(GoldTheme.textSecondary)
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 10)
                .background(GoldTheme.card, in: GoldTheme.subCardShape)
                .overlay(GoldTheme.subCardShape.strokeBorder(GoldTheme.cardStroke, lineWidth: 1))

                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        chip(L10n.tr("全部"), selectedCategory == nil) { selectedCategory = nil }
                        ForEach(GoldKnowledgeCategory.allCases) { cat in
                            chip(cat.localizedTitle, selectedCategory == cat) {
                                selectedCategory = (selectedCategory == cat) ? nil : cat
                            }
                        }
                    }
                }

                LazyVStack(spacing: 10) {
                    ForEach(filteredArticles) { item in
                        NavigationLink(value: item) {
                            GoldKnowledgeArticleRow(article: item)
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            .padding(.horizontal, 16)
            .padding(.top, 10)
            .padding(.bottom, 28)
        }
        .scrollIndicators(.hidden)
        .background(GoldTheme.background)
        .foregroundStyle(GoldTheme.text)
        .navigationTitle(L10n.tr("黄金课堂"))
        .navigationBarTitleDisplayMode(.inline)
        .navigationDestination(for: GoldKnowledgeArticle.self) { item in
            GoldKnowledgeArticleDetailView(article: item)
        }
    }

    private func chip(_ title: String, _ isSelected: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.caption.weight(.semibold))
                .foregroundStyle(isSelected ? GoldTheme.onGold : GoldTheme.textSecondary)
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .background(isSelected ? GoldTheme.gold : GoldTheme.card, in: GoldTheme.capsuleShape)
        }
        .buttonStyle(.plain)
    }
}

/// 统一文章内容主体（4 段式结构化卡片）。
struct GoldKnowledgeArticleBody: View {
    let article: GoldKnowledgeArticle
    var dynamicExample: String? = nil
    var currentBandID: String? = nil
    var disclaimer: String = MacroPresentation.defaultDisclaimer

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 8) {
                Label(article.whatTitle, systemImage: article.systemImage)
                    .font(.subheadline.bold())
                    .foregroundStyle(GoldTheme.gold)

                Text(article.whatItIs)
                    .font(.caption)
                    .foregroundStyle(GoldTheme.text)
                    .lineSpacing(3)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .goldCard(padding: 14)

            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 8) {
                    Label(article.exampleTitle, systemImage: "lightbulb.fill")
                        .font(.subheadline.bold())
                        .foregroundStyle(GoldTheme.gold)
                    Spacer(minLength: 4)
                    if let badge = article.exampleBadge {
                        Text(badge)
                            .font(.caption2.weight(.semibold))
                            .monospacedDigit()
                            .foregroundStyle(GoldTheme.goldSoft)
                            .padding(.horizontal, 8)
                            .padding(.vertical, 3)
                            .background(GoldTheme.gold.opacity(0.12), in: GoldTheme.capsuleShape)
                    }
                }

                Text(dynamicExample ?? article.defaultExample)
                    .font(.caption)
                    .foregroundStyle(GoldTheme.textSecondary)
                    .lineSpacing(3)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(10)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(GoldTheme.calendarCell, in: GoldTheme.subCardShape)
            }
            .goldCard(padding: 14)

            if !article.points.isEmpty {
                VStack(alignment: .leading, spacing: 10) {
                    if let title = article.pointsTitle {
                        Label(title, systemImage: "list.bullet.rectangle")
                            .font(.subheadline.bold())
                            .foregroundStyle(GoldTheme.gold)
                    }
                    ForEach(article.points) { point in
                        HStack(alignment: .top, spacing: 8) {
                            Circle()
                                .fill(point.color)
                                .frame(width: 8, height: 8)
                                .padding(.top, 5)
                            VStack(alignment: .leading, spacing: 3) {
                                Text(point.title)
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(GoldTheme.text)
                                Text(point.detail)
                                    .font(.caption)
                                    .foregroundStyle(GoldTheme.textSecondary)
                                    .lineSpacing(3)
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                        }
                    }
                }
                .goldCard(padding: 14)
            }

            if !article.bands.isEmpty {
                VStack(alignment: .leading, spacing: 10) {
                    if let title = article.bandsTitle {
                        Label(title, systemImage: "gauge.with.dots.needle.67percent")
                            .font(.subheadline.bold())
                            .foregroundStyle(GoldTheme.gold)
                    }
                    if let intro = article.bandsIntro {
                        Text(intro)
                            .font(.caption)
                            .foregroundStyle(GoldTheme.text)
                            .lineSpacing(3)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    VStack(alignment: .leading, spacing: 6) {
                        ForEach(article.bands) { band in
                            let isCurrent = currentBandID == band.id
                            HStack(alignment: .top, spacing: 8) {
                                Text(band.range)
                                    .font(.caption2.weight(.semibold))
                                    .monospacedDigit()
                                    .foregroundStyle(band.color)
                                    .frame(width: 56, alignment: .leading)
                                    .padding(.top, 2)

                                VStack(alignment: .leading, spacing: 2) {
                                    HStack(spacing: 6) {
                                        Text(band.title)
                                            .font(.caption.weight(.semibold))
                                            .foregroundStyle(band.color)
                                        if isCurrent {
                                            Text(L10n.tr("当前"))
                                                .font(.system(size: 10, weight: .semibold))
                                                .foregroundStyle(GoldTheme.background)
                                                .padding(.horizontal, 6)
                                                .padding(.vertical, 1)
                                                .background(band.color, in: GoldTheme.capsuleShape)
                                        }
                                    }
                                    Text(band.note)
                                        .font(.caption2)
                                        .foregroundStyle(GoldTheme.textSecondary)
                                        .lineSpacing(2)
                                        .fixedSize(horizontal: false, vertical: true)
                                }
                            }
                            .padding(.vertical, 6)
                            .padding(.horizontal, 8)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(
                                isCurrent ? band.color.opacity(0.10) : GoldTheme.calendarCell.opacity(0.65),
                                in: GoldTheme.badgeShape
                            )
                        }
                    }
                }
                .goldCard(padding: 14)
            }

            HStack(alignment: .top, spacing: 6) {
                Image(systemName: "info.circle")
                    .font(.caption2)
                    .foregroundStyle(GoldTheme.textFaint)
                    .padding(.top, 2)
                Text(resolvedDisclaimer)
                    .font(.caption2)
                    .foregroundStyle(GoldTheme.textFaint)
                    .lineSpacing(3)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(.horizontal, 4)
            .padding(.top, 2)
        }
    }

    private var resolvedDisclaimer: String {
        let trimmed = disclaimer.trimmingCharacters(in: .whitespacesAndNewlines)
        return (MacroLocalization.isChinese && !trimmed.isEmpty) ? trimmed : MacroPresentation.defaultDisclaimer
    }
}
