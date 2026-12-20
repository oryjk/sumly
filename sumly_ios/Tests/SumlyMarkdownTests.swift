import Foundation
import Testing
@testable import Sumly

@Suite("SumlyMarkdownParser")
struct SumlyMarkdownTests {
    @Test func paragraphsSplitOnBlankLinesAndKeepSoftLineBreaks() {
        let blocks = SumlyMarkdownParser.blocks("第一段第一句。\n第一段第二句。\n\n\n第二段。\r\n\r\n第三段。")
        #expect(blocks == [
            .paragraph("第一段第一句。\n第一段第二句。"),
            .paragraph("第二段。"),
            .paragraph("第三段。"),
        ])
        #expect(SumlyMarkdownParser.blocks("   \n\n").isEmpty)
    }

    @Test func headingsListsAndLooseListItems() {
        let markdown = """
        ## 三条判断规则
        举例：
        - **A 段**：箱体震荡
        * B 段：单边偏强

        • C 段：过渡
        1. ADX 14
        2) 效率比

        10. 破箱即失效
        收尾段落
        """
        let blocks = SumlyMarkdownParser.blocks(markdown)
        #expect(blocks == [
            .heading(level: 2, text: "三条判断规则"),
            .paragraph("举例："),
            .bulletList(["**A 段**：箱体震荡", "B 段：单边偏强", "C 段：过渡"]),
            .orderedList([
                SumlyMarkdownOrderedItem(number: "1", text: "ADX 14"),
                SumlyMarkdownOrderedItem(number: "2", text: "效率比"),
                SumlyMarkdownOrderedItem(number: "10", text: "破箱即失效"),
            ]),
            .paragraph("收尾段落"),
        ])
    }

    @Test func listContinuationLinesAndNonListLookalikes() {
        let blocks = SumlyMarkdownParser.blocks("- 第一项\n  续行说明\n- 第二项\n\n**加粗开头**不是列表\n-5% 不是列表\n#标签 不是标题\n2026.12 不是序号")
        #expect(blocks == [
            .bulletList(["第一项\n续行说明", "第二项"]),
            .paragraph("**加粗开头**不是列表\n-5% 不是列表\n#标签 不是标题\n2026.12 不是序号"),
        ])
    }

    @Test func circledDigitsBecomePlainOrderedNumbers() {
        let blocks = SumlyMarkdownParser.blocks("两把尺子：\n① ADX 14：趋势强度\n②20 日效率比")
        #expect(blocks == [
            .paragraph("两把尺子："),
            .orderedList([
                SumlyMarkdownOrderedItem(number: "1", text: "ADX 14：趋势强度"),
                SumlyMarkdownOrderedItem(number: "2", text: "20 日效率比"),
            ]),
        ])
    }

    @Test func blockquoteCollectsNestedBlocks() {
        let blocks = SumlyMarkdownParser.blocks("> 重要提示：\n> - 第一条\n>\n> 结论段落\n正文")
        #expect(blocks == [
            .blockquote([.paragraph("重要提示："), .bulletList(["第一条"]), .paragraph("结论段落")]),
            .paragraph("正文"),
        ])
    }

    @Test func simpleTablesWithAlignmentRowAndPadding() {
        let blocks = SumlyMarkdownParser.blocks("| 形态 | ADX | 效率比 |\n|:---|---:|:---:|\n| 箱体震荡 | < 20 | < 30% |\n| 单边 | ≥ 25 |\n\n表后段落")
        #expect(blocks == [
            .table(SumlyMarkdownTable(headers: ["形态", "ADX", "效率比"], rows: [["箱体震荡", "< 20", "< 30%"], ["单边", "≥ 25", ""]])),
            .paragraph("表后段落"),
        ])
        #expect(SumlyMarkdownParser.blocks("a | b\n不是分隔行") == [.paragraph("a | b\n不是分隔行")])
        #expect(SumlyMarkdownParser.blocks("---") == [.thematicBreak])
    }

    @Test func inlineStrongEmphasisCodeAndEscapes() {
        #expect(SumlyMarkdownParser.inlines("效率比 **13%**、ADX `16`，*仅供参考*") == [
            .text("效率比 "), .strong([.text("13%")]), .text("、ADX "), .code("16"), .text("，"), .emphasis([.text("仅供参考")]),
        ])
        #expect(SumlyMarkdownParser.inlines("**外层 *内层* 加粗**") == [
            .strong([.text("外层 "), .emphasis([.text("内层")]), .text(" 加粗")]),
        ])
        #expect(SumlyMarkdownParser.inlines("2 * 3 * 4 与 \\*转义\\* 与 snake_case_name") == [
            .text("2 * 3 * 4 与 *转义* 与 snake_case_name"),
        ])
        // 未闭合的定界符按原文输出。
        #expect(SumlyMarkdownParser.inlines("**未闭合 与 `未闭合") == [.text("**未闭合 与 `未闭合")])
    }

    @Test func linksOnlyAllowHTTPAndHTTPS() throws {
        let nodes = SumlyMarkdownParser.inlines("见 [CFTC](https://www.cftc.gov/dea) 与 [危险](javascript:alert(1)) 与 [本地](file:///etc/passwd)")
        #expect(nodes.count == 6)
        guard case .link(let label, let url) = nodes[1] else { Issue.record("expected link"); return }
        #expect(label == [.text("CFTC")])
        #expect(url == URL(string: "https://www.cftc.gov/dea"))
        guard case .link(_, let unsafe) = nodes[3], case .link(_, let local) = nodes[5] else { Issue.record("expected links"); return }
        #expect(unsafe == nil && local == nil)
        #expect(SumlyMarkdownParser.safeURL("http://example.com") != nil)
        #expect(SumlyMarkdownParser.safeURL("https://") == nil)
        #expect(SumlyMarkdownParser.safeURL("mailto:a@b.c") == nil)
        #expect(SumlyMarkdownParser.plainText("见 [CFTC](https://www.cftc.gov) **加粗**") == "见 CFTC 加粗")
    }

    @Test func attributedRendererMarksLinksAndKeepsPlainText() {
        let style = SumlyMarkdownInlineStyle.standard(bodyFont: .callout)
        let attributed = SumlyMarkdownInlineRenderer.attributed("**涨** 与 [官网](https://example.com) 与 [坏](ftp://x.y)", style: style)
        #expect(String(attributed.characters) == "涨 与 官网 与 坏")
        let links = attributed.runs.compactMap { $0.link }
        #expect(links == [URL(string: "https://example.com")!])
    }

    @Test func legacyCatalogTextConvertsToMarkdownWithoutCircledDigits() {
        let legacy = "两把尺子：\n① ADX 14：趋势强度；\n② 效率比：净位移 ÷ 总路程。\n两者都偏低时识别为箱体。\n• 横盘收口\n• 急涨开口"
        let markdown = GoldKnowledgeCatalog.markdown(fromLegacy: legacy)
        #expect(markdown == "两把尺子：\n\n1. ADX 14：趋势强度；\n2. 效率比：净位移 ÷ 总路程。\n\n两者都偏低时识别为箱体。\n\n- 横盘收口\n- 急涨开口")
        let blocks = SumlyMarkdownParser.blocks(markdown)
        #expect(blocks.count == 4)
        #expect(blocks[1] == .orderedList([
            SumlyMarkdownOrderedItem(number: "1", text: "ADX 14：趋势强度；"),
            SumlyMarkdownOrderedItem(number: "2", text: "效率比：净位移 ÷ 总路程。"),
        ]))
        #expect(blocks[3] == .bulletList(["横盘收口", "急涨开口"]))
    }
}
