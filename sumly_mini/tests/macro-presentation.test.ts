import { describe, expect, it } from "bun:test";
import {
  DEFAULT_MACRO_DISCLAIMER,
  buildDualHorizonSummary,
  buildTreasuryPressureDrivers,
  clampedTemperatureScore,
  containsAdvisoryTerms,
  cotCrowdingColorToken,
  cotCrowdingLabel,
  dimensionMetricEntries,
  downsampleSeries,
  dualHorizonSummaryForReport,
  fiscalLevelColorToken,
  fiscalLevelLabel,
  formatContracts,
  formatDelta,
  formatPercent,
  formatPillarScore,
  formatPillarWeight,
  formatScore,
  formatSignedPoints,
  formatTonnes,
  formatTrillionUSD,
  formatValue,
  hasAvailableTemperatureData,
  isPillarStale,
  normalizedSparkline,
  objectiveDisclaimer,
  objectiveDomesticPremiumNote,
  objectiveMa200Note,
  objectiveVolatilityNote,
  percentileBadgeText,
  pillarDisplayName,
  realYieldLevelColorToken,
  realYieldLevelLabel,
  realYieldLevelNote,
  regimeColorToken,
  regimeLabel,
  resolveDisplayedChanges,
  resolveDisplayedPercentile,
  sectionScorePresentation,
  temperatureColorToken,
  temperatureLevelFromScore,
  temperatureLevelLabel,
} from "../src/utils/macro/presentation";
import type {
  MacroIndicatorSection,
  MacroIndicatorSummary,
  MacroRegimeKind,
  MacroTemperatureLevel,
  MacroTemperatureReport,
  MacroTreasuryReport,
} from "../src/types/macro";

describe("黄金温度 5 档语义与边界", () => {
  it("按分值准确划分 5 档并夹紧到 0~100", () => {
    expect(clampedTemperatureScore(-12)).toBe(0);
    expect(clampedTemperatureScore(128)).toBe(100);
    expect(clampedTemperatureScore(Number.NaN)).toBe(0);

    expect(temperatureLevelFromScore(5)).toBe("freezing");
    expect(temperatureLevelFromScore(20)).toBe("cool");
    expect(temperatureLevelFromScore(45)).toBe("neutral");
    expect(temperatureLevelFromScore(72)).toBe("warm");
    expect(temperatureLevelFromScore(92)).toBe("hot");
  });

  it("5 档语义文案与颜色 token 完整映射且拒绝投顾文案", () => {
    const levels: MacroTemperatureLevel[] = ["freezing", "cool", "neutral", "warm", "hot"];
    const expectedLabels = ["极冷区间", "偏冷区间", "中性区间", "偏热区间", "极热区间"];
    levels.forEach((level, idx) => {
      expect(temperatureLevelLabel(level)).toBe(expectedLabels[idx]);
      expect(temperatureColorToken(level)).toContain("--gold-color-temp-");
    });
    // 含投顾词的 fallback 必须被过滤回客观文案
    expect(temperatureLevelLabel("cool", "建议逢低加仓")).toBe("偏冷区间");
    expect(containsAdvisoryTerms("逢低分批定投")).toBe(true);
    expect(containsAdvisoryTerms("交易拥挤度处于近 3 年中位")).toBe(false);
  });

  it("冷启动无观测数据时判定为不可用，不误报有效温度", () => {
    const baseReport: MacroTemperatureReport = {
      as_of: "",
      model_version: "v2",
      degraded: true,
      missing_factors: ["trend_momentum"],
      score: 50,
      level: "neutral",
      level_label: "中性区间",
      change_1d: null,
      change_5d: null,
      volatility_alert: false,
      volatility_note: "",
      macro_regime: { score: 65, regime: "tailwind", label: "支撑偏强", summary: "" },
      action_guide: {
        signal: "neutral",
        title: "",
        summary: "",
        dca_multiplier: 1,
        dca_label: "",
        ma200_deviation_pct: null,
        ma200_note: "",
        domestic_premium_pct: null,
        domestic_premium_note: "",
        disclaimer: "",
      },
      dimensions: [],
    };
    expect(hasAvailableTemperatureData(baseReport)).toBe(false);
    expect(
      hasAvailableTemperatureData({
        ...baseReport,
        as_of: "2026-04-01",
        dimensions: [
          {
            key: "trend_momentum",
            name: "趋势与动量",
            weight: 0.3,
            score: 68,
            available: false,
            status: "warm",
            summary: "",
            metrics: {},
          },
        ],
      }),
    ).toBe(false);
    expect(
      hasAvailableTemperatureData({
        ...baseReport,
        as_of: "2026-04-01",
        dimensions: [
          {
            key: "trend_momentum",
            name: "趋势与动量",
            weight: 0.3,
            score: 68,
            available: true,
            status: "warm",
            summary: "",
            metrics: {},
          },
        ],
      }),
    ).toBe(true);
  });
});

describe("长期宏观背景与短长双周期对照", () => {
  it("长期 3 态文案与颜色正确映射", () => {
    expect(regimeLabel("tailwind")).toBe("支撑偏强");
    expect(regimeLabel("neutral")).toBe("背景中性");
    expect(regimeLabel("headwind")).toBe("支撑偏弱");
    expect(regimeColorToken("tailwind")).toBe("var(--gold-color-accent)");
    expect(regimeColorToken("headwind")).toBe("var(--gold-color-temp-freezing)");
  });

  it("15 种短长双周期组合均生成稳定客观总结且不含投顾词", () => {
    const levels: MacroTemperatureLevel[] = ["freezing", "cool", "neutral", "warm", "hot"];
    const regimes: MacroRegimeKind[] = ["tailwind", "neutral", "headwind"];

    const patterns = new Set<string>();
    for (const level of levels) {
      for (const regime of regimes) {
        const result = buildDualHorizonSummary(level, 55, regime, 72);
        expect(result.combinedPatternLabel.length).toBeGreaterThan(0);
        expect(result.combinedSummary.length).toBeGreaterThan(10);
        expect(containsAdvisoryTerms(result.combinedSummary)).toBe(false);
        expect(containsAdvisoryTerms(result.shortTermDetailNote)).toBe(false);
        expect(containsAdvisoryTerms(result.longTermDetailNote)).toBe(false);
        patterns.add(result.combinedPatternLabel);
      }
    }
    expect(patterns.size).toBe(15);
    expect(buildDualHorizonSummary("cool", 28.4, "tailwind", 76.2).combinedPatternLabel).toBe("短冷长强");
    expect(buildDualHorizonSummary("neutral", 50, "neutral", 50).combinedPatternLabel).toBe("双端中性");
    expect(buildDualHorizonSummary("hot", 88, "headwind", 22).combinedPatternLabel).toBe("过热长弱");
  });

  it("正交五支柱名称、陈旧与缺失标记格式化准确", () => {
    const pillar = {
      key: "cb_gold_net",
      name: "",
      weight: 0.25,
      score: 82.4,
      available: true,
      stale: false,
      value: 1037,
      unit: "tons",
      as_of: "2025-12-31",
      note: "",
    };
    expect(pillarDisplayName(pillar)).toBe("全球央行净购金");
    expect(formatPillarWeight(pillar.weight)).toBe("25%");
    expect(formatPillarScore(pillar)).toBe("82.4");
    expect(isPillarStale(pillar, { score: 70, regime: "tailwind", label: "", summary: "", stale_pillars: ["cb_gold_net"] })).toBe(true);
    expect(formatPillarScore({ available: false, score: 50 })).toBe("—");
  });

  it("过滤服务端旧版投顾文案并保留默认免责声明", () => {
    const report: MacroTemperatureReport = {
      as_of: "2026-04-01",
      model_version: "v2",
      degraded: false,
      missing_factors: [],
      score: 74,
      level: "warm",
      level_label: "偏热区间",
      change_1d: 1.5,
      change_5d: -2.3,
      volatility_alert: true,
      volatility_note: "建议减仓止盈控制仓位",
      macro_regime: { score: 78, regime: "tailwind", label: "支撑偏强", summary: "长期偏强" },
      action_guide: {
        signal: "warm",
        title: "",
        summary: "",
        dca_multiplier: 1,
        dca_label: "",
        ma200_deviation_pct: 12.5,
        ma200_note: "不适合追高买入",
        domestic_premium_pct: -0.45,
        domestic_premium_note: "便宜适合抄底",
        disclaimer: "",
      },
      dimensions: [
        {
          key: "trend_momentum",
          name: "趋势与动量",
          weight: 0.3,
          score: 74,
          available: true,
          status: "warm",
          summary: "",
          metrics: { ma200_deviation_pct: 12.5, rsi14: 66.2 },
        },
      ],
    };

    expect(dualHorizonSummaryForReport(report).combinedPatternLabel).toBe("短热长强");
    expect(containsAdvisoryTerms(objectiveVolatilityNote(report))).toBe(false);
    expect(objectiveMa200Note(report.action_guide)).toBe("200日均线偏离 +12.50%");
    expect(objectiveDomesticPremiumNote(report.action_guide)).toBe("上海金溢价率 -0.45%");
    expect(objectiveDisclaimer(report.action_guide)).toBe(DEFAULT_MACRO_DISCLAIMER);
    expect(dimensionMetricEntries(report.dimensions[0])).toEqual([
      { key: "ma200_deviation_pct", label: "200日均线偏离", valueText: "+12.50%" },
      { key: "rsi14", label: "14日 RSI", valueText: "66.20" },
    ]);
  });
});

describe("美债财政压力 5 档、实际利率 3 档与 COT 4 档", () => {
  it("财政压力 5 档与实际利率 3 档标签和颜色正确", () => {
    expect(fiscalLevelLabel("low")).toBe("压力偏低");
    expect(fiscalLevelLabel("moderate")).toBe("温和区间");
    expect(fiscalLevelLabel("elevated")).toBe("压力偏高");
    expect(fiscalLevelLabel("high")).toBe("高压区间");
    expect(fiscalLevelLabel("extreme")).toBe("极高压力");
    expect(fiscalLevelLabel(null)).toBe("待同步");
    expect(fiscalLevelColorToken("extreme")).toBe("var(--gold-color-temp-hot)");

    expect(realYieldLevelLabel("low")).toBe("实际利率偏低");
    expect(realYieldLevelLabel("moderate")).toBe("实际利率温和");
    expect(realYieldLevelLabel("high")).toBe("实际利率偏高");
    expect(realYieldLevelLabel(undefined)).toBe("待同步");
    expect(realYieldLevelColorToken("low")).toBe("var(--gold-color-temp-cool)");
    expect(realYieldLevelNote("high", 2.15)).toContain("2.15%");
  });

  it("美债财政驱动项缺赤字率时优雅回退国债总规模，缺数不补算", () => {
    const report: MacroTreasuryReport = {
      as_of: "2026-04-01",
      summary: {
        total_debt_trillion_usd: 36.24,
        debt_change_yoy_trillion: 1.85,
        debt_to_gdp_pct: 123.4,
        interest_to_revenue_pct: null,
        fiscal_stress_score: 72.5,
        fiscal_level: "high",
        real_yield_level: "high",
        yield_10y_nominal_pct: 4.35,
        yield_2y_nominal_pct: 4.02,
        spread_10y_2y_pct: 0.33,
        yield_10y_real_pct: 2.05,
        breakeven_10y_pct: 2.3,
        tlt_price: 91.2,
        gold_impact_note: "美债压力偏高",
      },
      cards: [],
      debt_series: [],
      real_yield_series: [],
      nominal_yield_series: [],
    };
    const drivers = buildTreasuryPressureDrivers(report);
    expect(drivers.map((d) => d.id)).toEqual(["debt_to_gdp", "interest_to_revenue", "total_debt"]);
    expect(drivers[0].valueText).toBe("123.40%");
    expect(drivers[1].valueText).toBe("—");
    expect(drivers[1].hasValue).toBe(false);
    expect(drivers[2].valueText).toBe("$36.24 万亿");
  });

  it("COT 4 档拥挤度、手数与公吨格式化正确且缺数返回 —", () => {
    expect(cotCrowdingLabel("low")).toBe("筹码偏轻");
    expect(cotCrowdingLabel("neutral")).toBe("中性均衡");
    expect(cotCrowdingLabel("elevated")).toBe("多头偏拥挤");
    expect(cotCrowdingLabel("extreme")).toBe("极度拥挤");
    expect(cotCrowdingColorToken("extreme")).toBe("var(--gold-color-temp-hot)");

    expect(formatContracts(185400, true)).toBe("+18.54 万手");
    expect(formatContracts(-8500, true)).toBe("-8500 手");
    expect(formatContracts(null)).toBe("—");
    expect(formatTonnes(576.64)).toBe("576.6 吨");
    expect(formatTonnes(undefined)).toBe("—");
  });
});

describe("通用指标格式化、缺数兜底、分位与降采样", () => {
  it("所有格式化函数在 null/undefined/NaN 时一律返回 —", () => {
    expect(formatScore(null)).toBe("—");
    expect(formatSignedPoints(undefined)).toBe("—");
    expect(formatPercent(Number.NaN)).toBe("—");
    expect(formatTrillionUSD(null)).toBe("—");
    expect(formatValue(null, "usd")).toBe("—");
    expect(formatDelta(undefined, "%")).toBe("—");
    expect(percentileBadgeText(null)).toBe("分位待积累");
  });

  it("指标变化与分位优先消费新契约并兼容旧字段回退", () => {
    const legacyIndicator: MacroIndicatorSummary = {
      series_id: "DFII10",
      name_zh: "10Y TIPS 实际收益率",
      section: "opportunity_cost",
      unit: "%",
      frequency: "daily",
      source: "fred",
      gold_relation: "negative",
      plain_note: "实际利率越高黄金机会成本越大",
      latest_date: "2026-04-01",
      latest_value: 2.05,
      change_5d: 0.08,
      change_20d: -0.12,
      change_3m: 0.2,
      change_yoy: 0.35,
      percentile_3y: 78.4,
      sparkline: [1.8, 1.9, 2.05],
    };

    const changes = resolveDisplayedChanges(legacyIndicator);
    expect(changes.map((c) => c.window)).toEqual(["5d", "20d", "3m", "yoy"]);
    expect(resolveDisplayedPercentile(legacyIndicator)).toEqual({
      value: 78.4,
      window: "3y",
      label: "3年分位 78%",
    });

    const newIndicator: MacroIndicatorSummary = {
      ...legacyIndicator,
      percentile_window: "10y",
      percentile_value: 91.2,
      change_periods: [{ window: "1m", label_zh: "较上月", value: 0.15, base_date: "2026-03-01" }],
    };
    expect(resolveDisplayedChanges(newIndicator)).toHaveLength(1);
    expect(resolveDisplayedPercentile(newIndicator).label).toBe("10年分位 91%");
  });

  it("板块评分展示区分顺风分位、动量热度与跨资产对比", () => {
    const momentumSec: MacroIndicatorSection = {
      id: "precious_metals",
      kind: "momentum",
      score: 68.4,
      level: "warm",
      score_basis: "momentum",
      name_zh: "贵金属热度",
      description: "",
      indicators: [],
    };
    const tailwindSec: MacroIndicatorSection = {
      id: "treasury_fiscal",
      kind: "percentile",
      score: 81.2,
      level: "hot",
      score_basis: "gold_tailwind_percentile",
      name_zh: "美债与财政",
      description: "",
      indicators: [],
    };
    expect(sectionScorePresentation(momentumSec).scoreText).toBe("68.4°");
    expect(sectionScorePresentation(momentumSec).basisLabel).toBe("短期热度");
    expect(sectionScorePresentation(tailwindSec).scoreText).toBe("81.2%");
    expect(sectionScorePresentation(tailwindSec).basisLabel).toBe("顺风分位");
  });

  it("Sparkline 归一化与极值保留降采样不丢端点与极值", () => {
    expect(normalizedSparkline([10, 10, 10])).toEqual([0.5, 0.5, 0.5]);
    expect(normalizedSparkline([10, 20, 30])).toEqual([0, 0.5, 1]);

    const series = Array.from({ length: 300 }, (_, i) => ({
      i,
      v: i === 123 ? 999 : i === 210 ? -50 : Math.sin(i / 10),
    }));
    const sampled = downsampleSeries(series, 60, (item) => item.v);
    expect(sampled.length).toBeLessThanOrEqual(62);
    expect(sampled[0].i).toBe(0);
    expect(sampled[sampled.length - 1].i).toBe(299);
    expect(sampled.some((p) => p.v === 999)).toBe(true);
    expect(sampled.some((p) => p.v === -50)).toBe(true);
  });
});
