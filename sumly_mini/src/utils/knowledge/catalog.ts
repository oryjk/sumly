/**
 * 黄金课堂分类配置、热搜词、宽容解码校验与搜索过滤内核。
 *
 * 宽容解码规则（对齐 iOS `GoldKnowledgeWire`）：
 * - 单条脏文章（缺必填字段、未知分类且无内置模板）被丢弃，不影响其余文章；
 * - 重复 `id` 去重（保留首条）；
 * - 未知 `accent` 回退 `"gold"`，未知 `tone` 回退 `"neutral"`；
 * - 有效文章为空时返回 `null`。
 */
import type {
  KnowledgeArticle,
  KnowledgeBand,
  KnowledgeBandTone,
  KnowledgeCatalog,
  KnowledgeCategory,
  KnowledgePoint,
  KnowledgePointAccent,
} from "@/types/knowledge";
import { BUILT_IN_KNOWLEDGE_ARTICLES, FALLBACK_KNOWLEDGE_LANG } from "@/utils/knowledge/fallback";
import { markdownToPlainText } from "@/utils/knowledge/markdown";

export type KnowledgeCategoryFilter = KnowledgeCategory | "all";

export interface KnowledgeCategoryMeta {
  key: KnowledgeCategoryFilter;
  label: string;
  shortLabel: string;
  systemImage: string;
}

export const KNOWLEDGE_CATEGORY_OPTIONS: readonly KnowledgeCategoryMeta[] = [
  { key: "all", label: "全部", shortLabel: "全部", systemImage: "books.vertical" },
  { key: "market", label: "行情基础", shortLabel: "行情", systemImage: "chart.line.uptrend.xyaxis" },
  { key: "technical", label: "技术指标", shortLabel: "指标", systemImage: "waveform.path.ecg" },
  { key: "macro", label: "宏观利率", shortLabel: "宏观", systemImage: "globe.americas" },
  { key: "positioning", label: "资金持仓", shortLabel: "持仓", systemImage: "chart.bar.doc.horizontal" },
  { key: "holdings", label: "持仓记账", shortLabel: "记账", systemImage: "tray.full" },
];

export const KNOWLEDGE_HOT_KEYWORDS: readonly string[] = [
  "CFTC",
  "MACD",
  "RSI",
  "沪伦价差",
  "实际利率",
  "保本价",
];

const VALID_CATEGORIES = new Set<KnowledgeCategory>([
  "market",
  "technical",
  "macro",
  "positioning",
  "holdings",
]);

const VALID_ACCENTS = new Set<KnowledgePointAccent>(["gold", "up", "down", "secondary", "tertiary"]);
const VALID_TONES = new Set<KnowledgeBandTone>(["cool", "neutral", "warm", "hot"]);
const SUPPORTED_LANGUAGES = ["zh-Hans", "en", "es", "fr", "pt", "ja"] as const;

const CATEGORY_LABEL_MAP: Record<KnowledgeCategory, string> = {
  market: "行情基础",
  technical: "技术指标",
  macro: "宏观利率",
  positioning: "资金持仓",
  holdings: "持仓记账",
};

const CATEGORY_SHORT_MAP: Record<KnowledgeCategory, string> = {
  market: "行情",
  technical: "指标",
  macro: "宏观",
  positioning: "持仓",
  holdings: "记账",
};

const CATEGORY_IMAGE_MAP: Record<KnowledgeCategory, string> = {
  market: "chart.line.uptrend.xyaxis",
  technical: "waveform.path.ecg",
  macro: "globe.americas",
  positioning: "chart.bar.doc.horizontal",
  holdings: "tray.full",
};

export function knowledgeCategoryLabel(category: KnowledgeCategory): string {
  return CATEGORY_LABEL_MAP[category] ?? "黄金课堂";
}

export function knowledgeCategoryShortLabel(category: KnowledgeCategory): string {
  return CATEGORY_SHORT_MAP[category] ?? "课堂";
}

export function normalizeKnowledgeLang(raw?: string | null): string {
  const value = (raw ?? "").trim().toLowerCase();
  if (!value || value.startsWith("zh")) return FALLBACK_KNOWLEDGE_LANG;
  for (const code of SUPPORTED_LANGUAGES.slice(1)) {
    if (value === code || value.startsWith(`${code}-`) || value.startsWith(`${code}_`)) {
      return code;
    }
  }
  return "en";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function nonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return value.trim() ? value : null;
}

function trimmedString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function parseCategory(value: unknown): KnowledgeCategory | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim() as KnowledgeCategory;
  return VALID_CATEGORIES.has(trimmed) ? trimmed : null;
}

function parseAccent(value: unknown): KnowledgePointAccent {
  if (typeof value === "string") {
    const trimmed = value.trim() as KnowledgePointAccent;
    if (VALID_ACCENTS.has(trimmed)) return trimmed;
  }
  return "gold";
}

function parseTone(value: unknown): KnowledgeBandTone {
  if (typeof value === "string") {
    const trimmed = value.trim() as KnowledgeBandTone;
    if (VALID_TONES.has(trimmed)) return trimmed;
  }
  return "neutral";
}

function decodePoint(raw: unknown): KnowledgePoint | null {
  const obj = asRecord(raw);
  if (!obj) return null;
  const id = trimmedString(obj.id);
  const title = trimmedString(obj.title);
  const detailMd = nonEmptyString(obj.detail_md);
  if (!id || !title || !detailMd) return null;
  return {
    id,
    accent: parseAccent(obj.accent),
    title,
    detail_md: detailMd,
  };
}

function decodeBand(raw: unknown): KnowledgeBand | null {
  const obj = asRecord(raw);
  if (!obj) return null;
  const id = trimmedString(obj.id);
  const title = trimmedString(obj.title);
  if (!id || !title) return null;
  return {
    id,
    range: typeof obj.range === "string" ? obj.range : "",
    title,
    note_md: typeof obj.note_md === "string" ? obj.note_md : "",
    tone: parseTone(obj.tone),
  };
}

/** 宽容解码单篇文章；关键字段缺失且无法由模板补全时返回 `null`。 */
export function decodeKnowledgeArticle(
  raw: unknown,
  templates?: ReadonlyMap<string, KnowledgeArticle>,
): KnowledgeArticle | null {
  const obj = asRecord(raw);
  if (!obj) return null;

  const id = trimmedString(obj.id);
  const title = trimmedString(obj.title);
  if (!id || !title) return null;

  const builtIn = templates?.get(id);
  const category = parseCategory(obj.category) ?? builtIn?.category ?? null;
  const whatItIsMd = nonEmptyString(obj.what_it_is_md) ?? builtIn?.what_it_is_md ?? null;
  const defaultExampleMd = nonEmptyString(obj.default_example_md) ?? builtIn?.default_example_md ?? null;
  if (!category || !whatItIsMd || !defaultExampleMd) return null;

  const keywords = Array.isArray(obj.keywords)
    ? obj.keywords.map((item) => trimmedString(item)).filter(Boolean)
    : [];

  const points = Array.isArray(obj.points)
    ? obj.points.map(decodePoint).filter((item): item is KnowledgePoint => item !== null)
    : [];

  const bands = Array.isArray(obj.bands)
    ? obj.bands.map(decodeBand).filter((item): item is KnowledgeBand => item !== null)
    : [];

  return {
    id,
    category,
    system_image: nonEmptyString(obj.system_image) ?? builtIn?.system_image ?? CATEGORY_IMAGE_MAP[category],
    title,
    subtitle: nonEmptyString(obj.subtitle) ?? "",
    keywords,
    what_title: nonEmptyString(obj.what_title) ?? title,
    what_it_is_md: whatItIsMd,
    example_title: nonEmptyString(obj.example_title) ?? builtIn?.example_title ?? title,
    example_badge: nonEmptyString(obj.example_badge),
    default_example_md: defaultExampleMd,
    points_title: points.length > 0 ? nonEmptyString(obj.points_title) : null,
    points,
    bands_title: bands.length > 0 ? nonEmptyString(obj.bands_title) : null,
    bands_intro_md: bands.length > 0 ? nonEmptyString(obj.bands_intro_md) : null,
    bands,
  };
}

/** 宽容解码完整目录负载（远端响应或本地缓存）。无有效文章时返回 `null`。 */
export function decodeKnowledgeCatalog(
  raw: unknown,
  requestedLang = FALLBACK_KNOWLEDGE_LANG,
  builtInTemplates: readonly KnowledgeArticle[] = BUILT_IN_KNOWLEDGE_ARTICLES,
): KnowledgeCatalog | null {
  const obj = asRecord(raw);
  if (!obj || !Array.isArray(obj.articles)) return null;

  const templates = new Map<string, KnowledgeArticle>();
  for (const item of builtInTemplates) {
    templates.set(item.id, item);
  }

  const seen = new Set<string>();
  const articles: KnowledgeArticle[] = [];
  for (const entry of obj.articles) {
    const article = decodeKnowledgeArticle(entry, templates);
    if (!article || seen.has(article.id)) continue;
    seen.add(article.id);
    articles.push(article);
  }

  if (articles.length === 0) return null;

  return {
    lang: normalizeKnowledgeLang(nonEmptyString(obj.lang) ?? requestedLang),
    version: nonEmptyString(obj.version) ?? "",
    updated_at: nonEmptyString(obj.updated_at) ?? "",
    articles,
  };
}

/** 远端缺失的内置词条补在末尾，保证图表 `?` 弹窗与搜索始终覆盖全部词条。 */
export function completeWithBuiltIn(
  remoteArticles: readonly KnowledgeArticle[],
  builtInArticles: readonly KnowledgeArticle[] = BUILT_IN_KNOWLEDGE_ARTICLES,
): KnowledgeArticle[] {
  const remoteIds = new Set(remoteArticles.map((article) => article.id));
  const missing = builtInArticles.filter((article) => !remoteIds.has(article.id));
  return [...remoteArticles, ...missing];
}

function buildSearchableText(article: KnowledgeArticle): string {
  const parts: string[] = [
    article.id,
    knowledgeCategoryLabel(article.category),
    article.title,
    article.subtitle,
    markdownToPlainText(article.what_it_is_md),
    markdownToPlainText(article.default_example_md),
    ...article.keywords,
  ];
  if (article.example_badge) parts.push(article.example_badge);
  if (article.bands_intro_md) parts.push(markdownToPlainText(article.bands_intro_md));
  for (const point of article.points) {
    parts.push(point.title, markdownToPlainText(point.detail_md));
  }
  for (const band of article.bands) {
    parts.push(band.range, band.title, markdownToPlainText(band.note_md));
  }
  return parts.join(" ").toLowerCase();
}

/** 按分类与多词空格关键词过滤文章（纯函数，支持中文、英文缩写与大小写无关匹配）。 */
export function filterKnowledgeArticles(
  articles: readonly KnowledgeArticle[],
  options: { category?: KnowledgeCategoryFilter | null; query?: string } = {},
): KnowledgeArticle[] {
  const category = options.category && options.category !== "all" ? options.category : null;
  const scoped = category ? articles.filter((article) => article.category === category) : [...articles];

  const tokens = (options.query ?? "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return scoped;

  return scoped.filter((article) => {
    const haystack = buildSearchableText(article);
    return tokens.every((token) => haystack.includes(token));
  });
}

export function findKnowledgeArticle(
  articles: readonly KnowledgeArticle[],
  id: string,
): KnowledgeArticle | null {
  const trimmed = id.trim();
  if (!trimmed) return null;
  return articles.find((article) => article.id === trimmed) ?? null;
}
