/**
 * 行情 store：口径、报价、历史缓存、实时窗口与日线技术指标/形态的单一数据源。
 *
 * 关键约束：
 * - 切换口径期间原数据保留，目标口径完整就绪后原子替换，不混显不同单位；
 * - 每次请求绑定发起时的口径与代际，晚到的旧口径响应不得覆盖新口径；
 * - 技术指标与 regime 按标的校验 instrument，防口径切换串台；
 * - 缓存写入失败不推进游标，也不误报同步成功；
 * - 生命周期只持有一个轮询器，多个 owner 共享，没有 owner 时暂停。
 */
import { storageKeyForBuild } from "@/config/preview";
import { computed, ref, shallowRef } from "vue";
import { getGoldQuote, getGoldRealtime, getMarketSync, getTechnicals } from "@/api/market";
import { toCnyDailyBars, toCnyPoints, type DailyOhlcBar } from "@/utils/market/conversion";
import { mergeMarketSync, type MarketCache } from "@/utils/market/sync";
import {
  emptyTechnicalSelection,
  sanitizeTechnicalSelection,
  technicalSelectionCount,
  toggleTechnicalSelection,
  type TechnicalSelection,
} from "@/utils/market/technicals";
import { realtimeState } from "@/utils/market/timing";
import { clearMarketCaches, loadMarketCache, saveMarketCache } from "@/utils/marketStorage";
import type {
  ChartPoint,
  GoldQuote,
  GoldRealtime,
  MarketBasis,
  MarketRegime,
  MarketSeries,
  MarketSyncPage,
  RealtimeState,
  TechnicalKind,
  TechnicalPoint,
  TechnicalSeries,
} from "@/types/market";

/** 行情轮询间隔（毫秒），与 iOS 端 MarketHomeViewModel 保持一致。 */
export const QUOTE_INTERVAL_MS = 5_000;
export const REALTIME_INTERVAL_MS = 5_000;
export const HOLDINGS_QUOTE_INTERVAL_MS = 3_000;
export const HISTORY_INTERVAL_MS = 60_000;

const BASIS_STORAGE_KEY = storageKeyForBuild("sumly:market:basis");
const TECH_SELECTION_STORAGE_KEY = storageKeyForBuild("sumly:market:technicalSelection");
const REGIME_BOX_STORAGE_KEY = storageKeyForBuild("sumly:market:showRegimeBox");

/** store 依赖，便于测试注入确定实现。 */
export interface MarketStoreDeps {
  loadCache: (series: MarketSeries) => MarketCache | null;
  saveCache: (series: MarketSeries, cache: MarketCache) => void;
  clearCache: () => void;
  getGoldQuote: (basis: MarketBasis) => Promise<GoldQuote>;
  getGoldRealtime: (basis: MarketBasis) => Promise<GoldRealtime>;
  getMarketSync: (series: MarketSeries, cursor?: string) => Promise<MarketSyncPage>;
  getTechnicals?: (basis: MarketBasis, limit: number) => Promise<TechnicalSeries>;
  now: () => number;
  /** 记住用户选择的口径；失败不影响本次切换。 */
  rememberBasis?: (basis: MarketBasis) => void;
  loadTechnicalSelection?: () => TechnicalSelection;
  saveTechnicalSelection?: (selection: TechnicalSelection) => void;
  loadShowRegimeBox?: () => boolean;
  saveShowRegimeBox?: (show: boolean) => void;
}

function readStoredTechnicalSelection(): TechnicalSelection {
  try {
    const raw = uni.getStorageSync(TECH_SELECTION_STORAGE_KEY);
    if (!raw) return emptyTechnicalSelection();
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    return sanitizeTechnicalSelection(parsed);
  } catch {
    return emptyTechnicalSelection();
  }
}

function readStoredRegimeBox(): boolean {
  try {
    const raw = uni.getStorageSync(REGIME_BOX_STORAGE_KEY);
    if (raw === false || raw === "false" || raw === 0) return false;
    if (raw === true || raw === "true" || raw === 1) return true;
  } catch {
    // 忽略读取失败
  }
  return true;
}

/** 默认依赖：真实 API 与 uni 存储。 */
function defaultDeps(): MarketStoreDeps {
  return {
    loadCache: loadMarketCache,
    saveCache: saveMarketCache,
    clearCache: clearMarketCaches,
    getGoldQuote,
    getGoldRealtime,
    getMarketSync,
    getTechnicals,
    now: () => Date.now(),
    rememberBasis: (value) => {
      try {
        uni.setStorageSync(BASIS_STORAGE_KEY, value);
      } catch {
        // 口径记忆失败不影响本次切换
      }
    },
    loadTechnicalSelection: readStoredTechnicalSelection,
    saveTechnicalSelection: (selection) => {
      try {
        uni.setStorageSync(TECH_SELECTION_STORAGE_KEY, JSON.stringify(selection));
      } catch {
        // 忽略写入失败
      }
    },
    loadShowRegimeBox: readStoredRegimeBox,
    saveShowRegimeBox: (show) => {
      try {
        uni.setStorageSync(REGIME_BOX_STORAGE_KEY, show);
      } catch {
        // 忽略写入失败
      }
    },
  };
}

export interface RefreshTechnicalsOptions {
  basis?: MarketBasis;
  dailyRange: boolean;
  pointCount?: number;
}

export function createMarketStore(deps: MarketStoreDeps) {
  const basis = ref<MarketBasis>("international");
  const quote = shallowRef<GoldQuote | null>(null);
  const domesticQuote = shallowRef<GoldQuote | null>(null);
  const realtime = shallowRef<GoldRealtime | null>(null);
  const caches = shallowRef<Record<string, MarketCache | null>>({});
  const error = ref<string | null>(null);
  const loading = ref(false);

  const technicalSelection = ref<TechnicalSelection>(
    deps.loadTechnicalSelection ? deps.loadTechnicalSelection() : emptyTechnicalSelection(),
  );
  const showRegimeBox = ref<boolean>(
    deps.loadShowRegimeBox ? deps.loadShowRegimeBox() : true,
  );
  const technicalsByDate = shallowRef<Record<string, TechnicalPoint>>({});
  const technicalsInstrument = ref<MarketSeries | null>(null);
  const regime = shallowRef<MarketRegime | null>(null);
  const regimeInstrument = ref<MarketSeries | null>(null);
  const technicalsLoading = ref(false);
  const technicalsError = ref<string | null>(null);

  /** 口径代际：每次切换自增，用于丢弃晚到的旧响应。 */
  let basisGeneration = 0;
  /** 技术指标请求序号：防止旧 limit/旧口径的慢请求覆盖最新结果。 */
  let technicalsRequestSeq = 0;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const owners = new Set<"market" | "holdings">();

  function seriesOf(basisValue: MarketBasis | MarketSeries): MarketSeries {
    if (basisValue === "au9999" || basisValue === "domestic") return "au9999";
    return "xauusd";
  }

  function cacheOf(basisValue: MarketBasis): MarketCache | null {
    const series = seriesOf(basisValue);
    if (series in caches.value) return caches.value[series];
    const loaded = deps.loadCache(series);
    caches.value = { ...caches.value, [series]: loaded };
    return loaded;
  }

  /** 把报价与实时点折算为统一的人民币图表点。 */
  const historyPoints = computed<ChartPoint[]>(() => {
    const cache = cacheOf(basis.value);
    return cache ? toCnyPoints(cache, quote.value) : [];
  });

  /** 已收盘日线 OHLC 折算记录，供日线读数条展示。 */
  const dailyBars = computed<DailyOhlcBar[]>(() => {
    const cache = cacheOf(basis.value);
    return cache ? toCnyDailyBars(cache, quote.value) : [];
  });

  /** 仅返回与当前口径匹配的技术指标字典，避免切换瞬间串台。 */
  const currentTechnicals = computed<Record<string, TechnicalPoint>>(() => {
    const expected = seriesOf(basis.value);
    return technicalsInstrument.value === expected ? technicalsByDate.value : {};
  });

  /** 仅返回与当前口径匹配的近 20 日走势形态，防口径切换串台。 */
  const currentRegime = computed<MarketRegime | null>(() => {
    const expected = seriesOf(basis.value);
    return regimeInstrument.value === expected ? regime.value : null;
  });

  const realtimePoints = computed<ChartPoint[]>(() => {
    const window = realtime.value;
    if (!window || window.points.length === 0) return [];
    return window.points.map((point) => ({
      time: new Date(point.time).getTime(),
      price: point.price,
      granularity: "realtime" as const,
      source: point.source_time,
    }));
  });

  /** 实时窗口状态，随轮询刷新。 */
  const status = computed<RealtimeState>(() => {
    const window = realtime.value;
    const lastSample = window?.points.length
      ? new Date(window.points[window.points.length - 1].time).getTime()
      : null;
    const lastQuote = quote.value?.source_time ? new Date(quote.value.source_time).getTime() : null;
    return realtimeState(lastSample, lastQuote, window?.interval_seconds ?? 5, deps.now());
  });

  /** 拉取当前口径报价；代际不匹配时丢弃结果。 */
  async function refreshQuote(target: MarketBasis = basis.value): Promise<void> {
    const generation = basisGeneration;
    const result = await deps.getGoldQuote(target);
    if (generation !== basisGeneration) return;
    quote.value = result;
    if (target === "domestic") {
      domesticQuote.value = result;
    }
  }

  /** 拉取实时窗口；代际不匹配时丢弃结果。 */
  async function refreshRealtime(target: MarketBasis = basis.value): Promise<void> {
    const generation = basisGeneration;
    const result = await deps.getGoldRealtime(target);
    if (generation !== basisGeneration) return;
    realtime.value = result;
  }

  /**
   * 增量同步历史。缓存写入成功后才推进游标并发布新状态；
   * 写入失败保留原有缓存，把错误暴露给页面，不误报同步成功。
   */
  async function refreshHistory(target: MarketBasis | MarketSeries = basis.value): Promise<void> {
    const generation = basisGeneration;
    const series = seriesOf(target);
    const previous =
      series in caches.value
        ? caches.value[series]
        : (() => {
            const loaded = deps.loadCache(series);
            caches.value = { ...caches.value, [series]: loaded };
            return loaded;
          })();
    const page = await deps.getMarketSync(series, previous?.cursor);
    if (generation !== basisGeneration) return;

    const merged = mergeMarketSync(previous, page);
    try {
      deps.saveCache(series, merged);
    } catch (cause) {
      // 存储已满等失败：缓存与游标都保持原样，页面可见错误
      error.value = cause instanceof Error ? cause.message : "行情缓存写入失败";
      throw cause;
    }
    caches.value = { ...caches.value, [series]: merged };
    error.value = null;
  }

  /**
   * 拉取日线技术指标与近 20 日走势形态（regime）。
   * - 非日线范围不请求；
   * - 未选指标时以 limit=1 轻量拉取 regime；
   * - 选中指标时按点数拉取全量（上限 10000）；
   * - 通过 basisGeneration + requestSeq + instrument 严格防串台。
   */
  async function refreshTechnicals(options: RefreshTechnicalsOptions): Promise<void> {
    const targetBasis = options.basis ?? basis.value;
    const targetSeries = seriesOf(targetBasis);
    technicalsRequestSeq += 1;
    const reqSeq = technicalsRequestSeq;
    const generation = basisGeneration;

    if (!options.dailyRange) {
      technicalsLoading.value = false;
      technicalsError.value = null;
      return;
    }

    const fetcher = deps.getTechnicals;
    if (!fetcher) {
      technicalsLoading.value = false;
      return;
    }

    const selectedCount = technicalSelectionCount(technicalSelection.value);
    const limit =
      selectedCount > 0
        ? Math.min(10000, Math.max(365, (options.pointCount ?? historyPoints.value.length) + 7))
        : 1;

    if (technicalsInstrument.value !== targetSeries) {
      technicalsByDate.value = {};
      technicalsInstrument.value = null;
    }
    if (regimeInstrument.value !== targetSeries) {
      regime.value = null;
      regimeInstrument.value = null;
    }

    technicalsLoading.value = selectedCount > 0;
    technicalsError.value = null;

    try {
      const result = await fetcher(targetBasis, limit);
      if (generation !== basisGeneration || reqSeq !== technicalsRequestSeq) return;
      if (result.instrument !== targetSeries) {
        throw new Error("技术指标品种与当前口径不匹配");
      }
      const mapped: Record<string, TechnicalPoint> = {};
      for (const point of result.points ?? []) {
        if (point && typeof point.date === "string" && point.date.length >= 10) {
          mapped[point.date.slice(0, 10)] = point;
        }
      }
      technicalsByDate.value = mapped;
      technicalsInstrument.value = targetSeries;
      regime.value = result.regime ?? null;
      regimeInstrument.value = targetSeries;
      technicalsError.value = null;
    } catch (cause) {
      if (generation !== basisGeneration || reqSeq !== technicalsRequestSeq) return;
      if (selectedCount > 0) {
        technicalsError.value = cause instanceof Error ? cause.message : "技术指标加载失败";
      }
      if (regimeInstrument.value !== targetSeries) {
        regime.value = null;
        regimeInstrument.value = null;
      }
    } finally {
      if (generation === basisGeneration && reqSeq === technicalsRequestSeq) {
        technicalsLoading.value = false;
      }
    }
  }

  function toggleTechnical(kind: TechnicalKind): void {
    const next = toggleTechnicalSelection(technicalSelection.value, kind);
    technicalSelection.value = next;
    deps.saveTechnicalSelection?.(next);
  }

  function clearTechnicals(): void {
    const next = emptyTechnicalSelection();
    technicalSelection.value = next;
    deps.saveTechnicalSelection?.(next);
  }

  function toggleRegimeBox(): void {
    const next = !showRegimeBox.value;
    showRegimeBox.value = next;
    deps.saveShowRegimeBox?.(next);
  }

  /** 切换口径：等待目标数据就绪后原子提交，失败保留原口径。 */
  async function switchBasis(next: MarketBasis): Promise<boolean> {
    if (next === basis.value) {
      return true;
    }
    const previousBasis = basis.value;
    const previousQuote = quote.value;
    const previousRealtime = realtime.value;
    basisGeneration += 1;
    technicalsRequestSeq += 1;
    const generation = basisGeneration;
    basis.value = next;
    error.value = null;
    loading.value = true;

    try {
      const [nextQuote, nextRealtime] = await Promise.all([
        deps.getGoldQuote(next),
        deps.getGoldRealtime(next),
      ]);
      if (generation !== basisGeneration) return false;
      quote.value = nextQuote;
      if (next === "domestic") {
        domesticQuote.value = nextQuote;
      }
      realtime.value = nextRealtime;
      technicalsByDate.value = {};
      technicalsInstrument.value = null;
      regime.value = null;
      regimeInstrument.value = null;
      technicalsError.value = null;
      deps.rememberBasis?.(next);
      return true;
    } catch (cause) {
      if (generation !== basisGeneration) return false;
      // 保留原口径与原数据，不混显不同单位
      basis.value = previousBasis;
      quote.value = previousQuote;
      realtime.value = previousRealtime;
      error.value = cause instanceof Error ? cause.message : "行情切换失败";
      return false;
    } finally {
      if (generation === basisGeneration) {
        loading.value = false;
      }
    }
  }

  /** 注册生命周期 owner；首个 owner 立即拉取一次并启动轮询。 */
  function start(owner: "market" | "holdings"): void {
    const isFirstOwner = owners.size === 0;
    owners.add(owner);
    if (!isFirstOwner) return;
    // 首帧立即取数，避免页面等待一个完整轮询周期才显示内容
    void tickQuote();
    void tickHistory();
    schedule();
  }

  /** 注销 owner；没有 owner 时停止全部定时器。 */
  function stop(owner: "market" | "holdings"): void {
    owners.delete(owner);
    if (owners.size > 0) return;
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
  }

  /**
   * 单一轮询器：报价/实时与历史各自独立调度，
   * 慢历史请求不阻塞实时刷新。回调结束后各自排下一轮。
   */
  function scheduleQuote(): void {
    if (owners.size === 0) return;
    const timer = setTimeout(() => {
      timers.delete(timer);
      void tickQuote().finally(scheduleQuote);
    }, quoteIntervalMs());
    timers.add(timer);
  }

  function scheduleHistory(): void {
    if (owners.size === 0) return;
    const timer = setTimeout(() => {
      timers.delete(timer);
      void tickHistory().finally(scheduleHistory);
    }, HISTORY_INTERVAL_MS);
    timers.add(timer);
  }

  function schedule(): void {
    scheduleQuote();
    scheduleHistory();
  }

  function quoteIntervalMs(): number {
    // 持仓页需要更快的报价以跟上盈亏计算
    return owners.has("holdings") ? HOLDINGS_QUOTE_INTERVAL_MS : QUOTE_INTERVAL_MS;
  }

  async function tickQuote(): Promise<void> {
    try {
      await Promise.all([refreshQuote(), refreshRealtime()]);
      error.value = null;
    } catch (cause) {
      // 网络故障保留缓存，只标记错误，不清空已有数据
      error.value = cause instanceof Error ? cause.message : "行情更新失败";
    }
  }

  async function tickHistory(): Promise<void> {
    try {
      await refreshHistory();
    } catch {
      // 历史同步失败不覆盖实时错误，也不影响轮询继续
    }
  }

  /** 清除行情缓存，不影响持仓数据。 */
  function clearCache(): void {
    deps.clearCache();
    caches.value = {};
    technicalsByDate.value = {};
    technicalsInstrument.value = null;
    regime.value = null;
    regimeInstrument.value = null;
  }

  return {
    basis,
    quote,
    domesticQuote,
    realtime,
    points: historyPoints,
    dailyBars,
    realtimePoints,
    error,
    loading,
    status,
    technicalSelection,
    showRegimeBox,
    technicals: currentTechnicals,
    regime: currentRegime,
    technicalsLoading,
    technicalsError,
    switchBasis,
    refreshQuote,
    refreshRealtime,
    refreshHistory,
    refreshTechnicals,
    toggleTechnical,
    clearTechnicals,
    toggleRegimeBox,
    start,
    stop,
    clearCache,
  };
}

/** 全局单例，供页面与组件共享。 */
let shared: ReturnType<typeof createMarketStore> | null = null;

export function useMarketStore() {
  if (!shared) {
    shared = createMarketStore(defaultDeps());
  }
  return shared;
}
