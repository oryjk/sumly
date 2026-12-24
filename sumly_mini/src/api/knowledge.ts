/**
 * 黄金课堂只读接口封装。
 * 对齐 sumly_go `GET /api/v1/app/knowledge/articles?lang=...`。
 */
import { requestApi } from "@/utils/request";
import type { KnowledgeCatalog } from "@/types/knowledge";

export interface GetKnowledgeArticlesOptions {
  /** 后台静默刷新默认开启，离线时不弹出全局断网提示框。 */
  silentNetworkError?: boolean;
  timeout?: number;
}

/**
 * 拉取黄金课堂文章目录。
 * 默认使用简体中文 `zh-Hans`，响应经 `requestApi` 解包 `{ code, message, data }` 信封。
 */
export async function getKnowledgeArticles(
  lang = "zh-Hans",
  options: GetKnowledgeArticlesOptions = {},
): Promise<KnowledgeCatalog> {
  const normalizedLang = lang.trim() || "zh-Hans";
  const data = await requestApi<KnowledgeCatalog>({
    url: `/knowledge/articles?lang=${encodeURIComponent(normalizedLang)}`,
    method: "GET",
    silentNetworkError: options.silentNetworkError ?? true,
    timeout: options.timeout ?? 10_000,
  });
  if (!data || typeof data !== "object") {
    throw new Error("黄金课堂响应缺少数据");
  }
  return data;
}
