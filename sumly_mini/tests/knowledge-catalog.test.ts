import { describe, expect, it } from "bun:test";
import {
  KNOWLEDGE_CATEGORY_OPTIONS,
  KNOWLEDGE_HOT_KEYWORDS,
  completeWithBuiltIn,
  decodeKnowledgeCatalog,
  filterKnowledgeArticles,
  knowledgeCategoryLabel,
  normalizeKnowledgeLang,
} from "../src/utils/knowledge/catalog";
import { BUILT_IN_KNOWLEDGE_ARTICLES, KNOWLEDGE_ARTICLE_IDS } from "../src/utils/knowledge/fallback";

const EXPECTED_IDS = [
  "cftc-cot",
  "shanghai-premium",
  "gold-units",
  "tech-ma",
  "tech-boll",
  "tech-macd",
  "tech-rsi",
  "tech-kdj",
  "market-regime",
  "real-yield-10y",
  "us-debt-fiscal",
  "gold-temperature",
  "true-breakeven",
];

describe("内置兜底目录", () => {
  it("完整覆盖 OpenAPI 全部 13 篇文章且顺序一致", () => {
    expect(BUILT_IN_KNOWLEDGE_ARTICLES.map((item) => item.id)).toEqual(EXPECTED_IDS);
    expect(Object.values(KNOWLEDGE_ARTICLE_IDS)).toEqual(EXPECTED_IDS);
  });

  it("分类选项包含全部与 5 个业务分类，且热搜词有效", () => {
    expect(KNOWLEDGE_CATEGORY_OPTIONS.map((item) => item.key)).toEqual([
      "all",
      "market",
      "technical",
      "macro",
      "positioning",
      "holdings",
    ]);
    expect(knowledgeCategoryLabel("market")).toBe("行情基础");
    expect(knowledgeCategoryLabel("positioning")).toBe("资金持仓");
    expect(knowledgeCategoryLabel("holdings")).toBe("持仓记账");
    expect(KNOWLEDGE_HOT_KEYWORDS.length).toBeGreaterThanOrEqual(6);
    for (const word of KNOWLEDGE_HOT_KEYWORDS) {
      expect(filterKnowledgeArticles(BUILT_IN_KNOWLEDGE_ARTICLES, { query: word }).length).toBeGreaterThan(0);
    }
  });
});

describe("宽容解码校验", () => {
  it("丢弃单条脏数据与重复 ID，不影响同批次合法文章", () => {
    const raw = {
      lang: "zh_CN",
      version: "2026-12-24.1",
      updated_at: "2026-12-24T00:00:00Z",
      articles: [
        null,
        { id: "", title: "空 ID" },
        { id: "bad-unknown", category: "alien", title: "未知分类", what_it_is_md: "x", default_example_md: "y" },
        {
          id: "cftc-cot",
          category: "unknown-fallback-to-builtin",
          title: "远端新版 CFTC",
          subtitle: "更新副标题",
          keywords: ["CFTC", "  ", 123],
          what_title: "概念",
          what_it_is_md: "新版 **CFTC** 正文",
          example_title: "举例",
          example_badge: "1 手 = 100 oz",
          default_example_md: "新版举例",
          points_title: "要点",
          points: [
            { id: "p1", accent: "weird-accent", title: "有效要点", detail_md: "细节" },
            { id: "p2", accent: "up", title: "", detail_md: "缺标题应丢弃" },
          ],
          bands_title: "分档",
          bands_intro_md: "分档说明",
          bands: [
            { id: "b1", range: "≥ 80%", title: "极度拥挤", note_md: "注意风险", tone: "unknown-tone" },
            { id: "", range: "0%", title: "无效档位", note_md: "丢弃", tone: "cool" },
          ],
        },
        {
          id: "cftc-cot",
          category: "positioning",
          title: "重复 ID 应被忽略",
          what_it_is_md: "dup",
          default_example_md: "dup",
        },
      ],
    };

    const decoded = decodeKnowledgeCatalog(raw);
    expect(decoded).not.toBeNull();
    expect(decoded?.lang).toBe("zh-Hans");
    expect(decoded?.version).toBe("2026-12-24.1");
    expect(decoded?.articles).toHaveLength(1);

    const article = decoded!.articles[0];
    expect(article.id).toBe("cftc-cot");
    expect(article.category).toBe("positioning");
    expect(article.title).toBe("远端新版 CFTC");
    expect(article.keywords).toEqual(["CFTC"]);
    expect(article.points).toEqual([
      { id: "p1", accent: "gold", title: "有效要点", detail_md: "细节" },
    ]);
    expect(article.bands).toEqual([
      { id: "b1", range: "≥ 80%", title: "极度拥挤", note_md: "注意风险", tone: "neutral" },
    ]);
  });

  it("全量脏数据或空数组返回 null", () => {
    expect(decodeKnowledgeCatalog(null)).toBeNull();
    expect(decodeKnowledgeCatalog({ articles: [] })).toBeNull();
    expect(decodeKnowledgeCatalog({ articles: [{ id: "only-id" }] })).toBeNull();
  });

  it("远端缺失词条自动用内置词条补齐在末尾", () => {
    const onlyOne = [BUILT_IN_KNOWLEDGE_ARTICLES[0]];
    const completed = completeWithBuiltIn(onlyOne);
    expect(completed).toHaveLength(13);
    expect(completed[0].id).toBe("cftc-cot");
    expect(completed.map((item) => item.id)).toEqual(EXPECTED_IDS);
  });

  it("语言代码归一化符合预期", () => {
    expect(normalizeKnowledgeLang(undefined)).toBe("zh-Hans");
    expect(normalizeKnowledgeLang("zh_CN")).toBe("zh-Hans");
    expect(normalizeKnowledgeLang("en-US")).toBe("en");
    expect(normalizeKnowledgeLang("ja-JP")).toBe("ja");
    expect(normalizeKnowledgeLang("de")).toBe("en");
  });
});

describe("分类与关键词搜索过滤", () => {
  it("支持按分类筛选与 all 全量返回", () => {
    const all = filterKnowledgeArticles(BUILT_IN_KNOWLEDGE_ARTICLES, { category: "all" });
    expect(all).toHaveLength(13);

    const macro = filterKnowledgeArticles(BUILT_IN_KNOWLEDGE_ARTICLES, { category: "macro" });
    expect(macro.map((a) => a.id)).toEqual(["real-yield-10y", "us-debt-fiscal", "gold-temperature"]);
  });

  it("支持英文大小写无关与多词空格交集搜索", () => {
    const cot = filterKnowledgeArticles(BUILT_IN_KNOWLEDGE_ARTICLES, { query: "cftc swap" });
    expect(cot.map((a) => a.id)).toEqual(["cftc-cot"]);

    const crowded = filterKnowledgeArticles(BUILT_IN_KNOWLEDGE_ARTICLES, { query: "cftc 拥挤" });
    expect(crowded.map((a) => a.id)).toEqual(["cftc-cot", "gold-temperature"]);

    const regime = filterKnowledgeArticles(BUILT_IN_KNOWLEDGE_ARTICLES, {
      category: "technical",
      query: "adx 箱体",
    });
    expect(regime.map((a) => a.id)).toEqual(["market-regime"]);
  });

  it("无命中词返回空数组", () => {
    expect(
      filterKnowledgeArticles(BUILT_IN_KNOWLEDGE_ARTICLES, { query: "不存在的神秘指标xyz" }),
    ).toEqual([]);
  });
});
