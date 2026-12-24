/**
 * mock 行情数据。
 * 仅在 VITE_USE_MOCK=true 时使用，字段与真实后端契约一致，
 * 不得回落真实服务器。
 */
import { isPreview } from "@/config/preview";
import type { GoldQuote, GoldRealtime, MarketSeries, MarketSyncPage } from "@/types/market";

/** 固定基准时间，保证 mock 输出可重复。 */
const MOCK_NOW = isPreview ? Date.now() : Date.UTC(2026, 0, 2, 8, 0, 0);
const MOCK_USD_CNY = 7.1084;

const MOCK_PRICE: Record<MarketSeries, number> = {
  xauusd: 4288.66,
  au9999: 968.42,
};

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

export function mockQuote(series: MarketSeries): GoldQuote {
  const price = MOCK_PRICE[series];
  const prevClose = price * 0.994;
  const cnyPerGram = series === "au9999" ? price : (price * MOCK_USD_CNY) / 31.1034768;
  const intlCny = (MOCK_PRICE.xauusd * MOCK_USD_CNY) / 31.1034768;
  const factor = series === "au9999" ? 1 : MOCK_USD_CNY / 31.1034768;
  const openCny = price * 0.996 * factor;
  const highCny = price * 1.007 * factor;
  const lowCny = price * 0.993 * factor;
  const prevCny = prevClose * factor;
  const diffCny = cnyPerGram - prevCny;
  const pct = (diffCny / prevCny) * 100;
  const spread = series === "au9999" ? cnyPerGram - intlCny : null;
  const spreadPct = spread !== null ? (spread / intlCny) * 100 : null;
  return {
    symbol: series === "au9999" ? "AU9999" : "XAUUSD",
    price,
    open: price * 0.996,
    high: price * 1.007,
    low: price * 0.993,
    prev_close: prevClose,
    change: price - prevClose,
    change_percent: ((price - prevClose) / prevClose) * 100,
    usd_cny: MOCK_USD_CNY,
    cny_per_gram: cnyPerGram,
    source_time: iso(MOCK_NOW - 60_000),
    display: {
      open: openCny,
      high: highCny,
      low: lowCny,
      session: { close: prevCny, change: diffCny, percent: pct },
      day: { close: prevCny, change: diffCny, percent: pct },
      international: series === "au9999" ? intlCny : cnyPerGram,
      spread,
      spread_pct: spreadPct,
    },
  };
}

export function mockRealtime(series: MarketSeries): GoldRealtime {
  const base = MOCK_PRICE[series];
  // 五秒采样，覆盖二十分钟窗口
  const points = [];
  for (let secondsAgo = 1200; secondsAgo >= 0; secondsAgo -= 5) {
    const time = MOCK_NOW - secondsAgo * 1000;
    // 固定形状的模拟分时，末点与报价一致。
    const t = secondsAgo / 1200;
    const drift = base * (-0.0046 * t + 0.0012 * Math.sin(t * 13) + 0.00051 * Math.sin(t * 39)
      + 0.00028 * Math.sin(t * 93) + 0.00016 * Math.sin(t * 187) + 0.00011 * Math.sin(t * 481));
    points.push({
      time: iso(time),
      source_time: iso(time - 60_000),
      price: series === "au9999" ? base + drift : (base + drift) * (MOCK_USD_CNY / 31.1034768),
    });
  }
  return {
    symbol: series === "au9999" ? "AU9999" : "XAUUSD",
    unit: "CNY/g",
    interval_seconds: 5,
    window_seconds: 1200,
    points,
  };
}

/** 增量同步 mock：首次返回完整快照，之后按 cursor 返回空增量。 */
const mockCursors = new Map<MarketSeries, string>();

export function mockMarketSync(series: MarketSeries, cursor: string | undefined): MarketSyncPage {
  const unit = series === "au9999" ? "CNY/g" : "USD/troy_oz";
  const nextCursor = isPreview ? `preview06-${series}-${iso(MOCK_NOW).slice(0, 10)}` : `mock-${series}-1`;
  if (isPreview && cursor !== nextCursor) {
    const points = Array.from({ length: 1096 }, (_, index) => {
      const days = 1095 - index;
      const close = MOCK_PRICE[series] * (1 - days * 0.00042 - 0.044 * Math.sin(days / 31)
        + 0.018 * Math.sin(days / 7) - 0.009 * Math.sin(days * 1.86));
      return { date: iso(MOCK_NOW - days * 86400000).slice(0, 10), granularity: "daily" as const,
        open: close * (1 - 0.005 * Math.cos(days)), high: close * 1.008, low: close * 0.991,
        close, source: series === "au9999" ? "sge" : "sina", deleted: false };
    });
    const weekdays = points.filter(point => {
      const weekday = new Date(point.date).getUTCDay();
      return weekday !== 0 && weekday !== 6;
    });
    return { series, unit, cursor: nextCursor, reset: true, points: weekdays };
  }
  if (!cursor) {
    mockCursors.set(series, nextCursor);
    const points =
      series === "xauusd"
        ? [
            { date: "2015-07-01", granularity: "annual" as const, open: 1, high: 1, low: 1, close: 1160.5, source: "usgs", deleted: false },
            { date: "2026-01-02", granularity: "daily" as const, open: 1, high: 1, low: 1, close: 4288.66, source: "sina", deleted: false },
          ]
        : [
            { date: "2026-01-02", granularity: "daily" as const, open: 1, high: 1, low: 1, close: 968.42, source: "sge", deleted: false },
          ];
    return { series, unit, cursor: nextCursor, reset: true, points };
  }
  return { series, unit, cursor: nextCursor, reset: false, points: [] };
}
