/**
 * 黄金温度计与宏观看板接口封装（严格对齐 sumly_go/docs/openapi.yaml）。
 * 全部为公开只读接口，响应统一经 requestApi 解包 { code, message, data }。
 */
import { requestApi } from "@/utils/request";
import type {
  MacroExtendedRange,
  MacroGoldCotReport,
  MacroHistoryRange,
  MacroIndicatorDetail,
  MacroIndicatorsList,
  MacroTemperatureHistory,
  MacroTemperatureReport,
  MacroTreasuryReport,
} from "@/types/macro";

/** 确保响应 data 存在，缺失时抛出可读错误，不返回伪造默认值。 */
function requireData<T>(data: T | null | undefined, context: string): T {
  if (data === null || data === undefined) {
    throw new Error(`${context}响应缺少数据`);
  }
  return data;
}

/** 1. 获取黄金温度计（0-100°）与长期宏观背景快照。 */
export async function getMacroTemperature(): Promise<MacroTemperatureReport> {
  const data = await requestApi<MacroTemperatureReport>({
    url: "/macro/temperature",
  });
  return requireData(data, "黄金温度");
}

/** 2. 获取黄金温度与国际金价历史曲线。 */
export async function getMacroTemperatureHistory(
  range: MacroHistoryRange = "3y",
): Promise<MacroTemperatureHistory> {
  const data = await requestApi<MacroTemperatureHistory>({
    url: `/macro/temperature/history?range=${encodeURIComponent(range)}`,
  });
  return requireData(data, "黄金温度历史");
}

/** 3. 获取美国国债与利率专题看板。 */
export async function getMacroTreasury(
  range: MacroExtendedRange = "5y",
): Promise<MacroTreasuryReport> {
  const data = await requestApi<MacroTreasuryReport>({
    url: `/macro/treasury?range=${encodeURIComponent(range)}`,
  });
  return requireData(data, "美国国债专题");
}

/**
 * 4. 获取宏观全景板块指标列表。
 * 省略 section 时请求 view=panorama（对齐 iOS 1.0.11 全景顺风分位与动量板块契约）。
 */
export async function getMacroIndicators(section?: string): Promise<MacroIndicatorsList> {
  const trimmed = section?.trim() ?? "";
  const query = trimmed
    ? `?section=${encodeURIComponent(trimmed)}`
    : "?view=panorama";
  const data = await requestApi<MacroIndicatorsList>({
    url: `/macro/indicators${query}`,
  });
  return requireData(data, "宏观指标列表");
}

/** 5. 获取单个宏观指标详情与历史序列。 */
export async function getMacroIndicatorDetail(
  seriesId: string,
  range: MacroExtendedRange = "5y",
): Promise<MacroIndicatorDetail> {
  const trimmed = seriesId.trim();
  if (!trimmed) {
    throw new Error("宏观指标编号不能为空");
  }
  const data = await requestApi<MacroIndicatorDetail>({
    url: `/macro/indicators/${encodeURIComponent(trimmed)}?range=${encodeURIComponent(range)}`,
  });
  return requireData(data, "宏观指标详情");
}

/** 6. 获取 CFTC 黄金期货持仓报告（COT）。 */
export async function getMacroGoldCot(
  range: MacroHistoryRange = "3y",
): Promise<MacroGoldCotReport> {
  const data = await requestApi<MacroGoldCotReport>({
    url: `/macro/cot/gold?range=${encodeURIComponent(range)}`,
  });
  return requireData(data, "CFTC 黄金持仓");
}
