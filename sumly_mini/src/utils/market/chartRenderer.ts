/**
 * GoldChart Canvas 纯绘制模块（不依赖浏览器 DOM，仅操作 UniApp.CanvasContext）。
 * 拆分自 GoldChart.vue 以保持组件轻量（≤ 600 行）并集中管理绘制逻辑。
 */
import type { ChartPoint } from "@/types/market";
import {
  extremaArrowLabel,
  type HoldingMarkerScreenPoint,
  type ResolvedHoldingMarker,
} from "./holdingOverlay";
import { scaleValue, type PriceDomain, type PriceScaleKind } from "./scale";
import type { ChartStatistics } from "./statistics";
import type { IndicatorPlotData, RegimeBoxGeometry } from "./technicals";
import type { ChartWindow } from "./viewport";

export const CHART_PAD_X = 6;
export const CHART_PAD_TOP = 16;
export const CHART_PAD_BOTTOM = 16;

/* decorative: Canvas 主图绘制色板（严格对应 gold-tokens.css 语义色） */
const GOLD_COLOR = "#F6C666" /* decorative */;
const GOLD_SOFT = "#FFE1A3" /* decorative */;
const GOLD_FILL = "rgba(246, 198, 102, 0.14)" /* decorative */;
const UP_COLOR = "#FF7474" /* decorative */;
const UP_FILL = "rgba(255, 116, 116, 0.16)" /* decorative */;
const DOWN_COLOR = "#48D5A0" /* decorative */;
const DOWN_FILL = "rgba(72, 213, 160, 0.16)" /* decorative */;
const GRID_COLOR = "rgba(255, 255, 255, 0.07)" /* decorative */;
const REF_DASH = "rgba(255, 224, 138, 0.58)" /* decorative */;
const BOX_FILL = "rgba(246, 198, 102, 0.07)" /* decorative */;
const BOX_STROKE = "rgba(255, 224, 138, 0.72)" /* decorative */;
const CROSSHAIR = "rgba(255, 224, 138, 0.6)" /* decorative */;
const BG_DOT = "#0F1115" /* decorative */;
const LABEL_HIGH = "#F2F2F5" /* decorative */;
const CONNECTOR_LINE = "rgba(255, 116, 116, 0.55)" /* decorative */;
const CONNECTOR_DOT = "rgba(255, 116, 116, 0.72)" /* decorative */;
const OVERLAY_COLORS = [
  "#56B4E9" /* decorative */,
  "#F59E0B" /* decorative */,
  "#48D5A0" /* decorative */,
];

export interface GoldChartRenderInput {
  ctx: UniApp.CanvasContext;
  width: number;
  height: number;
  points: readonly ChartPoint[];
  window: ChartWindow;
  domain: PriceDomain;
  daily: boolean;
  scaleKind: PriceScaleKind;
  referenceClose: number | null;
  mainIndicator: IndicatorPlotData | null;
  boxGeometry: RegimeBoxGeometry | null;
  breakEvenPrice: number | null;
  resolvedMarkers: readonly ResolvedHoldingMarker[];
  showHoldingOverlay: boolean;
  selected: ChartPoint | null;
  stats: ChartStatistics | null;
}

function setDash(ctx: UniApp.CanvasContext, pattern: number[]) {
  if (typeof ctx.setLineDash === "function") {
    ctx.setLineDash(pattern, 0);
  }
}

function drawRealtimeSegment(
  ctx: UniApp.CanvasContext,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  baseY: number,
  isUp: boolean,
) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x2, baseY);
  ctx.lineTo(x1, baseY);
  ctx.closePath();
  ctx.setFillStyle(isUp ? UP_FILL : DOWN_FILL);
  ctx.fill();

  ctx.beginPath();
  ctx.setLineWidth(1.9);
  ctx.setStrokeStyle(isUp ? UP_COLOR : DOWN_COLOR);
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

/**
 * 绘制行情主图并返回可视买入红点的画布坐标（供点击命中热区检测）。
 */
export function renderGoldChart(input: GoldChartRenderInput): HoldingMarkerScreenPoint[] {
  const { ctx, width, height, points, window: win, domain, daily, scaleKind } = input;
  const plotLeft = CHART_PAD_X;
  const plotRight = Math.max(plotLeft + 1, width - CHART_PAD_X);
  const plotWidth = plotRight - plotLeft;
  const plotTop = CHART_PAD_TOP;
  const plotBottom = Math.max(plotTop + 1, height - CHART_PAD_BOTTOM);
  const plotHeight = plotBottom - plotTop;

  const timeSpan = Math.max(1, win.end - win.start);
  const domMin = domain.min;
  const domMax = domain.max;
  const domSpan = Math.max(1e-9, domMax - domMin);

  const xOf = (time: number) => plotLeft + ((time - win.start) / timeSpan) * plotWidth;
  const yOfScaled = (scaled: number) => plotTop + ((domMax - scaled) / domSpan) * plotHeight;
  const yOfPrice = (price: number) => yOfScaled(scaleValue(price, scaleKind) ?? domMin);

  ctx.clearRect(0, 0, width, height);

  // 1. 顶部与底部极细边界线
  ctx.setLineWidth(1);
  ctx.setStrokeStyle(GRID_COLOR);
  ctx.beginPath();
  ctx.moveTo(plotLeft, plotTop);
  ctx.lineTo(plotRight, plotTop);
  ctx.moveTo(plotLeft, plotBottom);
  ctx.lineTo(plotRight, plotBottom);
  ctx.stroke();

  if (points.length === 0) {
    ctx.draw();
    return [];
  }

  // 2. 日线近 20 日箱体震荡带
  if (daily && input.boxGeometry) {
    const g = input.boxGeometry;
    const bx1 = plotLeft + g.startFraction * plotWidth;
    const bx2 = plotLeft + g.endFraction * plotWidth;
    const by1 = plotTop + g.topFraction * plotHeight;
    const by2 = plotTop + g.bottomFraction * plotHeight;
    if (bx2 > bx1 && by2 > by1) {
      ctx.setFillStyle(BOX_FILL);
      ctx.fillRect(bx1, by1, bx2 - bx1, by2 - by1);
    }
    ctx.setLineWidth(1);
    ctx.setStrokeStyle(BOX_STROKE);
    setDash(ctx, [4, 3]);
    ctx.setFontSize(10);
    ctx.setFillStyle(GOLD_SOFT);
    const labelX = Math.min(plotRight, Math.max(bx2, 92));
    if (g.highVisible) {
      ctx.beginPath();
      ctx.moveTo(bx1, by1);
      ctx.lineTo(bx2, by1);
      ctx.stroke();
      ctx.setTextAlign("right");
      ctx.fillText(`箱体上沿 ¥${g.high.toFixed(2)}`, labelX, Math.max(plotTop + 10, by1 - 3));
    }
    if (g.lowVisible) {
      ctx.beginPath();
      ctx.moveTo(bx1, by2);
      ctx.lineTo(bx2, by2);
      ctx.stroke();
      ctx.setTextAlign("right");
      ctx.fillText(`箱体下沿 ¥${g.low.toFixed(2)}`, labelX, Math.min(height - 3, by2 + 11));
    }
    setDash(ctx, []);
  }

  // 3. 实时分时昨收参考虚线
  const refClose = !daily && input.referenceClose && input.referenceClose > 0 ? input.referenceClose : null;
  const refY = refClose !== null ? yOfPrice(refClose) : null;
  if (refClose !== null && refY !== null && refY >= plotTop - 2 && refY <= plotBottom + 2) {
    ctx.setLineWidth(1);
    ctx.setStrokeStyle(REF_DASH);
    setDash(ctx, [4, 3]);
    ctx.beginPath();
    ctx.moveTo(plotLeft, refY);
    ctx.lineTo(plotRight, refY);
    ctx.stroke();
    setDash(ctx, []);
    ctx.setFontSize(10);
    ctx.setFillStyle(GOLD_SOFT);
    ctx.setTextAlign("right");
    ctx.fillText(`昨收 ¥${refClose.toFixed(2)}`, plotRight - 2, Math.max(plotTop + 11, refY - 4));
  }

  // 4. 价格主曲线
  if (!daily && refClose !== null && refY !== null && points.length >= 2) {
    const clampedBaseY = Math.min(plotBottom, Math.max(plotTop, refY));
    for (let i = 0; i < points.length - 1; i += 1) {
      const a = points[i];
      const b = points[i + 1];
      const ax = xOf(a.time);
      const ay = yOfPrice(a.price);
      const bx = xOf(b.time);
      const by = yOfPrice(b.price);
      const aUp = a.price >= refClose;
      const bUp = b.price >= refClose;
      if (aUp === bUp) {
        drawRealtimeSegment(ctx, ax, ay, bx, by, clampedBaseY, aUp);
      } else {
        const denom = b.price - a.price;
        const t = denom !== 0 ? (refClose - a.price) / denom : 0.5;
        const mx = ax + (bx - ax) * t;
        drawRealtimeSegment(ctx, ax, ay, mx, clampedBaseY, clampedBaseY, aUp);
        drawRealtimeSegment(ctx, mx, clampedBaseY, bx, by, clampedBaseY, bUp);
      }
    }
  } else if (points.length >= 2) {
    const firstX = xOf(points[0].time);
    const lastX = xOf(points[points.length - 1].time);
    ctx.beginPath();
    points.forEach((pt, idx) => {
      const x = xOf(pt.time);
      const y = yOfPrice(pt.price);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.lineTo(lastX, plotBottom);
    ctx.lineTo(firstX, plotBottom);
    ctx.closePath();
    ctx.setFillStyle(GOLD_FILL);
    ctx.fill();

    ctx.beginPath();
    ctx.setLineWidth(1.9);
    ctx.setStrokeStyle(GOLD_COLOR);
    points.forEach((pt, idx) => {
      const x = xOf(pt.time);
      const y = yOfPrice(pt.price);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  } else if (points.length === 1) {
    ctx.beginPath();
    ctx.setFillStyle(GOLD_COLOR);
    ctx.arc(xOf(points[0].time), yOfPrice(points[0].price), 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // 5. 日线主图叠加指标（MA / BOLL）
  if (daily && input.mainIndicator) {
    const indicator = input.mainIndicator;
    for (let seriesIdx = 0; seriesIdx < indicator.names.length; seriesIdx += 1) {
      ctx.beginPath();
      ctx.setLineWidth(1.3);
      ctx.setStrokeStyle(OVERLAY_COLORS[seriesIdx] ?? OVERLAY_COLORS[0]);
      let connected = false;
      for (const row of indicator.rows) {
        const val = row.values[seriesIdx];
        if (val === null || !Number.isFinite(val)) {
          connected = false;
          continue;
        }
        const x = xOf(row.time);
        const y = yOfPrice(val);
        if (connected) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
        connected = true;
      }
      ctx.stroke();
    }
  }

  // 6. 持仓保本虚线
  if (input.showHoldingOverlay && input.breakEvenPrice && input.breakEvenPrice > 0) {
    const scaledBE = scaleValue(input.breakEvenPrice, scaleKind);
    if (scaledBE !== null && scaledBE >= domMin && scaledBE <= domMax) {
      const by = yOfScaled(scaledBE);
      ctx.setLineWidth(1);
      ctx.setStrokeStyle(GOLD_SOFT);
      setDash(ctx, [4, 4]);
      ctx.beginPath();
      ctx.moveTo(plotLeft, by);
      ctx.lineTo(plotRight, by);
      ctx.stroke();
      setDash(ctx, []);
      ctx.setFontSize(10);
      ctx.setFillStyle(GOLD_SOFT);
      ctx.setTextAlign("left");
      ctx.fillText(`保本 ¥${input.breakEvenPrice.toFixed(2)}`, plotLeft + 2, Math.max(plotTop + 10, by - 4));
    }
  }

  // 7. 极简箭头极值标注
  if (!input.selected && input.stats?.high) {
    const highPt = input.stats.high;
    const hx = xOf(highPt.time);
    const hy = yOfPrice(highPt.price);
    const highMeta = extremaArrowLabel("high", highPt.price, hx, width);
    ctx.beginPath();
    ctx.setFillStyle(GOLD_SOFT);
    ctx.arc(hx, hy, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.setFontSize(10);
    ctx.setFillStyle(LABEL_HIGH);
    ctx.setTextAlign(highMeta.align);
    ctx.fillText(highMeta.text, highMeta.anchorX, Math.max(12, hy + 3));

    const lowPt = input.stats.low;
    if (lowPt && lowPt.price !== highPt.price) {
      const lx = xOf(lowPt.time);
      const ly = yOfPrice(lowPt.price);
      const lowMeta = extremaArrowLabel("low", lowPt.price, lx, width);
      ctx.beginPath();
      ctx.setFillStyle(GOLD_SOFT);
      ctx.arc(lx, ly, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.setFontSize(10);
      ctx.setFillStyle(GOLD_SOFT);
      ctx.setTextAlign(lowMeta.align);
      ctx.fillText(lowMeta.text, lowMeta.anchorX, Math.min(height - 3, ly + 4));
    }
  }

  // 8. 持仓买入红点与连接虚线（仅日线）
  const screenPts: HoldingMarkerScreenPoint[] = [];
  if (daily && input.showHoldingOverlay && input.resolvedMarkers.length > 0) {
    for (const item of input.resolvedMarkers) {
      const mx = xOf(item.plotTime);
      const my = yOfScaled(item.scaledCost);
      if (mx < plotLeft - 2 || mx > plotRight + 2 || my < plotTop - 2 || my > plotBottom + 2) {
        continue;
      }
      screenPts.push({ resolved: item, x: mx, y: my });

      if (item.scaledMarketAnchor !== null) {
        const ay = yOfScaled(item.scaledMarketAnchor);
        if (Math.abs(ay - my) > 1) {
          ctx.setLineWidth(1);
          ctx.setStrokeStyle(CONNECTOR_LINE);
          setDash(ctx, [2.5, 2.5]);
          ctx.beginPath();
          ctx.moveTo(mx, my);
          ctx.lineTo(mx, ay);
          ctx.stroke();
          setDash(ctx, []);

          ctx.beginPath();
          ctx.setFillStyle(CONNECTOR_DOT);
          ctx.arc(mx, ay, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const isMulti = item.marker.count >= 2;
      const radius = isMulti ? 4.8 : 4;
      if (item.isPendingCloseAnchor) {
        ctx.setLineWidth(1);
        ctx.setStrokeStyle(GOLD_SOFT);
        setDash(ctx, [2, 2]);
        ctx.beginPath();
        ctx.arc(mx, my, radius + 3.5, 0, Math.PI * 2);
        ctx.stroke();
        setDash(ctx, []);
      }
      ctx.beginPath();
      ctx.setFillStyle(BG_DOT);
      ctx.arc(mx, my, radius + 1.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.setFillStyle(UP_COLOR);
      ctx.arc(mx, my, radius, 0, Math.PI * 2);
      ctx.fill();

      if (isMulti) {
        const badge = item.marker.count > 9 ? "9+" : String(item.marker.count);
        ctx.setFontSize(9);
        ctx.setFillStyle(GOLD_SOFT);
        ctx.setTextAlign("left");
        ctx.fillText(badge, Math.min(plotRight - 14, mx + 6), Math.max(plotTop + 9, my - 4));
      }
    }
  }

  // 9. 选点十字线与圆点
  if (input.selected) {
    const sx = xOf(input.selected.time);
    const sy = yOfPrice(input.selected.price);
    ctx.setLineWidth(1);
    ctx.setStrokeStyle(CROSSHAIR);
    setDash(ctx, [2.5, 2.5]);
    ctx.beginPath();
    ctx.moveTo(sx, plotTop);
    ctx.lineTo(sx, plotBottom);
    ctx.stroke();
    setDash(ctx, []);

    const dotColor =
      refClose !== null
        ? input.selected.price >= refClose
          ? UP_COLOR
          : DOWN_COLOR
        : GOLD_COLOR;
    ctx.beginPath();
    ctx.setFillStyle(BG_DOT);
    ctx.arc(sx, sy, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.setFillStyle(dotColor);
    ctx.arc(sx, sy, 3.8, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.draw();
  return screenPts;
}
