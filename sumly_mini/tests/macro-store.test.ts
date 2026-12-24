import { describe, expect, it } from "bun:test";
import { createMacroStore, type MacroStoreDeps } from "../src/stores/macro";
import type {
  MacroExtendedRange,
  MacroGoldCotReport,
  MacroHistoryRange,
  MacroIndicatorDetail,
  MacroIndicatorsList,
  MacroTemperatureHistory,
  MacroTemperatureReport,
  MacroTreasuryReport,
} from "../src/types/macro";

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

function sampleTemperature(score = 62.5): MacroTemperatureReport {
  return {
    as_of: "2026-04-01",
    model_version: "v2",
    degraded: false,
    missing_factors: [],
    score,
    level: "warm",
    level_label: "偏热区间",
    change_1d: 1.2,
    change_5d: 3.4,
    volatility_alert: false,
    volatility_note: "",
    macro_regime: {
      score: 74,
      regime: "tailwind",
      label: "支撑偏强",
      summary: "长期宏观支撑偏强",
      pillars: [],
    },
    action_guide: {
      signal: "warm",
      title: "",
      summary: "",
      dca_multiplier: 1,
      dca_label: "",
      ma200_deviation_pct: 9.2,
      ma200_note: "",
      domestic_premium_pct: 0.35,
      domestic_premium_note: "",
      disclaimer: "",
    },
    dimensions: [
      {
        key: "trend_momentum",
        name: "趋势与动量",
        weight: 0.3,
        score,
        available: true,
        status: "warm",
        summary: "偏热",
        metrics: {},
      },
    ],
  };
}

function sampleHistory(range: MacroHistoryRange): MacroTemperatureHistory {
  return {
    range,
    model_version: "v2",
    points: [
      { date: "2026-03-31", score: 61, level: "warm", gold_price_usd: 3050 },
      { date: "2026-04-01", score: 62.5, level: "warm", gold_price_usd: 3080 },
    ],
  };
}

function sampleTreasury(range: MacroExtendedRange): MacroTreasuryReport {
  return {
    as_of: "2026-04-01",
    summary: {
      total_debt_trillion_usd: range === "1y" ? 36.1 : 36.25,
      debt_change_yoy_trillion: 1.9,
      debt_to_gdp_pct: 123,
      interest_to_revenue_pct: 17.8,
      fiscal_stress_score: 74,
      fiscal_level: "high",
      real_yield_level: "high",
      yield_10y_nominal_pct: 4.3,
      yield_2y_nominal_pct: 4.0,
      spread_10y_2y_pct: 0.3,
      yield_10y_real_pct: 2.0,
      breakeven_10y_pct: 2.3,
      tlt_price: 91.5,
      gold_impact_note: "财政压力高位",
    },
    cards: [
      {
        series_id: "DFII10",
        name_zh: "10Y TIPS 实际收益率",
        section: "opportunity_cost",
        unit: "%",
        frequency: "daily",
        source: "fred",
        gold_relation: "negative",
        plain_note: "黄金机会成本锚",
        latest_date: "2026-04-01",
        latest_value: 2.0,
        change_5d: 0.05,
        change_20d: -0.02,
        change_3m: 0.1,
        change_yoy: 0.25,
        percentile_3y: 76,
        sparkline: [1.9, 2.0],
      },
    ],
    debt_series: [{ date: "2026-04-01", value: 36.25 }],
    real_yield_series: [{ date: "2026-04-01", value: 2.0 }],
    nominal_yield_series: [{ date: "2026-04-01", value: 4.3 }],
  };
}

function sampleIndicators(): MacroIndicatorsList {
  return {
    sections: [
      {
        id: "treasury_fiscal",
        kind: "percentile",
        score: 79,
        level: "warm",
        score_basis: "gold_tailwind_percentile",
        scored_count: 1,
        name_zh: "美债与财政信用",
        description: "美债与财政压力",
        indicators: [
          {
            series_id: "US_DEBT_DAILY",
            name_zh: "美国国债总规模",
            section: "treasury_fiscal",
            unit: "trillion_usd",
            frequency: "daily",
            source: "treasury",
            gold_relation: "positive",
            plain_note: "财政扩张核心指标",
            latest_date: "2026-04-01",
            latest_value: 36.25,
            change_5d: 0.05,
            change_20d: 0.2,
            change_3m: 0.5,
            change_yoy: 1.9,
            percentile_3y: 99,
            sparkline: [35.8, 36.25],
          },
        ],
      },
    ],
  };
}

function sampleCot(range: MacroHistoryRange): MacroGoldCotReport {
  return {
    series_id: "GOLD_COT",
    range,
    latest: {
      date: "2026-03-31",
      mm_long: 230000,
      mm_short: 45000,
      mm_net: 185000,
      swap_long: 50000,
      swap_short: 260000,
      swap_net: -210000,
      open_interest: 520000,
      mm_net_ratio_pct: 35.6,
    },
    summary: {
      mm_net_change_1w: 8400,
      mm_net_tonnes: 575.4,
      mm_net_ratio_percentile_3y: 82,
      crowding_level: "elevated",
    },
    points: [
      {
        date: "2026-03-31",
        mm_long: 230000,
        mm_short: 45000,
        mm_net: 185000,
        swap_long: 50000,
        swap_short: 260000,
        swap_net: -210000,
        open_interest: 520000,
        mm_net_ratio_pct: 35.6,
      },
    ],
  };
}

function createHarness(overrides?: Partial<MacroStoreDeps>) {
  const counts = {
    temperature: 0,
    history: 0,
    treasury: 0,
    indicators: 0,
    detail: 0,
    cot: 0,
  };

  const deps: MacroStoreDeps = {
    getMacroTemperature: async () => {
      counts.temperature += 1;
      return sampleTemperature();
    },
    getMacroTemperatureHistory: async (range) => {
      counts.history += 1;
      return sampleHistory(range);
    },
    getMacroTreasury: async (range) => {
      counts.treasury += 1;
      return sampleTreasury(range);
    },
    getMacroIndicators: async () => {
      counts.indicators += 1;
      return sampleIndicators();
    },
    getMacroIndicatorDetail: async (seriesId, range) => {
      counts.detail += 1;
      return {
        ...sampleTreasury("5y").cards[0],
        series_id: seriesId,
        range,
        percentiles: [{ window: "3y", percentile: 76, observation_count: 750 }],
        last_synced_at: "2026-04-01T08:00:00Z",
        sync_status: "ok",
        observations: [{ date: "2026-04-01", value: 2.0 }],
      } as MacroIndicatorDetail;
    },
    getMacroGoldCot: async (range) => {
      counts.cot += 1;
      return sampleCot(range);
    },
    ...overrides,
  };

  return { store: createMacroStore(deps), counts };
}

describe("MacroStore 懒加载与并发防重", () => {
  it("loadSummary 并发拉取温度与美债，非 force 重复调用直接命中缓存", async () => {
    const { store, counts } = createHarness();
    await store.loadSummary();
    expect(counts.temperature).toBe(1);
    expect(counts.treasury).toBe(1);
    expect(counts.indicators).toBe(0);
    expect(counts.cot).toBe(0);
    expect(store.temperature.value?.score).toBe(62.5);
    expect(store.treasury.value?.summary.total_debt_trillion_usd).toBe(36.25);

    // 二次非强制调用不重发请求
    await store.loadSummary(false);
    expect(counts.temperature).toBe(1);
    expect(counts.treasury).toBe(1);

    // 强制刷新重新请求
    await store.loadSummary(true);
    expect(counts.temperature).toBe(2);
    expect(counts.treasury).toBe(2);
  });

  it("同一接口并发调用合并在途 Promise，避免重复请求", async () => {
    const tempGate = deferred<MacroTemperatureReport>();
    let calls = 0;
    const { store } = createHarness({
      getMacroTemperature: () => {
        calls += 1;
        return tempGate.promise;
      },
    });

    const p1 = store.loadTemperature();
    const p2 = store.loadTemperature();
    expect(calls).toBe(1);
    expect(store.loadingTemperature.value).toBe(true);

    tempGate.resolve(sampleTemperature(71));
    await Promise.all([p1, p2]);
    expect(store.loadingTemperature.value).toBe(false);
    expect(store.temperature.value?.score).toBe(71);
  });

  it("按 Tab 懒加载仅拉取对应 Tab 依赖", async () => {
    const { store, counts } = createHarness();

    await store.loadTab("temperature");
    expect(counts).toEqual({ temperature: 1, history: 1, treasury: 0, indicators: 0, detail: 0, cot: 0 });

    await store.loadTab("treasury");
    expect(counts).toEqual({ temperature: 1, history: 1, treasury: 1, indicators: 0, detail: 0, cot: 0 });

    await store.loadTab("panorama");
    // 温度已加载过不再重拉
    expect(counts).toEqual({ temperature: 1, history: 1, treasury: 1, indicators: 1, detail: 0, cot: 1 });
  });
});

describe("MacroStore 区间切换代际防串写与错误隔离", () => {
  it("慢速旧区间响应晚到时不得覆盖已切换的新区间数据", async () => {
    const slow1y = deferred<MacroTemperatureHistory>();
    const fast5y = deferred<MacroTemperatureHistory>();
    const { store } = createHarness({
      getMacroTemperatureHistory: (range) => (range === "1y" ? slow1y.promise : fast5y.promise),
    });

    const p1 = store.selectTemperatureRange("1y");
    const p2 = store.selectTemperatureRange("5y");

    fast5y.resolve(sampleHistory("5y"));
    await p2;
    expect(store.temperatureRange.value).toBe("5y");
    expect(store.temperatureHistory.value?.range).toBe("5y");

    slow1y.resolve(sampleHistory("1y"));
    await p1;
    // 仍保持最新 5y，不被晚到的 1y 覆盖
    expect(store.temperatureRange.value).toBe("5y");
    expect(store.temperatureHistory.value?.range).toBe("5y");
  });

  it("单接口失败记录独立错误且不影响已有缓存与其他板块", async () => {
    const { store } = createHarness({
      getMacroGoldCot: async () => {
        throw new Error("CFTC 上游维护中");
      },
    });

    await store.loadTab("panorama");
    expect(store.indicators.value?.sections.length).toBe(1);
    expect(store.indicatorsError.value).toBeNull();
    expect(store.cot.value).toBeNull();
    expect(store.cotError.value).toBe("CFTC 上游维护中");
  });

  it("findCachedIndicatorSummary 可从美债卡片与全景板块中命中已加载指标", async () => {
    const { store } = createHarness();
    await store.loadTab("treasury");
    await store.loadTab("panorama");

    expect(store.findCachedIndicatorSummary("dfii10")?.name_zh).toBe("10Y TIPS 实际收益率");
    expect(store.findCachedIndicatorSummary("US_DEBT_DAILY")?.name_zh).toBe("美国国债总规模");
    expect(store.findCachedIndicatorSummary("UNKNOWN")).toBeNull();
  });
});
