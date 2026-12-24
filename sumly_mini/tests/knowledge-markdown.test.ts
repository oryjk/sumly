import { describe, expect, it } from "bun:test";
import { BUILT_IN_KNOWLEDGE_ARTICLES } from "../src/utils/knowledge/fallback";
import {
  markdownToPlainText,
  parseInlineMarkdown,
  parseMarkdown,
} from "../src/utils/knowledge/markdown";

describe("markdown 行内解析", () => {
  it("解析加粗与行内代码并保持顺序", () => {
    expect(parseInlineMarkdown("公式为 `3000 × 7.20` 约等于 **694.46 元/克**。")).toEqual([
      { type: "text", text: "公式为 " },
      { type: "code", text: "3000 × 7.20" },
      { type: "text", text: " 约等于 " },
      { type: "strong", text: "694.46 元/克" },
      { type: "text", text: "。" },
    ]);
  });

  it("未闭合定界符按原文保留且不抛错", () => {
    expect(parseInlineMarkdown("未闭合 **加粗 与 `代码")).toEqual([
      { type: "text", text: "未闭合 **加粗 与 `代码" },
    ]);
  });

  it("支持反斜杠转义与下划线词边界保护", () => {
    expect(parseInlineMarkdown("变量 foo_bar_baz 和 \\*原样\\*")).toEqual([
      { type: "text", text: "变量 foo_bar_baz 和 *原样*" },
    ]);
  });

  it("支持单星号斜体与加粗内嵌代码", () => {
    expect(parseInlineMarkdown("注意 *短期波动* 与 **公式 `2x`**")).toEqual([
      { type: "text", text: "注意 " },
      { type: "emphasis", text: "短期波动" },
      { type: "text", text: " 与 " },
      { type: "strong", text: "公式 " },
      { type: "code", text: "2x" },
    ]);
  });
});

describe("markdown 块级解析", () => {
  it("解析标题、段落、无序列表、有序列表、引用块与分割线", () => {
    const raw = [
      "## 核心概念",
      "### 二级说明 ###",
      "",
      "第一行",
      "第二行",
      "",
      "- **要点一**：内容 `A`",
      "* 要点二",
      "",
      "1. 第一步",
      "2. 第二步",
      "",
      "> 引用提示：**谨慎追高**",
      "> - 附注项",
      "",
      "---",
    ].join("\n");

    const blocks = parseMarkdown(raw);
    expect(blocks).toEqual([
      { type: "heading", level: 2, text: "核心概念", spans: [{ type: "text", text: "核心概念" }] },
      { type: "heading", level: 3, text: "二级说明", spans: [{ type: "text", text: "二级说明" }] },
      {
        type: "paragraph",
        text: "第一行\n第二行",
        spans: [{ type: "text", text: "第一行\n第二行" }],
      },
      {
        type: "bullet_list",
        items: [
          [
            { type: "strong", text: "要点一" },
            { type: "text", text: "：内容 " },
            { type: "code", text: "A" },
          ],
          [{ type: "text", text: "要点二" }],
        ],
      },
      {
        type: "ordered_list",
        items: [
          { number: "1", spans: [{ type: "text", text: "第一步" }] },
          { number: "2", spans: [{ type: "text", text: "第二步" }] },
        ],
      },
      {
        type: "blockquote",
        blocks: [
          {
            type: "paragraph",
            text: "引用提示：**谨慎追高**",
            spans: [
              { type: "text", text: "引用提示：" },
              { type: "strong", text: "谨慎追高" },
            ],
          },
          {
            type: "bullet_list",
            items: [[{ type: "text", text: "附注项" }]],
          },
        ],
      },
      { type: "thematic_break" },
    ]);
  });

  it("兼容旧式圆点与圆圈序号并支持列表续行", () => {
    const blocks = parseMarkdown("• 首项\n  续行内容\n\n① 步骤甲\n② 步骤乙");
    expect(blocks).toEqual([
      {
        type: "bullet_list",
        items: [[{ type: "text", text: "首项\n续行内容" }]],
      },
      {
        type: "ordered_list",
        items: [
          { number: "1", spans: [{ type: "text", text: "步骤甲" }] },
          { number: "2", spans: [{ type: "text", text: "步骤乙" }] },
        ],
      },
    ]);
  });

  it("提取纯文本会去除 Markdown 标记", () => {
    const plain = markdownToPlainText("## 标题\n\n含 **加粗** 与 `代码`\n\n> 引用");
    expect(plain).toBe("标题\n含 加粗 与 代码\n引用");
  });

  it("内置全部 13 篇文章均可无错解析出非空块", () => {
    for (const article of BUILT_IN_KNOWLEDGE_ARTICLES) {
      expect(parseMarkdown(article.what_it_is_md).length).toBeGreaterThan(0);
      expect(parseMarkdown(article.default_example_md).length).toBeGreaterThan(0);
      for (const point of article.points) {
        expect(parseMarkdown(point.detail_md).length).toBeGreaterThan(0);
      }
      for (const band of article.bands) {
        expect(parseMarkdown(band.note_md).length).toBeGreaterThan(0);
      }
    }
  });
});
