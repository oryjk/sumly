/**
 * 黄金课堂分包页面纯辅助函数。
 */
import type { KnowledgeCategory } from "@/types/knowledge";

/** 安全解码页面路由参数（不依赖浏览器 URLSearchParams）。 */
export function decodeRouteParam(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  try {
    return decodeURIComponent(trimmed);
  } catch {
    return trimmed;
  }
}

/** 分类对应的简洁图标徽标字符（跨端字体安全，无外部图标库依赖）。 */
export function knowledgeCategoryGlyph(category: KnowledgeCategory): string {
  switch (category) {
    case "market":
      return "价";
    case "technical":
      return "线";
    case "macro":
      return "宏";
    case "positioning":
      return "仓";
    case "holdings":
      return "账";
  }
}
