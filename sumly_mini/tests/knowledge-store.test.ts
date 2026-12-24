import { describe, expect, it } from "bun:test";
import {
  KNOWLEDGE_REFRESH_INTERVAL_MS,
  createKnowledgeStore,
} from "../src/stores/knowledge";
import type { KnowledgeCatalog } from "../src/types/knowledge";
import { BUILT_IN_KNOWLEDGE_ARTICLES, cloneBuiltInKnowledgeArticles } from "../src/utils/knowledge/fallback";

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: Error) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function remotePayload(overrideTitle: string, version = "2026-12-24.2"): KnowledgeCatalog {
  return {
    lang: "zh-Hans",
    version,
    updated_at: "2026-12-24T06:00:00Z",
    articles: [
      {
        ...BUILT_IN_KNOWLEDGE_ARTICLES[0],
        title: overrideTitle,
      },
    ],
  };
}

describe("黄金课堂 store（兜底 → 缓存 → 300s 节流静默刷新）", () => {
  it("冷启动无缓存时内置 13 篇兜底秒出", () => {
    const store = createKnowledgeStore({
      loadCache: () => null,
      saveCache: () => {},
      removeCache: () => {},
      fetchCatalog: async () => remotePayload("远端标题"),
      builtInArticles: cloneBuiltInKnowledgeArticles,
      now: () => 1_000_000,
    });

    expect(store.source.value).toBe("builtIn");
    expect(store.articles.value).toHaveLength(13);
    expect(store.articleById("market-regime")?.id).toBe("market-regime");
  });

  it("启动时命中本地缓存则立即水合并补齐缺失内置词条", () => {
    const store = createKnowledgeStore({
      loadCache: () => remotePayload("缓存版 CFTC", "2026-12-22.1"),
      saveCache: () => {},
      removeCache: () => {},
      fetchCatalog: async () => remotePayload("远端版 CFTC"),
      builtInArticles: cloneBuiltInKnowledgeArticles,
      now: () => 1_000_000,
    });

    expect(store.source.value).toBe("cache");
    expect(store.version.value).toBe("2026-12-22.1");
    expect(store.articles.value).toHaveLength(13);
    expect(store.articleById("cftc-cot")?.title).toBe("缓存版 CFTC");
    expect(store.articleById("true-breakeven")).not.toBeNull();
  });

  it("缓存损坏时自动回退到内置兜底", () => {
    const store = createKnowledgeStore({
      loadCache: () => ({ broken: true }),
      saveCache: () => {},
      removeCache: () => {},
      fetchCatalog: async () => remotePayload("远端版 CFTC"),
      builtInArticles: cloneBuiltInKnowledgeArticles,
      now: () => 1_000_000,
    });

    expect(store.source.value).toBe("builtIn");
    expect(store.articles.value).toHaveLength(13);
  });

  it("后台刷新成功后替换文章、补齐缺失词条并写回缓存，300 秒内节流跳过重复请求", async () => {
    let clock = 1_000_000;
    let fetchCount = 0;
    const saved: { lang: string; catalog: KnowledgeCatalog }[] = [];

    const store = createKnowledgeStore({
      loadCache: () => null,
      saveCache: (lang, catalog) => {
        saved.push({ lang, catalog });
      },
      removeCache: () => {},
      fetchCatalog: async () => {
        fetchCount += 1;
        return remotePayload(`远端版第 ${fetchCount} 次`, `2026-12-24.${fetchCount}`);
      },
      builtInArticles: cloneBuiltInKnowledgeArticles,
      now: () => clock,
    });

    const first = await store.refreshIfNeeded();
    expect(first).toBe(true);
    expect(fetchCount).toBe(1);
    expect(store.source.value).toBe("remote");
    expect(store.articles.value).toHaveLength(13);
    expect(store.articleById("cftc-cot")?.title).toBe("远端版第 1 次");
    expect(saved).toHaveLength(1);

    // 299 秒内再次调用被节流跳过
    clock += KNOWLEDGE_REFRESH_INTERVAL_MS - 1_000;
    const throttled = await store.refreshIfNeeded();
    expect(throttled).toBe(false);
    expect(fetchCount).toBe(1);

    // 超过 300 秒后再次刷新生效
    clock += 1_000;
    const second = await store.refreshIfNeeded();
    expect(second).toBe(true);
    expect(fetchCount).toBe(2);
    expect(store.articleById("cftc-cot")?.title).toBe("远端版第 2 次");

    // force=true 可绕过节流
    const forced = await store.refreshIfNeeded({ force: true });
    expect(forced).toBe(true);
    expect(fetchCount).toBe(3);
  });

  it("并发 refreshIfNeeded 合并为单次网络请求", async () => {
    const pending = deferred<KnowledgeCatalog>();
    let fetchCount = 0;

    const store = createKnowledgeStore({
      loadCache: () => null,
      saveCache: () => {},
      removeCache: () => {},
      fetchCatalog: () => {
        fetchCount += 1;
        return pending.promise;
      },
      builtInArticles: cloneBuiltInKnowledgeArticles,
      now: () => 1_000_000,
    });

    const p1 = store.refreshIfNeeded();
    const p2 = store.refreshIfNeeded();
    expect(store.isRefreshing.value).toBe(true);
    expect(fetchCount).toBe(1);

    pending.resolve(remotePayload("并发合并结果"));
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toBe(true);
    expect(r2).toBe(true);
    expect(store.isRefreshing.value).toBe(false);
    expect(store.articleById("cftc-cot")?.title).toBe("并发合并结果");
  });

  it("远端网络异常或脏响应时静默保留现有内容且不抛错", async () => {
    const store = createKnowledgeStore({
      loadCache: () => remotePayload("已有缓存标题"),
      saveCache: () => {},
      removeCache: () => {},
      fetchCatalog: async () => {
        throw new Error("网络超时");
      },
      builtInArticles: cloneBuiltInKnowledgeArticles,
      now: () => 1_000_000,
    });

    const ok = await store.refreshIfNeeded();
    expect(ok).toBe(false);
    expect(store.source.value).toBe("cache");
    expect(store.articleById("cftc-cot")?.title).toBe("已有缓存标题");
    expect(store.lastError.value).toBe("网络超时");
  });

  it("resolveArticle 优先返回 store 最新版本，未收录则保留原传入对象", async () => {
    const store = createKnowledgeStore({
      loadCache: () => remotePayload("最新远端 CFTC"),
      saveCache: () => {},
      removeCache: () => {},
      fetchCatalog: async () => remotePayload("最新远端 CFTC"),
      builtInArticles: cloneBuiltInKnowledgeArticles,
      now: () => 1_000_000,
    });

    const resolved = store.resolveArticle(BUILT_IN_KNOWLEDGE_ARTICLES[0]);
    expect(resolved?.title).toBe("最新远端 CFTC");

    const custom = { ...BUILT_IN_KNOWLEDGE_ARTICLES[0], id: "custom-only", title: "自定义词条" };
    expect(store.resolveArticle(custom)?.title).toBe("自定义词条");
  });
});
