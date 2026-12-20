import SwiftUI

/// 统一「黄金课堂」学习中心：支持关键词搜索、分类筛选与文章阅读。
struct GoldKnowledgeHubView: View {
    var showsDoneButton: Bool = true
    var initialQuery: String = ""

    var store: GoldKnowledgeStore = .shared

    @Environment(\.dismiss) private var dismiss
    @State private var query: String
    @State private var selectedCategory: GoldKnowledgeCategory? = nil

    init(showsDoneButton: Bool = true, initialQuery: String = "", store: GoldKnowledgeStore = .shared) {
        self.showsDoneButton = showsDoneButton
        self.initialQuery = initialQuery
        self.store = store
        _query = State(initialValue: initialQuery)
    }

    private var filteredArticles: [GoldKnowledgeArticle] {
        GoldKnowledgeCatalog.filter(articles: store.articles, category: selectedCategory, query: query)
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
                GoldKnowledgeArticleDetailView(article: article, store: store)
            }
        }
        .preferredColorScheme(.dark)
        .tint(GoldTheme.gold)
        .task(id: AppLanguageStore.shared.resolvedLanguageCode) {
            await store.refreshIfNeeded()
        }
    }

    private var searchBox: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass")
                .font(.body)
                .foregroundStyle(GoldTheme.textSecondary)

            TextField(
                L10n.tr("搜索指标或关键词，如 CFTC、MACD、沪伦价差…"),
                text: $query
            )
            .font(.body)
            .foregroundStyle(GoldTheme.text)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .accessibilityIdentifier("knowledge.hub.searchField")

            if !query.isEmpty {
                Button {
                    query = ""
                } label: {
                    Image(systemName: "xmark.circle.fill")
                        .font(.body)
                        .foregroundStyle(GoldTheme.textSecondary)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(L10n.tr("清空搜索"))
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 11)
        .background(GoldTheme.card, in: GoldTheme.subCardShape)
        .overlay(GoldTheme.subCardShape.strokeBorder(GoldTheme.cardStroke, lineWidth: 1))
    }

    private var hotKeywordBar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                Text(L10n.tr("热搜"))
                    .font(.footnote.weight(.medium))
                    .foregroundStyle(GoldTheme.textSecondary)

                ForEach(GoldKnowledgeCatalog.hotKeywords, id: \.self) { word in
                    Button {
                        query = word
                    } label: {
                        Text(word)
                            .font(.footnote.weight(.medium))
                            .foregroundStyle(GoldTheme.goldSoft)
                            .padding(.horizontal, 11)
                            .padding(.vertical, 6)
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
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(isSelected ? GoldTheme.onGold : GoldTheme.textSecondary)
                .padding(.horizontal, 14)
                .padding(.vertical, 7)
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
                    .font(.headline.weight(.medium))
                    .foregroundStyle(GoldTheme.textSecondary)
                Text(L10n.tr("试试搜索 CFTC、MACD、RSI、沪伦价差、实际利率或保本价"))
                    .font(.subheadline)
                    .foregroundStyle(GoldTheme.textSecondary)
                    .multilineTextAlignment(.center)
                Button(L10n.tr("清空筛选")) {
                    query = ""
                    selectedCategory = nil
                }
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(GoldTheme.gold)
                .padding(.top, 4)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 36)
            .goldCard(padding: 16)
        } else {
            LazyVStack(spacing: 12) {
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
                .font(.callout.weight(.semibold))
                .foregroundStyle(GoldTheme.gold)
                .frame(width: 38, height: 38)
                .background(GoldTheme.gold.opacity(0.12), in: RoundedRectangle(cornerRadius: 10, style: .continuous))

            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 6) {
                    Text(article.title)
                        .font(.headline)
                        .foregroundStyle(GoldTheme.text)
                        .multilineTextAlignment(.leading)
                    Spacer(minLength: 4)
                    Image(systemName: "chevron.right")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(GoldTheme.textFaint)
                }

                Text(article.subtitle)
                    .font(.subheadline)
                    .foregroundStyle(GoldTheme.textSecondary)
                    .lineSpacing(3)
                    .lineLimit(3)
                    .multilineTextAlignment(.leading)

                HStack(spacing: 8) {
                    Text(article.category.localizedTitle)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(GoldTheme.goldSoft)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 3)
                        .background(GoldTheme.gold.opacity(0.10), in: GoldTheme.capsuleShape)

                    if let badge = article.exampleBadge {
                        Text(badge)
                            .font(.caption.weight(.medium))
                            .monospacedDigit()
                            .foregroundStyle(GoldTheme.textSecondary)
                    }
                }
            }
        }
        .goldCard(padding: 16)
        .contentShape(Rectangle())
    }
}

/// 推入式文章详情页（在「黄金课堂」内阅读）。
struct GoldKnowledgeArticleDetailView: View {
    let article: GoldKnowledgeArticle
    var dynamicExample: String? = nil
    var currentBandID: String? = nil
    var store: GoldKnowledgeStore = .shared

    var body: some View {
        let displayed = store.resolved(article)
        ScrollView {
            GoldKnowledgeArticleBody(
                article: displayed,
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
        .navigationTitle(displayed.title)
        .navigationBarTitleDisplayMode(.inline)
    }
}

/// 统一图表 `?` 科普弹窗：支持注入当下真实数据举例、高亮当前档位，并提供直达「黄金课堂」入口。
struct GoldKnowledgeSheet: View {
    let article: GoldKnowledgeArticle
    var dynamicExample: String? = nil
    var currentBandID: String? = nil
    var disclaimer: String = MacroPresentation.defaultDisclaimer
    /// 按 `article.id` 优先展示远端最新版本，同时保留调用方注入的动态例子与当前档位。
    var store: GoldKnowledgeStore = .shared

    @Environment(\.dismiss) private var dismiss
    @State private var showingHub = false

    var body: some View {
        let displayed = store.resolved(article)
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    GoldKnowledgeArticleBody(
                        article: displayed,
                        dynamicExample: dynamicExample,
                        currentBandID: currentBandID,
                        disclaimer: disclaimer
                    )

                    Button {
                        showingHub = true
                    } label: {
                        HStack(spacing: 10) {
                            Image(systemName: "book.pages.fill")
                                .font(.callout)
                                .foregroundStyle(GoldTheme.gold)
                            VStack(alignment: .leading, spacing: 3) {
                                Text(L10n.tr("进入黄金课堂，搜索更多知识"))
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(GoldTheme.text)
                                Text(L10n.tr("涵盖行情价差、技术指标、宏观美债与记账回本"))
                                    .font(.footnote)
                                    .foregroundStyle(GoldTheme.textSecondary)
                            }
                            Spacer()
                            Image(systemName: "chevron.right")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(GoldTheme.goldSoft)
                        }
                        .goldCard(padding: 15)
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
            .navigationTitle(displayed.title)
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
                GoldKnowledgeHubContentView(store: store)
            }
        }
        .preferredColorScheme(.dark)
        .tint(GoldTheme.gold)
        .presentationDragIndicator(.visible)
        .task(id: AppLanguageStore.shared.resolvedLanguageCode) {
            await store.refreshIfNeeded()
        }
    }
}

/// 嵌入已有 NavigationStack 的黄金课堂列表视图（供弹窗内跳转使用）。
private struct GoldKnowledgeHubContentView: View {
    var store: GoldKnowledgeStore = .shared
    @State private var query = ""
    @State private var selectedCategory: GoldKnowledgeCategory? = nil

    private var filteredArticles: [GoldKnowledgeArticle] {
        GoldKnowledgeCatalog.filter(articles: store.articles, category: selectedCategory, query: query)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                HStack(spacing: 8) {
                    Image(systemName: "magnifyingglass")
                        .font(.body)
                        .foregroundStyle(GoldTheme.textSecondary)
                    TextField(L10n.tr("搜索指标或关键词，如 CFTC、MACD、沪伦价差…"), text: $query)
                        .font(.body)
                        .foregroundStyle(GoldTheme.text)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    if !query.isEmpty {
                        Button { query = "" } label: {
                            Image(systemName: "xmark.circle.fill")
                                .font(.body)
                                .foregroundStyle(GoldTheme.textSecondary)
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 11)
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

                LazyVStack(spacing: 12) {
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
            GoldKnowledgeArticleDetailView(article: item, store: store)
        }
        .task(id: AppLanguageStore.shared.resolvedLanguageCode) {
            await store.refreshIfNeeded()
        }
    }

    private func chip(_ title: String, _ isSelected: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(isSelected ? GoldTheme.onGold : GoldTheme.textSecondary)
                .padding(.horizontal, 14)
                .padding(.vertical, 7)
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
        VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: 10) {
                Label(article.whatTitle, systemImage: article.systemImage)
                    .font(.headline)
                    .foregroundStyle(GoldTheme.gold)

                SumlyMarkdownView(article.whatItIs, bodyFont: .callout, textColor: GoldTheme.text, lineSpacing: 5)
            }
            .goldCard(padding: 16)

            VStack(alignment: .leading, spacing: 10) {
                HStack(spacing: 8) {
                    Label(article.exampleTitle, systemImage: "lightbulb.fill")
                        .font(.headline)
                        .foregroundStyle(GoldTheme.gold)
                    Spacer(minLength: 4)
                    if let badge = article.exampleBadge {
                        Text(badge)
                            .font(.caption.weight(.semibold))
                            .monospacedDigit()
                            .foregroundStyle(GoldTheme.goldSoft)
                            .padding(.horizontal, 9)
                            .padding(.vertical, 4)
                            .background(GoldTheme.gold.opacity(0.12), in: GoldTheme.capsuleShape)
                    }
                }

                SumlyMarkdownView(dynamicExample ?? article.defaultExample, bodyFont: .callout, textColor: GoldTheme.text, lineSpacing: 5)
                    .padding(12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(GoldTheme.calendarCell, in: GoldTheme.subCardShape)
            }
            .goldCard(padding: 16)

            if !article.points.isEmpty {
                VStack(alignment: .leading, spacing: 12) {
                    if let title = article.pointsTitle {
                        Label(title, systemImage: "list.bullet.rectangle")
                            .font(.headline)
                            .foregroundStyle(GoldTheme.gold)
                    }
                    ForEach(article.points) { point in
                        HStack(alignment: .top, spacing: 10) {
                            Circle()
                                .fill(point.color)
                                .frame(width: 8, height: 8)
                                .padding(.top, 6)
                            VStack(alignment: .leading, spacing: 4) {
                                Text(point.title)
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(GoldTheme.text)
                                SumlyMarkdownView(point.detail, bodyFont: .callout, textColor: GoldTheme.textSecondary, lineSpacing: 5, blockSpacing: 7)
                            }
                        }
                    }
                }
                .goldCard(padding: 16)
            }

            if !article.bands.isEmpty {
                VStack(alignment: .leading, spacing: 12) {
                    if let title = article.bandsTitle {
                        Label(title, systemImage: "gauge.with.dots.needle.67percent")
                            .font(.headline)
                            .foregroundStyle(GoldTheme.gold)
                    }
                    if let intro = article.bandsIntro {
                        SumlyMarkdownView(intro, bodyFont: .callout, textColor: GoldTheme.text, lineSpacing: 5)
                    }
                    VStack(alignment: .leading, spacing: 8) {
                        ForEach(article.bands) { band in
                            let isCurrent = currentBandID == band.id
                            HStack(alignment: .top, spacing: 10) {
                                Text(band.range)
                                    .font(.footnote.weight(.semibold))
                                    .monospacedDigit()
                                    .foregroundStyle(band.color)
                                    .frame(minWidth: 64, alignment: .leading)
                                    .padding(.top, 2)

                                VStack(alignment: .leading, spacing: 4) {
                                    HStack(spacing: 6) {
                                        Text(band.title)
                                            .font(.subheadline.weight(.semibold))
                                            .foregroundStyle(band.color)
                                        if isCurrent {
                                            Text(L10n.tr("当前"))
                                                .font(.caption.weight(.semibold))
                                                .foregroundStyle(GoldTheme.background)
                                                .padding(.horizontal, 7)
                                                .padding(.vertical, 2)
                                                .background(band.color, in: GoldTheme.capsuleShape)
                                        }
                                    }
                                    if !band.note.isEmpty {
                                        SumlyMarkdownView(band.note, bodyFont: .subheadline, textColor: GoldTheme.textSecondary, lineSpacing: 4, blockSpacing: 6)
                                    }
                                }
                            }
                            .padding(.vertical, 8)
                            .padding(.horizontal, 10)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(
                                isCurrent ? band.color.opacity(0.10) : GoldTheme.calendarCell.opacity(0.65),
                                in: GoldTheme.badgeShape
                            )
                        }
                    }
                }
                .goldCard(padding: 16)
            }

            HStack(alignment: .top, spacing: 6) {
                Image(systemName: "info.circle")
                    .font(.caption)
                    .foregroundStyle(GoldTheme.textSecondary)
                    .padding(.top, 2)
                Text(resolvedDisclaimer)
                    .font(.caption)
                    .foregroundStyle(GoldTheme.textSecondary)
                    .lineSpacing(4)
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
