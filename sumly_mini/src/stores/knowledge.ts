/**
 * 黄金课堂 store：内置兜底秒出 → uni.getStorageSync 本地缓存 → 300 秒节流后台静默刷新替换。
 *
 * 远端缺失词条自动以内置词条补齐，刷新失败或脏响应静默保留当前内容，保证离线与首开零白屏。
 */
import { storageKeyForBuild } from "@/config/preview";
import { ref, shallowRef } from "vue";
import { getKnowledgeArticles } from "@/api/knowledge";
import type { KnowledgeArticle, KnowledgeCatalog } from "@/types/knowledge";
import {
  completeWithBuiltIn,
  decodeKnowledgeCatalog,
  findKnowledgeArticle,
  normalizeKnowledgeLang,
} from "@/utils/knowledge/catalog";
import {
  BUILT_IN_KNOWLEDGE_ARTICLES,
  FALLBACK_KNOWLEDGE_LANG,
  FALLBACK_KNOWLEDGE_UPDATED_AT,
  FALLBACK_KNOWLEDGE_VERSION,
  cloneBuiltInKnowledgeArticles,
  getBuiltInKnowledgeArticle,
} from "@/utils/knowledge/fallback";

/** 同一语言成功刷新后的最短节流间隔（300 秒，对齐 iOS `GoldKnowledgeStore.refreshInterval`）。 */
export const KNOWLEDGE_REFRESH_INTERVAL_MS = 300_000;

const STORAGE_KEY_PREFIX = storageKeyForBuild("sumly:knowledge:catalog:");

export type KnowledgeSource = "builtIn" | "cache" | "remote";

export interface KnowledgeStoreDeps {
  loadCache: (lang: string) => unknown | null;
  saveCache: (lang: string, catalog: KnowledgeCatalog) => void;
  removeCache: (lang: string) => void;
  fetchCatalog: (lang: string) => Promise<unknown>;
  builtInArticles: () => KnowledgeArticle[];
  now: () => number;
}

function storageKey(lang: string): string {
  return `${STORAGE_KEY_PREFIX}${normalizeKnowledgeLang(lang)}`;
}

function loadStorageCache(lang: string): unknown | null {
  try {
    const raw = uni.getStorageSync(storageKey(lang));
    if (!raw) return null;
    if (typeof raw === "string") {
      return JSON.parse(raw) as unknown;
    }
    return raw;
  } catch {
    return null;
  }
}

function saveStorageCache(lang: string, catalog: KnowledgeCatalog): void {
  try {
    uni.setStorageSync(storageKey(lang), JSON.stringify(catalog));
  } catch {
    // 缓存写入失败不影响内存中的远端数据生效
  }
}

function removeStorageCache(lang: string): void {
  try {
    uni.removeStorageSync(storageKey(lang));
  } catch {
    // 清理失败不阻断流程
  }
}

function defaultDeps(): KnowledgeStoreDeps {
  return {
    loadCache: loadStorageCache,
    saveCache: saveStorageCache,
    removeCache: removeStorageCache,
    fetchCatalog: (lang) => getKnowledgeArticles(lang, { silentNetworkError: true }),
    builtInArticles: cloneBuiltInKnowledgeArticles,
    now: () => Date.now(),
  };
}

export function createKnowledgeStore(deps: KnowledgeStoreDeps, initialLang = FALLBACK_KNOWLEDGE_LANG) {
  const normalizedInitial = normalizeKnowledgeLang(initialLang);
  const builtIn = deps.builtInArticles();

  const language = ref<string>(normalizedInitial);
  const articles = shallowRef<KnowledgeArticle[]>(builtIn);
  const source = ref<KnowledgeSource>("builtIn");
  const version = ref<string>(FALLBACK_KNOWLEDGE_VERSION);
  const updatedAt = ref<string>(FALLBACK_KNOWLEDGE_UPDATED_AT);
  const isRefreshing = ref<boolean>(false);
  const lastError = ref<string | null>(null);

  const lastSuccessAt = new Map<string, number>();
  const inFlight = new Map<string, Promise<boolean>>();

  /** 从本地缓存水合；缓存不存在或损坏时保持内置兜底。 */
  function hydrateFromCache(targetLang: string): void {
    const code = normalizeKnowledgeLang(targetLang);
    const currentBuiltIn = deps.builtInArticles();
    const rawCache = deps.loadCache(code);
    const decoded = decodeKnowledgeCatalog(rawCache, code, currentBuiltIn);
    if (decoded) {
      articles.value = completeWithBuiltIn(decoded.articles, currentBuiltIn);
      source.value = "cache";
      version.value = decoded.version || FALLBACK_KNOWLEDGE_VERSION;
      updatedAt.value = decoded.updated_at || FALLBACK_KNOWLEDGE_UPDATED_AT;
      return;
    }
    articles.value = currentBuiltIn;
    source.value = "builtIn";
    version.value = FALLBACK_KNOWLEDGE_VERSION;
    updatedAt.value = FALLBACK_KNOWLEDGE_UPDATED_AT;
  }

  // 同步完成兜底 → 缓存水合，确保组件首帧立即可用
  hydrateFromCache(normalizedInitial);

  /** 切换语言时立即切到目标语言缓存或内置兜底。 */
  function setLanguage(nextLang: string): void {
    const code = normalizeKnowledgeLang(nextLang);
    if (code === language.value) return;
    language.value = code;
    hydrateFromCache(code);
  }

  /**
   * 后台静默刷新：300 秒内成功过则跳过（除非 `force: true`），同语言并发调用自动合并。
   * 返回 `true` 表示本次成功获取并应用了有效远端目录。
   */
  async function refreshIfNeeded(options?: { force?: boolean; lang?: string }): Promise<boolean> {
    const code = normalizeKnowledgeLang(options?.lang ?? language.value);
    if (code !== language.value && options?.lang) {
      setLanguage(code);
    }

    const force = options?.force === true;
    const lastSuccess = lastSuccessAt.get(code);
    if (!force && lastSuccess !== undefined && deps.now() - lastSuccess < KNOWLEDGE_REFRESH_INTERVAL_MS) {
      return false;
    }

    const existing = inFlight.get(code);
    if (existing) {
      return existing;
    }

    const task = (async (): Promise<boolean> => {
      isRefreshing.value = true;
      try {
        const raw = await deps.fetchCatalog(code);
        const currentBuiltIn = deps.builtInArticles();
        const decoded = decodeKnowledgeCatalog(raw, code, currentBuiltIn);
        if (!decoded) {
          lastError.value = "黄金课堂远端内容为空或格式无效";
          return false;
        }

        lastSuccessAt.set(code, deps.now());
        lastError.value = null;

        try {
          deps.saveCache(code, decoded);
        } catch {
          // 缓存落盘异常不影响本次远端内容替换
        }

        // 若刷新期间已切换语言，仅更新缓存，不覆盖当前展示
        if (code === language.value) {
          articles.value = completeWithBuiltIn(decoded.articles, currentBuiltIn);
          source.value = "remote";
          version.value = decoded.version || FALLBACK_KNOWLEDGE_VERSION;
          updatedAt.value = decoded.updated_at || FALLBACK_KNOWLEDGE_UPDATED_AT;
        }
        return true;
      } catch (cause) {
        // 离线或远端异常：静默保留内置 / 缓存内容
        lastError.value = cause instanceof Error ? cause.message : "黄金课堂刷新失败";
        return false;
      } finally {
        inFlight.delete(code);
        isRefreshing.value = inFlight.size > 0;
      }
    })();

    inFlight.set(code, task);
    return task;
  }

  /** 按 ID 获取词条（优先远端/缓存最新版本，缺失时回落内置兜底）。 */
  function articleById(id: string): KnowledgeArticle | null {
    return (
      findKnowledgeArticle(articles.value, id) ??
      findKnowledgeArticle(BUILT_IN_KNOWLEDGE_ARTICLES, id) ??
      getBuiltInKnowledgeArticle(id)
    );
  }

  /** 按传入词条的 ID 解析为最新可用版本；若未收录则保留原传入对象。 */
  function resolveArticle(article: KnowledgeArticle | null): KnowledgeArticle | null {
    if (!article) return null;
    return findKnowledgeArticle(articles.value, article.id) ?? article;
  }

  /** 清除指定语言（默认当前语言）缓存并重置节流状态。 */
  function clearCache(targetLang?: string): void {
    const code = normalizeKnowledgeLang(targetLang ?? language.value);
    deps.removeCache(code);
    lastSuccessAt.delete(code);
    if (code === language.value) {
      hydrateFromCache(code);
    }
  }

  return {
    language,
    articles,
    source,
    version,
    updatedAt,
    isRefreshing,
    lastError,
    setLanguage,
    refreshIfNeeded,
    articleById,
    resolveArticle,
    clearCache,
  };
}

let sharedStore: ReturnType<typeof createKnowledgeStore> | null = null;

export function useKnowledgeStore() {
  if (!sharedStore) {
    sharedStore = createKnowledgeStore(defaultDeps());
  }
  return sharedStore;
}
