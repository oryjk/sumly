import SwiftUI

// MARK: - 文档模型

/// 轻量 Markdown 块级元素（仅覆盖黄金课堂所需子集，零第三方依赖）。
enum SumlyMarkdownBlock: Equatable, Sendable {
    case heading(level: Int, text: String)
    /// 段落内的单个换行保留为换行，适配中文短句分行排版。
    case paragraph(String)
    case bulletList([String])
    case orderedList([SumlyMarkdownOrderedItem])
    case blockquote([SumlyMarkdownBlock])
    case table(SumlyMarkdownTable)
    case thematicBreak
}

struct SumlyMarkdownOrderedItem: Equatable, Sendable {
    let number: String
    let text: String
}

struct SumlyMarkdownTable: Equatable, Sendable {
    let headers: [String]
    let rows: [[String]]
}

/// 行内元素：加粗、斜体、行内等宽、安全链接（非 http/https 链接的 `url` 为 `nil`，仅显示文字）。
indirect enum SumlyMarkdownInline: Equatable, Sendable {
    case text(String)
    case strong([SumlyMarkdownInline])
    case emphasis([SumlyMarkdownInline])
    case code(String)
    case link(label: [SumlyMarkdownInline], url: URL?)
}

// MARK: - 纯解析器

/// 纯函数 Markdown 解析器：块级按行扫描、行内按字符扫描；未闭合的定界符按原文输出，绝不抛错。
enum SumlyMarkdownParser {
    // MARK: 块级

    static func blocks(_ raw: String) -> [SumlyMarkdownBlock] {
        let normalized = raw.replacingOccurrences(of: "\r\n", with: "\n").replacingOccurrences(of: "\r", with: "\n")
        let lines = normalized.components(separatedBy: "\n")
        var result: [SumlyMarkdownBlock] = []
        var paragraph: [String] = []
        var index = 0

        func flushParagraph() {
            guard !paragraph.isEmpty else { return }
            result.append(.paragraph(paragraph.joined(separator: "\n")))
            paragraph = []
        }

        while index < lines.count {
            let line = lines[index]
            let trimmed = line.trimmingCharacters(in: .whitespaces)

            if trimmed.isEmpty {
                flushParagraph()
                index += 1
                continue
            }
            if let heading = parseHeading(trimmed) {
                flushParagraph()
                result.append(.heading(level: heading.level, text: heading.text))
                index += 1
                continue
            }
            if isThematicBreak(trimmed) {
                flushParagraph()
                result.append(.thematicBreak)
                index += 1
                continue
            }
            if trimmed.hasPrefix(">") {
                flushParagraph()
                var quoted: [String] = []
                while index < lines.count {
                    let candidate = lines[index].trimmingCharacters(in: .whitespaces)
                    guard candidate.hasPrefix(">") else { break }
                    var content = Substring(candidate.dropFirst())
                    if content.first == " " { content = content.dropFirst() }
                    quoted.append(String(content))
                    index += 1
                }
                let nested = blocks(quoted.joined(separator: "\n"))
                if !nested.isEmpty { result.append(.blockquote(nested)) }
                continue
            }
            if trimmed.contains("|"), index + 1 < lines.count, isTableSeparator(lines[index + 1]) {
                flushParagraph()
                let headers = splitTableRow(trimmed)
                var rows: [[String]] = []
                index += 2
                while index < lines.count {
                    let candidate = lines[index].trimmingCharacters(in: .whitespaces)
                    guard !candidate.isEmpty, candidate.contains("|") else { break }
                    rows.append(pad(splitTableRow(candidate), to: headers.count))
                    index += 1
                }
                result.append(.table(SumlyMarkdownTable(headers: headers, rows: rows)))
                continue
            }
            if bulletItem(trimmed) != nil {
                flushParagraph()
                var items: [String] = []
                while index < lines.count {
                    let candidate = lines[index].trimmingCharacters(in: .whitespaces)
                    if let item = bulletItem(candidate) {
                        items.append(item)
                        index += 1
                    } else if candidate.isEmpty {
                        // 列表项之间允许空行（松散列表），其后若仍是列表项则继续。
                        guard let next = nextNonEmptyLine(lines, after: index), bulletItem(next) != nil else { break }
                        index += 1
                    } else if isContinuation(lines[index]), !items.isEmpty {
                        items[items.count - 1] += "\n" + candidate
                        index += 1
                    } else {
                        break
                    }
                }
                result.append(.bulletList(items))
                continue
            }
            if orderedItem(trimmed) != nil {
                flushParagraph()
                var items: [SumlyMarkdownOrderedItem] = []
                while index < lines.count {
                    let candidate = lines[index].trimmingCharacters(in: .whitespaces)
                    if let item = orderedItem(candidate) {
                        items.append(item)
                        index += 1
                    } else if candidate.isEmpty {
                        guard let next = nextNonEmptyLine(lines, after: index), orderedItem(next) != nil else { break }
                        index += 1
                    } else if isContinuation(lines[index]), !items.isEmpty {
                        let last = items[items.count - 1]
                        items[items.count - 1] = SumlyMarkdownOrderedItem(number: last.number, text: last.text + "\n" + candidate)
                        index += 1
                    } else {
                        break
                    }
                }
                result.append(.orderedList(items))
                continue
            }
            paragraph.append(trimmed)
            index += 1
        }
        flushParagraph()
        return result
    }

    private static func nextNonEmptyLine(_ lines: [String], after index: Int) -> String? {
        var cursor = index + 1
        while cursor < lines.count {
            let trimmed = lines[cursor].trimmingCharacters(in: .whitespaces)
            if !trimmed.isEmpty { return trimmed }
            cursor += 1
        }
        return nil
    }

    /// 缩进 2 个空格（或 Tab）以上的非列表行视为上一列表项的续行。
    private static func isContinuation(_ line: String) -> Bool {
        line.hasPrefix("  ") || line.hasPrefix("\t")
    }

    static func parseHeading(_ trimmed: String) -> (level: Int, text: String)? {
        let hashes = trimmed.prefix { $0 == "#" }.count
        guard (1...6).contains(hashes) else { return nil }
        let rest = trimmed.dropFirst(hashes)
        guard rest.first == " " else { return nil }
        var text = rest.trimmingCharacters(in: .whitespaces)
        while text.hasSuffix("#") { text.removeLast() }
        text = text.trimmingCharacters(in: .whitespaces)
        return text.isEmpty ? nil : (hashes, text)
    }

    static func isThematicBreak(_ trimmed: String) -> Bool {
        let compact = trimmed.filter { $0 != " " }
        guard compact.count >= 3, let marker = compact.first, "-*_".contains(marker) else { return false }
        return compact.allSatisfy { $0 == marker }
    }

    /// `-` / `*` / `+` 后需跟空格；`•` 后空格可选。
    static func bulletItem(_ trimmed: String) -> String? {
        guard let first = trimmed.first else { return nil }
        if first == "•" {
            let text = trimmed.dropFirst().trimmingCharacters(in: .whitespaces)
            return text.isEmpty ? nil : text
        }
        guard "-*+".contains(first) else { return nil }
        let rest = trimmed.dropFirst()
        guard rest.first == " " else { return nil }
        let text = rest.trimmingCharacters(in: .whitespaces)
        return text.isEmpty ? nil : text
    }

    /// `1.` / `1)` 有序项；圆圈数字 `①`–`⑳` 也规范为普通序号，避免正文出现圆圈图标。
    static func orderedItem(_ trimmed: String) -> SumlyMarkdownOrderedItem? {
        if let first = trimmed.unicodeScalars.first, (0x2460...0x2473).contains(first.value) {
            let text = String(trimmed.unicodeScalars.dropFirst()).trimmingCharacters(in: .whitespaces)
            guard !text.isEmpty else { return nil }
            return SumlyMarkdownOrderedItem(number: String(first.value - 0x2460 + 1), text: text)
        }
        let digits = trimmed.prefix { $0.isASCII && $0.isNumber }
        guard (1...3).contains(digits.count) else { return nil }
        let rest = trimmed.dropFirst(digits.count)
        guard let marker = rest.first, marker == "." || marker == ")" else { return nil }
        let afterMarker = rest.dropFirst()
        guard afterMarker.first == " " else { return nil }
        let text = afterMarker.trimmingCharacters(in: .whitespaces)
        return text.isEmpty ? nil : SumlyMarkdownOrderedItem(number: String(digits), text: text)
    }

    static func isTableSeparator(_ line: String) -> Bool {
        let trimmed = line.trimmingCharacters(in: .whitespaces)
        guard trimmed.contains("|") || trimmed.contains("-") else { return false }
        let cells = splitTableRow(trimmed)
        guard !cells.isEmpty else { return false }
        return cells.allSatisfy { cell in
            var core = Substring(cell)
            if core.hasPrefix(":") { core = core.dropFirst() }
            if core.hasSuffix(":") { core = core.dropLast() }
            return !core.isEmpty && core.allSatisfy { $0 == "-" }
        }
    }

    static func splitTableRow(_ line: String) -> [String] {
        var content = Substring(line.trimmingCharacters(in: .whitespaces))
        if content.hasPrefix("|") { content = content.dropFirst() }
        if content.hasSuffix("|"), !content.hasSuffix("\\|") { content = content.dropLast() }
        var cells: [String] = []
        var current = ""
        var escaped = false
        for ch in content {
            if escaped {
                current.append(ch)
                escaped = false
            } else if ch == "\\" {
                escaped = true
            } else if ch == "|" {
                cells.append(current.trimmingCharacters(in: .whitespaces))
                current = ""
            } else {
                current.append(ch)
            }
        }
        if escaped { current.append("\\") }
        cells.append(current.trimmingCharacters(in: .whitespaces))
        return cells
    }

    private static func pad(_ row: [String], to count: Int) -> [String] {
        guard count > 0 else { return row }
        if row.count >= count { return Array(row.prefix(count)) }
        return row + Array(repeating: "", count: count - row.count)
    }

    // MARK: 行内

    static func inlines(_ raw: String) -> [SumlyMarkdownInline] {
        merge(parseInlines(Array(raw)))
    }

    private static func parseInlines(_ chars: [Character]) -> [SumlyMarkdownInline] {
        var nodes: [SumlyMarkdownInline] = []
        var buffer = ""
        var i = 0

        func flush() {
            guard !buffer.isEmpty else { return }
            nodes.append(.text(buffer))
            buffer = ""
        }

        while i < chars.count {
            let ch = chars[i]

            if ch == "\\", i + 1 < chars.count, "\\`*_[]()#+-.!|>~".contains(chars[i + 1]) {
                buffer.append(chars[i + 1])
                i += 2
                continue
            }

            if ch == "`" {
                var ticks = 0
                while i + ticks < chars.count, chars[i + ticks] == "`" { ticks += 1 }
                if let close = findRun(of: "`", length: ticks, in: chars, from: i + ticks) {
                    flush()
                    let code = String(chars[(i + ticks)..<close]).trimmingCharacters(in: .whitespaces)
                    nodes.append(.code(code))
                    i = close + ticks
                    continue
                }
                buffer.append(contentsOf: String(repeating: "`", count: ticks))
                i += ticks
                continue
            }

            if ch == "[", let link = parseLink(chars, from: i) {
                flush()
                nodes.append(.link(label: parseInlines(Array(link.label)), url: safeURL(link.url)))
                i = link.next
                continue
            }

            if (ch == "*" || ch == "_"), i + 1 < chars.count, chars[i + 1] == ch,
               i + 2 < chars.count, chars[i + 2] != " ",
               ch == "*" || isBoundary(chars, before: i),
               let close = findRun(of: ch, length: 2, in: chars, from: i + 2), close > i + 2 {
                flush()
                nodes.append(.strong(parseInlines(Array(chars[(i + 2)..<close]))))
                i = close + 2
                continue
            }

            if (ch == "*" || ch == "_"), i + 1 < chars.count, chars[i + 1] != ch, chars[i + 1] != " ",
               ch == "*" || isBoundary(chars, before: i),
               let close = findSingle(ch, in: chars, from: i + 1) {
                flush()
                nodes.append(.emphasis(parseInlines(Array(chars[(i + 1)..<close]))))
                i = close + 1
                continue
            }

            buffer.append(ch)
            i += 1
        }
        flush()
        return nodes
    }

    /// `_` 仅在词边界处作为定界符，避免 `foo_bar_baz` 被误判为斜体。
    private static func isBoundary(_ chars: [Character], before index: Int) -> Bool {
        index == 0 || !(chars[index - 1].isLetter || chars[index - 1].isNumber)
    }

    private static func findRun(of marker: Character, length: Int, in chars: [Character], from start: Int) -> Int? {
        guard length > 0, start <= chars.count - length else { return nil }
        var i = start
        while i <= chars.count - length {
            if (0..<length).allSatisfy({ chars[i + $0] == marker }) {
                // 定界符必须精确匹配长度（例如 `**` 不应匹配 `***` 的前两位以外的部分）。
                let after = i + length
                if marker == "`", after < chars.count, chars[after] == "`" {
                    var skip = after
                    while skip < chars.count, chars[skip] == "`" { skip += 1 }
                    i = skip
                    continue
                }
                return i
            }
            i += 1
        }
        return nil
    }

    private static func findSingle(_ marker: Character, in chars: [Character], from start: Int) -> Int? {
        var i = start
        while i < chars.count {
            if chars[i] == "\\" { i += 2; continue }
            if chars[i] == marker {
                let doubled = i + 1 < chars.count && chars[i + 1] == marker
                if doubled { i += 2; continue }
                if i > start, chars[i - 1] != " " { return i }
            }
            i += 1
        }
        return nil
    }

    private static func parseLink(_ chars: [Character], from start: Int) -> (label: String, url: String, next: Int)? {
        var depth = 0
        var i = start
        var labelEnd: Int?
        while i < chars.count {
            if chars[i] == "\\" { i += 2; continue }
            if chars[i] == "[" { depth += 1 }
            if chars[i] == "]" {
                depth -= 1
                if depth == 0 { labelEnd = i; break }
            }
            i += 1
        }
        guard let end = labelEnd, end + 1 < chars.count, chars[end + 1] == "(" else { return nil }
        var j = end + 2
        var parens = 1
        while j < chars.count {
            if chars[j] == "(" { parens += 1 }
            if chars[j] == ")" {
                parens -= 1
                if parens == 0 { break }
            }
            j += 1
        }
        guard j < chars.count else { return nil }
        let label = String(chars[(start + 1)..<end])
        let url = String(chars[(end + 2)..<j]).trimmingCharacters(in: .whitespaces)
        return (label, url, j + 1)
    }

    /// 仅放行带主机名的 `http` / `https` 链接。
    static func safeURL(_ raw: String) -> URL? {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.contains(" "), let url = URL(string: trimmed),
              let scheme = url.scheme?.lowercased(), scheme == "http" || scheme == "https",
              let host = url.host, !host.isEmpty else { return nil }
        return url
    }

    private static func merge(_ nodes: [SumlyMarkdownInline]) -> [SumlyMarkdownInline] {
        var merged: [SumlyMarkdownInline] = []
        for node in nodes {
            switch node {
            case .text(let value):
                if case .text(let previous)? = merged.last {
                    merged[merged.count - 1] = .text(previous + value)
                } else {
                    merged.append(node)
                }
            case .strong(let children):
                merged.append(.strong(merge(children)))
            case .emphasis(let children):
                merged.append(.emphasis(merge(children)))
            case .link(let label, let url):
                merged.append(.link(label: merge(label), url: url))
            case .code:
                merged.append(node)
            }
        }
        return merged
    }

    // MARK: 纯文本（搜索 / 无障碍）

    static func plainText(_ raw: String) -> String {
        blocks(raw).map(plainText(of:)).joined(separator: "\n")
    }

    private static func plainText(of block: SumlyMarkdownBlock) -> String {
        switch block {
        case .heading(_, let text), .paragraph(let text):
            return plainText(inlines(text))
        case .bulletList(let items):
            return items.map { plainText(inlines($0)) }.joined(separator: "\n")
        case .orderedList(let items):
            return items.map { $0.number + ". " + plainText(inlines($0.text)) }.joined(separator: "\n")
        case .blockquote(let nested):
            return nested.map(plainText(of:)).joined(separator: "\n")
        case .table(let table):
            return ([table.headers] + table.rows).map { $0.joined(separator: " ") }.joined(separator: "\n")
        case .thematicBreak:
            return ""
        }
    }

    static func plainText(_ nodes: [SumlyMarkdownInline]) -> String {
        nodes.map { node in
            switch node {
            case .text(let value), .code(let value): value
            case .strong(let children), .emphasis(let children): plainText(children)
            case .link(let label, _): plainText(label)
            }
        }.joined()
    }
}

// MARK: - 行内富文本渲染

/// 行内样式：普通文字继承外层 `.font` / `.foregroundStyle`，以保持 Dynamic Type；仅强调片段写入属性。
struct SumlyMarkdownInlineStyle {
    var bodyFont: Font
    var strongColor: Color
    var codeColor: Color
    var codeBackground: Color
    var linkColor: Color

    static func standard(bodyFont: Font) -> SumlyMarkdownInlineStyle {
        SumlyMarkdownInlineStyle(
            bodyFont: bodyFont,
            strongColor: GoldTheme.goldSoft,
            codeColor: GoldTheme.goldSoft,
            codeBackground: GoldTheme.gold.opacity(0.14),
            linkColor: GoldTheme.gold
        )
    }
}

enum SumlyMarkdownInlineRenderer {
    static func attributed(_ raw: String, style: SumlyMarkdownInlineStyle) -> AttributedString {
        attributed(SumlyMarkdownParser.inlines(raw), style: style, bold: false, italic: false)
    }

    static func attributed(_ nodes: [SumlyMarkdownInline], style: SumlyMarkdownInlineStyle,
                           bold: Bool, italic: Bool) -> AttributedString {
        var result = AttributedString()
        for node in nodes {
            switch node {
            case .text(let value):
                var segment = AttributedString(value)
                if bold || italic {
                    segment.swiftUI.font = font(style.bodyFont, bold: bold, italic: italic)
                }
                if bold { segment.swiftUI.foregroundColor = style.strongColor }
                result.append(segment)
            case .strong(let children):
                result.append(attributed(children, style: style, bold: true, italic: italic))
            case .emphasis(let children):
                result.append(attributed(children, style: style, bold: bold, italic: true))
            case .code(let value):
                var segment = AttributedString("\u{2009}" + value + "\u{2009}")
                segment.swiftUI.font = font(style.bodyFont.monospacedDigit(), bold: bold, italic: false).monospaced()
                segment.swiftUI.foregroundColor = style.codeColor
                segment.swiftUI.backgroundColor = style.codeBackground
                result.append(segment)
            case .link(let label, let url):
                var segment = attributed(label, style: style, bold: bold, italic: italic)
                if let url {
                    segment.link = url
                    segment.swiftUI.foregroundColor = style.linkColor
                    segment.swiftUI.underlineStyle = .single
                }
                result.append(segment)
            }
        }
        return result
    }

    private static func font(_ base: Font, bold: Bool, italic: Bool) -> Font {
        var font = base
        if bold { font = font.bold() }
        if italic { font = font.italic() }
        return font
    }
}

// MARK: - 视图

/// 记金专属轻量 Markdown 渲染组件：段落 / 标题 / 列表（悬挂缩进）/ 引用块 / 简易表格 + 加粗、斜体、行内等宽、安全链接。
struct SumlyMarkdownView: View {
    private let blocks: [SumlyMarkdownBlock]
    private let configuration: SumlyMarkdownConfiguration

    init(
        _ markdown: String,
        bodyFont: Font = .callout,
        textColor: Color = GoldTheme.text,
        lineSpacing: CGFloat = 5,
        blockSpacing: CGFloat = 9
    ) {
        self.blocks = SumlyMarkdownParser.blocks(markdown)
        self.configuration = SumlyMarkdownConfiguration(
            bodyFont: bodyFont,
            textColor: textColor,
            lineSpacing: lineSpacing,
            blockSpacing: blockSpacing
        )
    }

    var body: some View {
        VStack(alignment: .leading, spacing: configuration.blockSpacing) {
            ForEach(blocks.indices, id: \.self) { index in
                SumlyMarkdownTopBlockView(block: blocks[index], configuration: configuration)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct SumlyMarkdownConfiguration {
    let bodyFont: Font
    let textColor: Color
    let lineSpacing: CGFloat
    let blockSpacing: CGFloat

    var inlineStyle: SumlyMarkdownInlineStyle { .standard(bodyFont: bodyFont) }
}

/// 顶层块：引用块单独处理，其余交给叶子块视图（避免视图类型自递归）。
private struct SumlyMarkdownTopBlockView: View {
    let block: SumlyMarkdownBlock
    let configuration: SumlyMarkdownConfiguration

    var body: some View {
        if case .blockquote(let nested) = block {
            SumlyMarkdownQuoteView(blocks: nested, configuration: configuration)
        } else {
            SumlyMarkdownLeafBlockView(block: block, configuration: configuration)
        }
    }
}

private struct SumlyMarkdownLeafBlockView: View {
    let block: SumlyMarkdownBlock
    let configuration: SumlyMarkdownConfiguration

    var body: some View {
        switch block {
        case .heading(let level, let text):
            SumlyMarkdownHeadingView(level: level, text: text, configuration: configuration)
        case .paragraph(let text):
            SumlyMarkdownParagraphView(text: text, configuration: configuration)
        case .bulletList(let items):
            SumlyMarkdownListView(markers: items.map { _ in "•" }, items: items, ordered: false, configuration: configuration)
        case .orderedList(let items):
            SumlyMarkdownListView(markers: items.map { $0.number + "." }, items: items.map(\.text), ordered: true, configuration: configuration)
        case .blockquote(let nested):
            // 嵌套引用降级为纯文本段落。
            SumlyMarkdownParagraphView(
                text: nested.map { SumlyMarkdownParser.plainText(blockText($0)) }.joined(separator: "\n"),
                configuration: configuration
            )
        case .table(let table):
            SumlyMarkdownTableView(table: table, configuration: configuration)
        case .thematicBreak:
            Rectangle()
                .fill(GoldTheme.cardStroke)
                .frame(height: 1)
                .padding(.vertical, 2)
        }
    }

    private func blockText(_ block: SumlyMarkdownBlock) -> String {
        switch block {
        case .heading(_, let text), .paragraph(let text): text
        case .bulletList(let items): items.joined(separator: "\n")
        case .orderedList(let items): items.map(\.text).joined(separator: "\n")
        case .blockquote(let nested): nested.map(blockText).joined(separator: "\n")
        case .table(let table): table.rows.map { $0.joined(separator: " ") }.joined(separator: "\n")
        case .thematicBreak: ""
        }
    }
}

private struct SumlyMarkdownParagraphView: View {
    let text: String
    let configuration: SumlyMarkdownConfiguration

    var body: some View {
        Text(SumlyMarkdownInlineRenderer.attributed(text, style: configuration.inlineStyle))
            .font(configuration.bodyFont)
            .foregroundStyle(configuration.textColor)
            .lineSpacing(configuration.lineSpacing)
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

private struct SumlyMarkdownHeadingView: View {
    let level: Int
    let text: String
    let configuration: SumlyMarkdownConfiguration

    private var font: Font {
        switch level {
        case 1: .title3.weight(.bold)
        case 2: .headline
        default: .subheadline.weight(.semibold)
        }
    }

    var body: some View {
        Text(SumlyMarkdownInlineRenderer.attributed(text, style: .standard(bodyFont: font)))
            .font(font)
            .foregroundStyle(GoldTheme.text)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.top, level <= 2 ? 2 : 0)
            .accessibilityAddTraits(.isHeader)
    }
}

private struct SumlyMarkdownListView: View {
    let markers: [String]
    let items: [String]
    let ordered: Bool
    let configuration: SumlyMarkdownConfiguration

    var body: some View {
        VStack(alignment: .leading, spacing: max(4, configuration.blockSpacing - 3)) {
            ForEach(items.indices, id: \.self) { index in
                SumlyMarkdownListRow(
                    marker: markers[index],
                    text: items[index],
                    ordered: ordered,
                    configuration: configuration
                )
            }
        }
    }
}

private struct SumlyMarkdownListRow: View {
    let marker: String
    let text: String
    let ordered: Bool
    let configuration: SumlyMarkdownConfiguration
    @ScaledMetric(relativeTo: .callout) private var markerWidth: CGFloat = 18

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text(marker)
                .font(ordered ? configuration.bodyFont.weight(.semibold).monospacedDigit() : configuration.bodyFont.weight(.bold))
                .foregroundStyle(GoldTheme.goldSoft)
                .frame(minWidth: markerWidth, alignment: ordered ? .trailing : .center)
                .accessibilityHidden(!ordered)
            Text(SumlyMarkdownInlineRenderer.attributed(text, style: configuration.inlineStyle))
                .font(configuration.bodyFont)
                .foregroundStyle(configuration.textColor)
                .lineSpacing(configuration.lineSpacing)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

private struct SumlyMarkdownQuoteView: View {
    let blocks: [SumlyMarkdownBlock]
    let configuration: SumlyMarkdownConfiguration

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            RoundedRectangle(cornerRadius: 1.5, style: .continuous)
                .fill(GoldTheme.gold)
                .frame(width: 3)
            VStack(alignment: .leading, spacing: max(4, configuration.blockSpacing - 3)) {
                ForEach(blocks.indices, id: \.self) { index in
                    SumlyMarkdownLeafBlockView(block: blocks[index], configuration: configuration)
                }
            }
        }
        .fixedSize(horizontal: false, vertical: true)
        .padding(.vertical, 9)
        .padding(.leading, 9)
        .padding(.trailing, 11)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(GoldTheme.gold.opacity(0.08), in: GoldTheme.badgeShape)
    }
}

private struct SumlyMarkdownTableView: View {
    let table: SumlyMarkdownTable
    let configuration: SumlyMarkdownConfiguration

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            Grid(alignment: .leading, horizontalSpacing: 14, verticalSpacing: 7) {
                GridRow {
                    ForEach(table.headers.indices, id: \.self) { column in
                        SumlyMarkdownTableCell(text: table.headers[column], header: true)
                    }
                }
                Rectangle()
                    .fill(GoldTheme.cardStroke)
                    .frame(height: 1)
                    .gridCellUnsizedAxes(.horizontal)
                ForEach(table.rows.indices, id: \.self) { row in
                    GridRow {
                        ForEach(table.rows[row].indices, id: \.self) { column in
                            SumlyMarkdownTableCell(text: table.rows[row][column], header: false)
                        }
                    }
                }
            }
            .padding(10)
        }
        .background(GoldTheme.calendarCell.opacity(0.65), in: GoldTheme.badgeShape)
    }
}

private struct SumlyMarkdownTableCell: View {
    let text: String
    let header: Bool

    var body: some View {
        Text(SumlyMarkdownInlineRenderer.attributed(text, style: .standard(bodyFont: header ? .footnote.weight(.semibold) : .footnote)))
            .font(header ? .footnote.weight(.semibold) : .footnote)
            .monospacedDigit()
            .foregroundStyle(header ? GoldTheme.goldSoft : GoldTheme.text)
            .fixedSize(horizontal: false, vertical: true)
    }
}
