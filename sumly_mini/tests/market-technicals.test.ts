import { describe, expect, it } from "bun:test";
import type { ChartPoint, GoldQuote, MarketRegime, TechnicalPoint } from "../src/types/market";
import { displayUnitFactor, parseDateKey } from "../src/utils/market/conversion";
import { buildQuoteDisplayView, formatCnyDash, formatSignedNumber } from "../src/utils/market/quoteDisplay";
import {
  buildIndicatorPlot,
  buildRegimePresentation,
  computeRegimeBoxGeometry,
  emptyTechnicalSelection,
  expandPriceDomainForBox,
  extractTechnicalValues,
  oscillatorRegimeBadge,
  sanitizeTechnicalSelection,
  toggleTechnicalSelection,
} from "../src/utils/market/technicals";
import { formatChartPointTime } from "../src/utils/market/timing";

describe("技术指标选择与单位折算", () => {
  it("主图单选互斥，副图最多选 2 个", () => {
    let sel = emptyTechnicalSelection();
    sel = toggleTechnicalSelection(sel, "MA");
    expect(sel).toEqual({ main: "MA", panels: [] });

    sel = toggleTechnicalSelection(sel, "BOLL");
    expect(sel).toEqual({ main: "BOLL", panels: [] });

    sel = toggleTechnicalSelection(sel, "BOLL");
    expect(sel).toEqual({ main: null, panels: [] });

    sel = toggleTechnicalSelection(sel, "MACD");
    sel = toggleTechnicalSelection(sel, "RSI");
    sel = toggleTechnicalSelection(sel, "KDJ"); // 超出上限 2，忽略
    expect(sel.panels).toEqual(["MACD", "RSI"]);

    sel = toggleTechnicalSelection(sel, "MACD");
    sel = toggleTechnicalSelection(sel, "KDJ");
    expect(sel.panels).toEqual(["RSI", "KDJ"]);
  });

  it("sanitizeTechnicalSelection 清理非法持久化数据", () => {
    expect(sanitizeTechnicalSelection({ main: "KDJ", panels: ["MACD", "RSI", "KDJ", "MA"] })).toEqual({
      main: null,
      panels: ["MACD", "RSI"],
    });
    expect(sanitizeTechnicalSelection(null)).toEqual(emptyTechnicalSelection());
  });

  it("折算 MA/BOLL/MACD 但不折算 RSI 与 KDJ", () => {
    const point: TechnicalPoint = {
      date: "2026-03-10",
      ma5: 3000,
      ma10: 2980,
      ma20: 2950,
      boll: [3100, 3000, 2900],
      macd: [12, 10, 4],
      rsi: 62.5,
      kdj: [78, 70, 94],
    };
    const factor = displayUnitFactor("international", 7.2);
    expect(factor).toBeCloseTo(7.2 / 31.1034768, 8);

    const ma = extractTechnicalValues(point, "MA", factor);
    expect(ma[0]).toBeCloseTo(3000 * factor, 6);
    expect(ma[2]).toBeCloseTo(2950 * factor, 6);

    const boll = extractTechnicalValues(point, "BOLL", factor);
    expect(boll[0]).toBeCloseTo(3100 * factor, 6);

    const macd = extractTechnicalValues(point, "MACD", factor);
    expect(macd[2]).toBeCloseTo(4 * factor, 6);

    expect(extractTechnicalValues(point, "RSI", factor)).toEqual([62.5]);
    expect(extractTechnicalValues(point, "KDJ", factor)).toEqual([78, 70, 94]);

    // 汇率不可用时价格类指标返回全 null，KDJ/RSI 仍可展示
    expect(extractTechnicalValues(point, "MA", 0)).toEqual([null, null, null]);
    expect(extractTechnicalValues(point, "RSI", 0)).toEqual([62.5]);
  });

  it("buildIndicatorPlot 生成对齐曲线、图例读数与参考线", () => {
    const t1 = parseDateKey("2026-03-01");
    const t2 = parseDateKey("2026-03-02");
    const visible: ChartPoint[] = [
      { time: t1, price: 680, granularity: "daily", source: "sge" },
      { time: t2, price: 685, granularity: "daily", source: "sge" },
    ];
    const map: Record<string, TechnicalPoint> = {
      "2026-03-01": { date: "2026-03-01", ma5: 678, ma10: 675, ma20: 670, boll: null, macd: [1.2, 0.8, 0.8], rsi: 55, kdj: [60, 58, 64] },
      "2026-03-02": { date: "2026-03-02", ma5: 682, ma10: 677, ma20: 672, boll: null, macd: [1.5, 1.0, 1.0], rsi: 61, kdj: [72, 65, 86] },
    };

    const macdPlot = buildIndicatorPlot("MACD", visible, map, 1);
    expect(macdPlot.referenceLevels).toEqual([0]);
    expect(macdPlot.legendValues).toEqual([1.5, 1.0, 1.0]);

    const rsiPlot = buildIndicatorPlot("RSI", visible, map, 1, t1);
    expect(rsiPlot.referenceLevels).toEqual([30, 70]);
    expect(rsiPlot.legendValues).toEqual([55]);
    expect(rsiPlot.domain.min).toBeLessThanOrEqual(0);
    expect(rsiPlot.domain.max).toBeGreaterThanOrEqual(100);

    const kdjPlot = buildIndicatorPlot("KDJ", visible, map, 1);
    expect(kdjPlot.referenceLevels).toEqual([20, 80]);
  });
});

describe("走势形态（regime）与箱体几何", () => {
  const rangingRegime: MarketRegime = {
    state: "ranging",
    window_days: 20,
    as_of_date: "2026-03-20",
    adx14: 15.2,
    efficiency_ratio: 0.21,
    box_start_date: "2026-03-01",
    box_end_date: "2026-03-20",
    box_low: 670,
    box_high: 695,
    box_width_pct: 3.73,
    breakout_direction: "none",
    oscillator_suitability: "high",
  };

  it("箱体震荡形态返回正确标题、箱体区间与 KDJ/RSI 语境徽章", () => {
    const pres = buildRegimePresentation(rangingRegime, 1);
    expect(pres?.stateTitle).toBe("箱体震荡");
    expect(pres?.windowTitle).toBe("近 20 日");
    expect(pres?.bannerDetail).toBe("¥670.00–695.00");
    expect(pres?.canShowBox).toBe(true);
    expect(oscillatorRegimeBadge(rangingRegime, "KDJ")).toEqual({
      text: "箱体震荡 · 参考度高",
      tone: "favorable",
    });
    expect(oscillatorRegimeBadge(rangingRegime, "MACD")).toBeNull();
  });

  it("向上破箱与单边形态文案准确，未知形态返回 null", () => {
    const breakout = buildRegimePresentation({ ...rangingRegime, breakout_direction: "up" }, 1);
    expect(breakout?.bannerDetail).toBe("已向上突破箱体");
    expect(breakout?.isBreakout).toBe(true);

    const up = buildRegimePresentation(
      { ...rangingRegime, state: "trending_up", adx14: 34.6, oscillator_suitability: "low" },
      1,
    );
    expect(up?.stateTitle).toBe("单边偏强");
    expect(up?.bannerDetail).toBe("ADX 34.6");
    expect(up?.canShowBox).toBe(false);
    expect(oscillatorRegimeBadge(up?.regime, "RSI")).toEqual({
      text: "单边易钝化",
      tone: "weak",
    });

    expect(buildRegimePresentation({ ...rangingRegime, state: "unknown" }, 1)).toBeNull();
  });

  it("箱体几何归一化坐标与价格轴扩展正确", () => {
    const xDomain = { start: parseDateKey("2026-02-20"), end: parseDateKey("2026-03-20") };
    const expanded = expandPriceDomainForBox({ min: 680, max: 690 }, rangingRegime, xDomain, "linear", 1);
    expect(expanded.min).toBeLessThan(670);
    expect(expanded.max).toBeGreaterThan(695);

    const geom = computeRegimeBoxGeometry(rangingRegime, xDomain, expanded, "linear", 1);
    expect(geom).not.toBeNull();
    expect(geom!.startFraction).toBeGreaterThan(0);
    expect(geom!.endFraction).toBeCloseTo(1, 5);
    expect(geom!.topFraction).toBeLessThan(geom!.bottomFraction);
    expect(geom!.highVisible).toBe(true);
    expect(geom!.lowVisible).toBe(true);
  });
});

describe("quote.display 消费与选点时间格式化", () => {
  it("优先消费 quote.display，缺数返回 null 不补算", () => {
    const quote: GoldQuote = {
      symbol: "AU9999",
      price: 688.5,
      open: 680,
      high: 690,
      low: 678,
      prev_close: 682,
      change: 6.5,
      change_percent: 0.95,
      usd_cny: 7.215,
      cny_per_gram: 688.5,
      source_time: "2026-03-20T14:30:00Z",
      display: {
        open: 681.2,
        high: 690.4,
        low: null,
        day: { close: 682.1, change: 6.4, percent: 0.94 },
        session: { close: 683.0, change: 5.5, percent: 0.81 },
        spread: 4.25,
        spread_pct: 0.62,
      },
    };
    const view = buildQuoteDisplayView(quote, "domestic");
    expect(view.openCny).toBe(681.2);
    expect(view.prevCloseCny).toBe(682.1);
    expect(view.highCny).toBe(690.4);
    expect(view.lowCny).toBeNull();
    expect(formatCnyDash(view.lowCny)).toBe("—");
    expect(view.changeCny).toBe(6.4);
    expect(view.spread).toEqual({
      spreadCny: 4.25,
      spreadPct: 0.62,
      isPremium: true,
      label: "国内溢价",
    });
    expect(formatSignedNumber(-0.001)).toBe("0.00");
  });

  it("选点时间不再输出原始时间戳", () => {
    const dailyText = formatChartPointTime({
      time: parseDateKey("2026-03-20"),
      granularity: "daily",
    });
    expect(dailyText).toBe("2026-03-20 · 收盘");

    const rtText = formatChartPointTime({
      time: Date.UTC(2026, 2, 20, 6, 15, 30),
      granularity: "realtime",
    });
    expect(rtText).toMatch(/^\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  });
});
