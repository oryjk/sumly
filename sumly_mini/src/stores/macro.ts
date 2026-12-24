/**
 * 黄金温度计与宏观看板状态与缓存层（对齐 iOS MacroDashboardViewModel）。
 *
 * 关键特性：
 * - 管理温度报告、温度历史、美债专题、宏观全景板块、COT 报告的加载/错误/刷新状态；
 * - 提供 loadSummary(force?) 供首页黄金温度摘要卡轻复用；
 * - 按 Tab 懒加载（loadTab），同一维度并发调用共享在途 Promise 防止重复请求；
 * - 切换时间区间或强制刷新时递增代际，丢弃晚到的旧区间响应，避免错写数据。
 */
import { computed, ref, shallowRef } from "vue";
import {
  getMacroGoldCot,
  getMacroIndicatorDetail,
  getMacroIndicators,
  getMacroTemperature,
  getMacroTemperatureHistory,
  getMacroTreasury,
} from "@/api/macro";
import type {
  MacroDashboardTab,
  MacroExtendedRange,
  MacroGoldCotReport,
  MacroHistoryRange,
  MacroIndicatorDetail,
  MacroIndicatorSummary,
  MacroIndicatorsList,
  MacroTemperatureHistory,
  MacroTemperatureReport,
  MacroTreasuryReport,
} from "@/types/macro";

export interface MacroStoreDeps {
  getMacroTemperature: () => Promise<MacroTemperatureReport>;
  getMacroTemperatureHistory: (range: MacroHistoryRange) => Promise<MacroTemperatureHistory>;
  getMacroTreasury: (range: MacroExtendedRange) => Promise<MacroTreasuryReport>;
  getMacroIndicators: (section?: string) => Promise<MacroIndicatorsList>;
  getMacroIndicatorDetail: (seriesId: string, range: MacroExtendedRange) => Promise<MacroIndicatorDetail>;
  getMacroGoldCot: (range: MacroHistoryRange) => Promise<MacroGoldCotReport>;
}

function defaultDeps(): MacroStoreDeps {
  return {
    getMacroTemperature,
    getMacroTemperatureHistory,
    getMacroTreasury,
    getMacroIndicators,
    getMacroIndicatorDetail,
    getMacroGoldCot,
  };
}

function toErrorMessage(cause: unknown, fallback: string): string {
  if (cause instanceof Error && cause.message.trim()) {
    return cause.message.trim();
  }
  return fallback;
}

export function createMacroStore(deps: MacroStoreDeps) {
  const temperature = shallowRef<MacroTemperatureReport | null>(null);
  const temperatureHistory = shallowRef<MacroTemperatureHistory | null>(null);
  const temperatureRange = ref<MacroHistoryRange>("3y");

  const treasury = shallowRef<MacroTreasuryReport | null>(null);
  const treasuryRange = ref<MacroExtendedRange>("5y");

  const indicators = shallowRef<MacroIndicatorsList | null>(null);

  const cot = shallowRef<MacroGoldCotReport | null>(null);
  const cotRange = ref<MacroHistoryRange>("3y");

  const loadingTemperature = ref(false);
  const loadingHistory = ref(false);
  const loadingTreasury = ref(false);
  const loadingIndicators = ref(false);
  const loadingCot = ref(false);

  const temperatureError = ref<string | null>(null);
  const historyError = ref<string | null>(null);
  const treasuryError = ref<string | null>(null);
  const indicatorsError = ref<string | null>(null);
  const cotError = ref<string | null>(null);

  // 在途 Promise 复用与代际防串写
  let tempInFlight: Promise<void> | null = null;
  let tempGen = 0;

  let historyInFlight: { range: MacroHistoryRange; promise: Promise<void> } | null = null;
  let historyGen = 0;

  let treasuryInFlight: { range: MacroExtendedRange; promise: Promise<void> } | null = null;
  let treasuryGen = 0;

  let indicatorsInFlight: Promise<void> | null = null;
  let indicatorsGen = 0;

  let cotInFlight: { range: MacroHistoryRange; promise: Promise<void> } | null = null;
  let cotGen = 0;

  const isSummaryLoading = computed(() => loadingTemperature.value && temperature.value === null);

  function isTabRefreshing(tab: MacroDashboardTab): boolean {
    switch (tab) {
      case "temperature":
        return loadingTemperature.value || loadingHistory.value;
      case "treasury":
        return loadingTreasury.value;
      case "panorama":
        return loadingIndicators.value || loadingCot.value;
    }
  }

  /** 拉取黄金温度快照；非强制模式下复用在途请求或已有缓存。 */
  async function loadTemperature(force = false): Promise<void> {
    if (!force && temperature.value !== null) return;
    if (!force && tempInFlight) return tempInFlight;

    const gen = ++tempGen;
    loadingTemperature.value = true;
    temperatureError.value = null;

    const task = (async () => {
      try {
        const data = await deps.getMacroTemperature();
        if (gen !== tempGen) return;
        temperature.value = data;
      } catch (cause) {
        if (gen !== tempGen) return;
        temperatureError.value = toErrorMessage(cause, "黄金温度加载失败");
      } finally {
        if (gen === tempGen) {
          loadingTemperature.value = false;
          tempInFlight = null;
        }
      }
    })();

    tempInFlight = task;
    return task;
  }

  /** 拉取黄金温度与金价历史曲线。 */
  async function loadTemperatureHistory(
    range: MacroHistoryRange = temperatureRange.value,
    force = false,
  ): Promise<void> {
    const sameRangeLoaded =
      temperatureHistory.value !== null && temperatureHistory.value.range === range;
    if (!force && sameRangeLoaded && temperatureRange.value === range) return;
    if (!force && historyInFlight && historyInFlight.range === range) {
      return historyInFlight.promise;
    }

    temperatureRange.value = range;
    const gen = ++historyGen;
    loadingHistory.value = true;
    historyError.value = null;

    const promise = (async () => {
      try {
        const data = await deps.getMacroTemperatureHistory(range);
        if (gen !== historyGen) return;
        temperatureHistory.value = data;
      } catch (cause) {
        if (gen !== historyGen) return;
        historyError.value = toErrorMessage(cause, "温度历史曲线加载失败");
      } finally {
        if (gen === historyGen) {
          loadingHistory.value = false;
          historyInFlight = null;
        }
      }
    })();

    historyInFlight = { range, promise };
    return promise;
  }

  async function selectTemperatureRange(range: MacroHistoryRange): Promise<void> {
    if (range === temperatureRange.value && temperatureHistory.value?.range === range) return;
    await loadTemperatureHistory(range, true);
  }

  /** 拉取美国国债专题数据。 */
  async function loadTreasury(
    range: MacroExtendedRange = treasuryRange.value,
    force = false,
  ): Promise<void> {
    if (!force && treasury.value !== null && treasuryRange.value === range) return;
    if (!force && treasuryInFlight && treasuryInFlight.range === range) {
      return treasuryInFlight.promise;
    }

    treasuryRange.value = range;
    const gen = ++treasuryGen;
    loadingTreasury.value = true;
    treasuryError.value = null;

    const promise = (async () => {
      try {
        const data = await deps.getMacroTreasury(range);
        if (gen !== treasuryGen) return;
        treasury.value = data;
      } catch (cause) {
        if (gen !== treasuryGen) return;
        treasuryError.value = toErrorMessage(cause, "美国国债数据加载失败");
      } finally {
        if (gen === treasuryGen) {
          loadingTreasury.value = false;
          treasuryInFlight = null;
        }
      }
    })();

    treasuryInFlight = { range, promise };
    return promise;
  }

  async function selectTreasuryRange(range: MacroExtendedRange): Promise<void> {
    if (range === treasuryRange.value && treasury.value !== null) return;
    await loadTreasury(range, true);
  }

  /** 拉取宏观全景板块指标目录。 */
  async function loadIndicators(force = false): Promise<void> {
    if (!force && indicators.value !== null) return;
    if (!force && indicatorsInFlight) return indicatorsInFlight;

    const gen = ++indicatorsGen;
    loadingIndicators.value = true;
    indicatorsError.value = null;

    const task = (async () => {
      try {
        const data = await deps.getMacroIndicators();
        if (gen !== indicatorsGen) return;
        indicators.value = data;
      } catch (cause) {
        if (gen !== indicatorsGen) return;
        indicatorsError.value = toErrorMessage(cause, "宏观指标目录加载失败");
      } finally {
        if (gen === indicatorsGen) {
          loadingIndicators.value = false;
          indicatorsInFlight = null;
        }
      }
    })();

    indicatorsInFlight = task;
    return task;
  }

  /** 拉取 CFTC 黄金期货 COT 报告。 */
  async function loadCot(
    range: MacroHistoryRange = cotRange.value,
    force = false,
  ): Promise<void> {
    const sameRangeLoaded = cot.value !== null && cot.value.range === range;
    if (!force && sameRangeLoaded && cotRange.value === range) return;
    if (!force && cotInFlight && cotInFlight.range === range) {
      return cotInFlight.promise;
    }

    cotRange.value = range;
    const gen = ++cotGen;
    loadingCot.value = true;
    cotError.value = null;

    const promise = (async () => {
      try {
        const data = await deps.getMacroGoldCot(range);
        if (gen !== cotGen) return;
        cot.value = data;
      } catch (cause) {
        if (gen !== cotGen) return;
        cotError.value = toErrorMessage(cause, "CFTC 持仓数据加载失败");
      } finally {
        if (gen === cotGen) {
          loadingCot.value = false;
          cotInFlight = null;
        }
      }
    })();

    cotInFlight = { range, promise };
    return promise;
  }

  async function selectCotRange(range: MacroHistoryRange): Promise<void> {
    if (range === cotRange.value && cot.value?.range === range) return;
    await loadCot(range, true);
  }

  /** 首页温度卡轻复用入口：并发拉取黄金温度与美债摘要。 */
  async function loadSummary(force = false): Promise<void> {
    await Promise.all([
      loadTemperature(force),
      loadTreasury(treasuryRange.value, force),
    ]);
  }

  /** 按当前 Tab 懒加载对应数据，避免首帧并发全部接口。 */
  async function loadTab(tab: MacroDashboardTab, force = false): Promise<void> {
    switch (tab) {
      case "temperature":
        await Promise.all([
          loadTemperature(force),
          loadTemperatureHistory(temperatureRange.value, force),
        ]);
        break;
      case "treasury":
        await loadTreasury(treasuryRange.value, force);
        break;
      case "panorama":
        await Promise.all([
          force || (temperature.value === null && temperatureError.value === null)
            ? loadTemperature(force)
            : Promise.resolve(),
          loadIndicators(force),
          loadCot(cotRange.value, force),
        ]);
        break;
    }
  }

  async function refreshTab(tab: MacroDashboardTab): Promise<void> {
    await loadTab(tab, true);
  }

  async function refreshAll(): Promise<void> {
    await Promise.all([
      loadTemperature(true),
      loadTemperatureHistory(temperatureRange.value, true),
      loadTreasury(treasuryRange.value, true),
      loadIndicators(true),
      loadCot(cotRange.value, true),
    ]);
  }

  /** 从已加载的美债卡片或全景板块里查找指标摘要，供详情页秒出头部信息。 */
  function findCachedIndicatorSummary(seriesId: string): MacroIndicatorSummary | null {
    const normalized = seriesId.trim().toUpperCase();
    if (!normalized) return null;
    for (const card of treasury.value?.cards ?? []) {
      if (card.series_id.toUpperCase() === normalized) return card;
    }
    for (const section of indicators.value?.sections ?? []) {
      for (const item of section.indicators ?? []) {
        if (item.series_id.toUpperCase() === normalized) return item;
      }
    }
    return null;
  }

  /** 拉取单个宏观指标详情（不全局缓存大序列，由详情页持有）。 */
  async function fetchIndicatorDetail(
    seriesId: string,
    range: MacroExtendedRange = "5y",
  ): Promise<MacroIndicatorDetail> {
    return deps.getMacroIndicatorDetail(seriesId, range);
  }

  return {
    temperature,
    temperatureHistory,
    temperatureRange,
    treasury,
    treasuryRange,
    indicators,
    cot,
    cotRange,
    loadingTemperature,
    loadingHistory,
    loadingTreasury,
    loadingIndicators,
    loadingCot,
    temperatureError,
    historyError,
    treasuryError,
    indicatorsError,
    cotError,
    isSummaryLoading,
    isTabRefreshing,
    loadSummary,
    loadTab,
    refreshTab,
    refreshAll,
    loadTemperature,
    loadTemperatureHistory,
    selectTemperatureRange,
    loadTreasury,
    selectTreasuryRange,
    loadIndicators,
    loadCot,
    selectCotRange,
    findCachedIndicatorSummary,
    fetchIndicatorDetail,
  };
}

let shared: ReturnType<typeof createMacroStore> | null = null;

export function useMacroStore() {
  if (!shared) {
    shared = createMacroStore(defaultDeps());
  }
  return shared;
}
