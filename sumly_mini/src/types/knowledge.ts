/**
 * 黄金课堂类型定义（对齐 GET /api/v1/app/knowledge/articles）。
 */

export type KnowledgeCategory = "market" | "technical" | "macro" | "positioning" | "holdings";
export type KnowledgePointAccent = "gold" | "up" | "down" | "secondary" | "tertiary";
export type KnowledgeBandTone = "cool" | "neutral" | "warm" | "hot";

export interface KnowledgePoint {
  id: string;
  accent: KnowledgePointAccent;
  title: string;
  detail_md: string;
}

export interface KnowledgeBand {
  id: string;
  range: string;
  title: string;
  note_md: string;
  tone: KnowledgeBandTone;
}

export interface KnowledgeArticle {
  id: string;
  category: KnowledgeCategory;
  system_image: string;
  title: string;
  subtitle: string;
  keywords: string[];
  what_title: string;
  what_it_is_md: string;
  example_title: string;
  example_badge: string | null;
  default_example_md: string;
  points_title: string | null;
  points: KnowledgePoint[];
  bands_title: string | null;
  bands_intro_md: string | null;
  bands: KnowledgeBand[];
}

export interface KnowledgeCatalog {
  lang: string;
  version: string;
  updated_at: string;
  articles: KnowledgeArticle[];
}
