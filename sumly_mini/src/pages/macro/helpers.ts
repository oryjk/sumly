/**
 * 宏观看板与指标详情页局部纯函数：URL 参数解析、Canvas 曲线序列构造与区间极值计算。
 */
import type {
  MacroCotPoint,
  MacroDashboardTab,
  MacroDateValuePoint,
  MacroTemperatureHistoryPoint,
} from "@/types/macro";
import {
  downsampleSeries,
  formatContracts,
  formatPercent,
  formatScore,
  formatTrillionUSD,
  formatValue,
} from "@/utils/macro/presentation";

export interface ChartPointItem {
  date: string;
  value: number;
}

export interface ChartSeriesInput {
  key: string;
  label: string;
  color: string;
  points: ChartPointItem[];
  axis?: "primary" | "secondary";
  fillArea?: boolean;
  lineWidth?: number;
}

export interface ChartHorizontalLine {
  value: number;
  color: string;
  label?: string;
  axis?: "primary" | "secondary";
}

export interface SeriesMinMax {
  min: MacroDateValuePoint;
  max: MacroDateValuePoint;
}

export function parseDashboardTab(raw: unknown): MacroDashboardTab {
  if (typeof raw !== "string") return "temperature";
  const normalized = raw.trim().toLowerCase();
  if (normalized === "treasury" || normalized === "panorama" || normalized === "temperature") {
    return normalized;
  }
  return "temperature";
}

export function buildTemperatureHistoryChartSeries(points: MacroTemperatureHistoryPoint[]): {
  series: ChartSeriesInput[];
  dates: string[];
  rawByDate: Record<string, MacroTemperatureHistoryPoint>;
} {
  const valid = points.filter((p) => Boolean(p.date) && Number.isFinite(p.score));
  const sampled = downsampleSeries(valid, 140, (item) => item.score);
  const rawByDate: Record<string, MacroTemperatureHistoryPoint> = {};
  for (const item of sampled) {
    rawByDate[item.date] = item;
  }

  const tempPoints: ChartPointItem[] = sampled.map((p) => ({
    date: p.date,
    value: p.score,
  }));
  const goldPoints: ChartPointItem[] = sampled
    .filter((p): p is MacroTemperatureHistoryPoint & { gold_price_usd: number } =>
      typeof p.gold_price_usd === "number" && Number.isFinite(p.gold_price_usd),
    )
    .map((p) => ({
      date: p.date,
      value: p.gold_price_usd,
    }));

  const series: ChartSeriesInput[] = [
    {
      key: "temperature",
      label: "黄金温度",
      color: "#56b4e9",
      points: tempPoints,
      axis: "primary",
      fillArea: true,
      lineWidth: 2,
    },
  ];

  if (goldPoints.length > 0) {
    series.push({
      key: "gold_price",
      label: "国际金价",
      color: "#f2c512",
      points: goldPoints,
      axis: "secondary",
      fillArea: false,
      lineWidth: 1.8,
    });
  }

  return {
    series,
    dates: sampled.map((p) => p.date),
    rawByDate,
  };
}

export function buildDebtChartSeries(points: MacroDateValuePoint[]): ChartSeriesInput[] {
  const valid = points.filter((p) => Boolean(p.date) && Number.isFinite(p.value));
  const sampled = downsampleSeries(valid, 140, (item) => item.value);
  return [
    {
      key: "debt",
      label: "美债总规模",
      color: "#f2c512",
      points: sampled,
      axis: "primary",
      fillArea: true,
      lineWidth: 2,
    },
  ];
}

export function buildYieldChartSeries(
  realSeries: MacroDateValuePoint[],
  nominalSeries: MacroDateValuePoint[],
): ChartSeriesInput[] {
  const realValid = downsampleSeries(
    realSeries.filter((p) => Boolean(p.date) && Number.isFinite(p.value)),
    140,
    (item) => item.value,
  );
  const nominalValid = downsampleSeries(
    nominalSeries.filter((p) => Boolean(p.date) && Number.isFinite(p.value)),
    140,
    (item) => item.value,
  );
  const result: ChartSeriesInput[] = [];
  if (nominalValid.length > 0) {
    result.push({
      key: "nominal",
      label: "10Y 名义",
      color: "#56b4e9",
      points: nominalValid,
      axis: "primary",
      lineWidth: 1.8,
    });
  }
  if (realValid.length > 0) {
    result.push({
      key: "real",
      label: "10Y 实际",
      color: "#f2c512",
      points: realValid,
      axis: "primary",
      lineWidth: 2,
    });
  }
  return result;
}

export function buildCotChartSeries(points: MacroCotPoint[]): {
  series: ChartSeriesInput[];
  byDate: Record<string, MacroCotPoint>;
} {
  const valid = points.filter(
    (p) => Boolean(p.date) && Number.isFinite(p.mm_net) && Number.isFinite(p.swap_net),
  );
  const sampled = downsampleSeries(valid, 140, (item) => item.mm_net);
  const byDate: Record<string, MacroCotPoint> = {};
  for (const item of sampled) {
    byDate[item.date] = item;
  }

  return {
    series: [
      {
        key: "mm_net",
        label: "基金净多",
        color: "#ff5d5d",
        points: sampled.map((p) => ({ date: p.date, value: p.mm_net })),
        axis: "primary",
        lineWidth: 2,
      },
      {
        key: "swap_net",
        label: "Swap 净头寸",
        color: "#56b4e9",
        points: sampled.map((p) => ({ date: p.date, value: p.swap_net })),
        axis: "primary",
        lineWidth: 1.8,
      },
    ],
    byDate,
  };
}

export function buildIndicatorDetailSeries(points: MacroDateValuePoint[]): ChartSeriesInput[] {
  const valid = points.filter((p) => Boolean(p.date) && Number.isFinite(p.value));
  const sampled = downsampleSeries(valid, 160, (item) => item.value);
  return [
    {
      key: "indicator",
      label: "历史数值",
      color: "#f2c512",
      points: sampled,
      axis: "primary",
      fillArea: true,
      lineWidth: 2,
    },
  ];
}

export function computeSeriesMinMax(points: MacroDateValuePoint[]): SeriesMinMax | null {
  const valid = points.filter((p) => Boolean(p.date) && Number.isFinite(p.value));
  if (valid.length === 0) return null;
  let min = valid[0];
  let max = valid[0];
  for (const item of valid) {
    if (item.value < min.value) min = item;
    if (item.value > max.value) max = item;
  }
  return { min, max };
}

export function formatAxisTick(value: number, kind: "score" | "usd" | "trillion" | "percent" | "contracts" | "unit", unit = ""): string {
  if (!Number.isFinite(value)) return "—";
  switch (kind) {
    case "score":
      return `${Math.round(value)}°`;
    case "usd":
      return `$${Math.round(value)}`;
    case "trillion":
      return `$${value.toFixed(1)}T`;
    case "percent":
      return `${value.toFixed(1)}%`;
    case "contracts":
      if (Math.abs(value) >= 10_000) return `${(value / 10_000).toFixed(1)}万`;
      return `${Math.round(value)}`;
    case "unit": {
      const normalized = unit.trim().toLowerCase();
      if (normalized === "%" || normalized === "percent") return `${value.toFixed(1)}%`;
      if (normalized === "trillion_usd") return `$${value.toFixed(1)}T`;
      if (normalized === "contracts") return Math.abs(value) >= 10_000 ? `${(value / 10_000).toFixed(1)}万` : `${Math.round(value)}`;
      if (Math.abs(value) >= 10_000) return `${(value / 1_000).toFixed(1)}k`;
      return value.toFixed(1);
    }
  }
}

export function formatTemperatureReadout(point: MacroTemperatureHistoryPoint | null): string {
  if (!point) return "";
  const parts = [point.date];
  if (typeof point.gold_price_usd === "number" && Number.isFinite(point.gold_price_usd)) {
    parts.push(`$${Math.round(point.gold_price_usd)}`);
  }
  parts.push(formatScore(point.score));
  return parts.join(" · ");
}

export function formatDebtReadout(date: string, value: number | null): string {
  return `${date} · ${formatTrillionUSD(value)}`;
}

export function formatYieldReadout(date: string, realVal: number | null, nominalVal: number | null): string {
  const parts = [date];
  if (realVal !== null) parts.push(`实 ${formatPercent(realVal)}`);
  if (nominalVal !== null) parts.push(`名 ${formatPercent(nominalVal)}`);
  return parts.join(" · ");
}

export function formatCotReadout(point: MacroCotPoint | null): string {
  if (!point) return "";
  return `${point.date} · 基金 ${formatContracts(point.mm_net, true)} · Swap ${formatContracts(point.swap_net, true)}`;
}

export function formatDetailReadout(date: string, value: number | null, unit: string): string {
  return `${date} · ${formatValue(value, unit)}`;
}
