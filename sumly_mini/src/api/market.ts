/**
 * 行情接口封装。
 * 路径与后端 sumly_go 路由一致；响应统一消费 { code, message, data } envelope。
 * 国际与国内走不同端点：国内使用 instruments 路径。
 */
import { requestApi } from "@/utils/request";
import type {
  GoldQuote,
  GoldRealtime,
  MarketBasis,
  MarketSeries,
  MarketSyncPage,
  TechnicalSeries,
} from "@/types/market";

/** 口径对应的历史序列品种。 */
export function seriesOf(basis: MarketBasis): MarketSeries {
  return basis === "domestic" ? "au9999" : "xauusd";
}

/** 国内 Au99.99 走 instruments 端点，国际伦敦金走根路径。 */
function quotePath(basis: MarketBasis, suffix: "quote" | "realtime"): string {
  return basis === "domestic"
    ? `/market/gold/instruments/au9999/${suffix}`
    : `/market/gold/${suffix}`;
}

/** 确保响应 data 存在，缺失时抛出可读错误，不返回空壳对象。 */
function requireData<T>(data: T | null | undefined, context: string): T {
  if (data === null || data === undefined) {
    throw new Error(`${context}响应缺少数据`);
  }
  return data;
}

/** 拉取当前口径的报价。 */
export async function getGoldQuote(basis: MarketBasis): Promise<GoldQuote> {
  const data = await requestApi<GoldQuote>({ url: quotePath(basis, "quote") });
  return requireData(data, "报价");
}

/** 拉取以最后有效行情为终点的实时分时走势。 */
export async function getGoldRealtime(basis: MarketBasis): Promise<GoldRealtime> {
  const data = await requestApi<GoldRealtime>({
    url: quotePath(basis, "realtime"),
  });
  return requireData(data, "实时走势");
}

/** 拉取增量历史。首次省略 cursor，服务端返回完整快照。 */
export async function getMarketSync(series: MarketSeries, cursor?: string): Promise<MarketSyncPage> {
  const query = cursor ? `?series=${series}&cursor=${encodeURIComponent(cursor)}` : `?series=${series}`;
  const data = await requestApi<MarketSyncPage>({
    url: `/market/gold/sync${query}`,
  });
  return requireData(data, "历史同步");
}

/** 拉取已收盘日线技术指标与近 20 日走势形态（regime）。 */
export async function getTechnicals(basis: MarketBasis, limit = 365): Promise<TechnicalSeries> {
  const safeLimit = Number.isFinite(limit) ? Math.max(1, Math.min(10000, Math.floor(limit))) : 365;
  const series = seriesOf(basis);
  const data = await requestApi<TechnicalSeries>({
    url: `/market/gold/instruments/${series}/technicals?limit=${safeLimit}`,
  });
  return requireData(data, "技术指标");
}
