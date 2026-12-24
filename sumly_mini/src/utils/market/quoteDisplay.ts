/**
 * 报价展示模型（消费后端统一计算的 quote.display 人民币盘口与沪伦实时价差）。
 * 缺失字段严格返回 null（UI 展示 "—"），客户端不自行补算。
 */
import type { GoldQuote, MarketBasis, QuoteMove } from "@/types/market";

export interface QuoteSpreadView {
  spreadCny: number;
  spreadPct: number;
  isPremium: boolean;
  label: string;
}

export interface QuoteDisplayView {
  basis: MarketBasis;
  basisTitle: string;
  cnyPerGram: number | null;
  changeCny: number | null;
  changePercent: number | null;
  openCny: number | null;
  prevCloseCny: number | null;
  highCny: number | null;
  lowCny: number | null;
  spread: QuoteSpreadView | null;
  usdPerOz: number | null;
  usdCny: number | null;
}

function validPositive(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  return value;
}

function validFinite(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return null;
  }
  return value;
}

function pickMove(day: QuoteMove | null | undefined, session: QuoteMove | null | undefined): QuoteMove | null {
  const hasMoveData = (move: QuoteMove | null | undefined): move is QuoteMove =>
    Boolean(
      move &&
        (validPositive(move.close) !== null ||
          validFinite(move.change) !== null ||
          validFinite(move.percent) !== null),
    );
  if (hasMoveData(day)) return day;
  if (hasMoveData(session)) return session;
  return null;
}

function extractSpread(quote: GoldQuote | null | undefined): QuoteSpreadView | null {
  const display = quote?.display;
  if (!display) return null;
  const spreadCny = validFinite(display.spread);
  const spreadPct = validFinite(display.spread_pct);
  if (spreadCny === null || spreadPct === null) return null;
  const isPremium = spreadCny >= 0;
  return {
    spreadCny,
    spreadPct,
    isPremium,
    label: isPremium ? "国内溢价" : "国内折价",
  };
}

/**
 * 构建首页报价与盘口展示视图。
 * 盘口四格与涨跌优先消费 quote.display；缺数返回 null，不自行换算或补算。
 * @param quote 当前口径最新报价
 * @param basis 当前口径
 * @param fallbackSpreadQuote 可选兜底报价（例如已缓存的国内 Au99.99 报价，用于在国际口径下展示沪伦价差）
 */
export function buildQuoteDisplayView(
  quote: GoldQuote | null,
  basis: MarketBasis,
  fallbackSpreadQuote: GoldQuote | null = null,
): QuoteDisplayView {
  const basisTitle = basis === "domestic" ? "国内 Au99.99" : "国际伦敦金";
  if (!quote) {
    return {
      basis,
      basisTitle,
      cnyPerGram: null,
      changeCny: null,
      changePercent: null,
      openCny: null,
      prevCloseCny: null,
      highCny: null,
      lowCny: null,
      spread: extractSpread(fallbackSpreadQuote),
      usdPerOz: null,
      usdCny: null,
    };
  }

  const display = quote.display ?? null;
  const move = pickMove(display?.day, display?.session);
  const prevCloseCny = validPositive(display?.day?.close) ?? validPositive(display?.session?.close);

  // 若服务端未返回 display（兼容旧接口/mock），仅在涨跌字段有效且为国内或通用百分比时做最低限度展示；
  // 盘口四格（今开/昨收/最高/最低）严格消费 quote.display，缺数显示 "—"，不自行补算。
  const changeCny =
    validFinite(move?.change) ??
    (!display && basis === "domestic" ? validFinite(quote.change) : null);
  const changePercent =
    validFinite(move?.percent) ??
    (!display ? validFinite(quote.change_percent) : null);

  return {
    basis,
    basisTitle,
    cnyPerGram: validPositive(quote.cny_per_gram),
    changeCny,
    changePercent,
    openCny: validPositive(display?.open),
    prevCloseCny,
    highCny: validPositive(display?.high),
    lowCny: validPositive(display?.low),
    spread: extractSpread(quote) ?? extractSpread(fallbackSpreadQuote),
    usdPerOz: basis === "international" ? validPositive(quote.price) : null,
    usdCny: validPositive(quote.usd_cny),
  };
}

/** 格式化人民币价，缺失时返回 "—"。 */
export function formatCnyDash(value: number | null | undefined, withPrefix = true): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${withPrefix ? "¥" : ""}${value.toFixed(2)}`;
}

/** 格式化带符号数值（-0.00 归一化为 0.00），缺失时返回 "—"。 */
export function formatSignedNumber(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const rounded = Math.round(value * 10 ** digits) / 10 ** digits;
  const normalized = Object.is(rounded, -0) ? 0 : rounded;
  const prefix = normalized > 0 ? "+" : "";
  return `${prefix}${normalized.toFixed(digits)}`;
}
