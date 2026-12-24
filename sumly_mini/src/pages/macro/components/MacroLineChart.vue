<script setup lang="ts">
/**
 * 宏观通用 Canvas 折线图组件（支持单轴/双轴、多曲线、参考虚线、面积填充与点击/滑动读数）。
 * 全程使用 uni.createCanvasContext，零浏览器 DOM API，兼容 mp-weixin 与 H5。
 */
import { computed, getCurrentInstance, onMounted, ref, watch } from "vue";
import type { ChartHorizontalLine, ChartSeriesInput } from "../helpers";
import { formatAxisTick } from "../helpers";

const props = withDefaults(
  defineProps<{
    canvasId: string;
    series: ChartSeriesInput[];
    height?: number;
    primaryAxisKind?: "score" | "usd" | "trillion" | "percent" | "contracts" | "unit";
    secondaryAxisKind?: "score" | "usd" | "trillion" | "percent" | "contracts" | "unit";
    primaryUnit?: string;
    primaryFixedRange?: [number, number] | null;
    includeZero?: boolean;
    referenceLines?: ChartHorizontalLine[];
    emptyText?: string;
  }>(),
  {
    height: 184,
    primaryAxisKind: "unit",
    secondaryAxisKind: "usd",
    primaryUnit: "",
    primaryFixedRange: null,
    includeZero: false,
    referenceLines: () => [],
    emptyText: "暂无历史曲线数据",
  },
);

const emit = defineEmits<{
  (e: "select", payload: { date: string; values: Record<string, number | null> } | null): void;
}>();

const instance = getCurrentInstance();
const canvasWidth = ref(310);
const selectedDate = ref<string | null>(null);

const allDates = computed<string[]>(() => {
  const set = new Set<string>();
  for (const s of props.series) {
    for (const p of s.points) {
      if (p.date && Number.isFinite(p.value)) set.add(p.date);
    }
  }
  return [...set].sort();
});

const hasData = computed(() => allDates.value.length > 0);
const hasSecondaryAxis = computed(() =>
  props.series.some((s) => s.axis === "secondary" && s.points.length > 0),
);

function computeBounds(
  values: number[],
  fixed: [number, number] | null,
  includeZeroFlag: boolean,
): { min: number; max: number } {
  if (fixed) return { min: fixed[0], max: fixed[1] };
  if (values.length === 0) return { min: 0, max: 1 };
  let min = values[0];
  let max = values[0];
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (includeZeroFlag) {
    if (min > 0) min = 0;
    if (max < 0) max = 0;
  }
  const span = max - min;
  const pad = span > 1e-9 ? span * 0.1 : Math.max(Math.abs(max) * 0.1, 1);
  return { min: min - pad, max: max + pad };
}

function measureWidth(): Promise<number> {
  return new Promise((resolve) => {
    const fallback = Math.max(240, Math.min(432, (uni.getSystemInfoSync().windowWidth || 375) - 64));
    try {
      const query = uni.createSelectorQuery();
      const scoped = instance?.proxy ? query.in(instance.proxy) : query;
      scoped
        .select(`#${props.canvasId}`)
        .boundingClientRect((rect) => {
          const box = Array.isArray(rect) ? rect[0] : rect;
          const w = box && typeof box.width === "number" && box.width > 40 ? box.width : fallback;
          canvasWidth.value = Math.round(w);
          resolve(canvasWidth.value);
        })
        .exec();
    } catch {
      canvasWidth.value = fallback;
      resolve(fallback);
    }
  });
}

function layoutMetrics(width: number, height: number) {
  const padLeft = hasSecondaryAxis.value ? 42 : 10;
  const padRight = 46;
  const padTop = 12;
  const padBottom = 22;
  const plotW = Math.max(10, width - padLeft - padRight);
  const plotH = Math.max(10, height - padTop - padBottom);
  return { padLeft, padRight, padTop, padBottom, plotW, plotH };
}

function drawChart() {
  const width = canvasWidth.value;
  const height = props.height;
  const ctx = uni.createCanvasContext(props.canvasId, instance?.proxy);
  ctx.clearRect(0, 0, width, height);

  const dates = allDates.value;
  if (dates.length === 0) {
    ctx.draw();
    return;
  }

  const { padLeft, padTop, plotW, plotH } = layoutMetrics(width, height);
  const dateIndexMap = new Map<string, number>();
  dates.forEach((d, idx) => dateIndexMap.set(d, idx));

  const xOfIndex = (idx: number): number => {
    if (dates.length <= 1) return padLeft + plotW / 2;
    return padLeft + (idx / (dates.length - 1)) * plotW;
  };

  const primarySeries = props.series.filter((s) => (s.axis ?? "primary") === "primary");
  const secondarySeries = props.series.filter((s) => s.axis === "secondary");

  const primaryBounds = computeBounds(
    primarySeries.flatMap((s) => s.points.map((p) => p.value)),
    props.primaryFixedRange,
    props.includeZero,
  );
  const secondaryBounds = computeBounds(
    secondarySeries.flatMap((s) => s.points.map((p) => p.value)),
    null,
    false,
  );

  const yOfValue = (value: number, bounds: { min: number; max: number }): number => {
    const span = bounds.max - bounds.min;
    const ratio = span > 1e-12 ? (value - bounds.min) / span : 0.5;
    return padTop + (1 - Math.min(Math.max(ratio, 0), 1)) * plotH;
  };

  // 1. 水平网格线 & 右侧主轴刻度
  const tickCount = 3;
  ctx.setFontSize(10);
  ctx.setTextBaseline("middle");
  for (let i = 0; i <= tickCount; i += 1) {
    const ratio = i / tickCount;
    const y = padTop + ratio * plotH;
    const val = primaryBounds.max - ratio * (primaryBounds.max - primaryBounds.min);

    ctx.beginPath();
    ctx.setLineWidth(0.75);
    ctx.setStrokeStyle("rgba(255,255,255,0.07)");
    ctx.moveTo(padLeft, y);
    ctx.lineTo(padLeft + plotW, y);
    ctx.stroke();

    ctx.setFillStyle("#a3a3a3");
    ctx.setTextAlign("left");
    ctx.fillText(
      formatAxisTick(val, props.primaryAxisKind, props.primaryUnit),
      padLeft + plotW + 5,
      y,
    );

    if (hasSecondaryAxis.value) {
      const secVal = secondaryBounds.max - ratio * (secondaryBounds.max - secondaryBounds.min);
      ctx.setFillStyle("#ffe08a");
      ctx.setTextAlign("right");
      ctx.fillText(
        formatAxisTick(secVal, props.secondaryAxisKind),
        padLeft - 4,
        y,
      );
    }
  }

  // 2. 参考虚线（如 20° / 80° 或零轴）
  for (const refLine of props.referenceLines) {
    const bounds = (refLine.axis ?? "primary") === "secondary" ? secondaryBounds : primaryBounds;
    if (refLine.value < bounds.min || refLine.value > bounds.max) continue;
    const y = yOfValue(refLine.value, bounds);
    ctx.beginPath();
    ctx.setLineWidth(1);
    ctx.setStrokeStyle(refLine.color);
    ctx.setLineDash([4, 4], 0);
    ctx.moveTo(padLeft, y);
    ctx.lineTo(padLeft + plotW, y);
    ctx.stroke();
    ctx.setLineDash([], 0);
  }

  // 3. 绘制每条折线（含可选面积填充）
  for (const s of props.series) {
    const bounds = s.axis === "secondary" ? secondaryBounds : primaryBounds;
    const coords = s.points
      .map((p) => {
        const idx = dateIndexMap.get(p.date);
        if (idx === undefined) return null;
        return { x: xOfIndex(idx), y: yOfValue(p.value, bounds), date: p.date, value: p.value };
      })
      .filter((item): item is { x: number; y: number; date: string; value: number } => item !== null);

    if (coords.length === 0) continue;

    if (s.fillArea && coords.length >= 2) {
      const grad = ctx.createLinearGradient(0, padTop, 0, padTop + plotH);
      grad.addColorStop(0, s.color === "#56b4e9" ? "rgba(86,180,233,0.2)" : "rgba(242,197,18,0.18)");
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.beginPath();
      ctx.moveTo(coords[0].x, padTop + plotH);
      for (const pt of coords) {
        ctx.lineTo(pt.x, pt.y);
      }
      ctx.lineTo(coords[coords.length - 1].x, padTop + plotH);
      ctx.closePath();
      ctx.setFillStyle(grad);
      ctx.fill();
    }

    if (coords.length >= 2) {
      ctx.beginPath();
      ctx.setLineWidth(s.lineWidth ?? 2);
      ctx.setLineCap("round");
      ctx.setLineJoin("round");
      ctx.setStrokeStyle(s.color);
      coords.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.setFillStyle(s.color);
      ctx.arc(coords[0].x, coords[0].y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 4. 底部 X 轴起止日期标签
  ctx.setFontSize(10);
  ctx.setFillStyle("#6c6c76");
  ctx.setTextBaseline("bottom");
  const bottomY = height - 2;
  ctx.setTextAlign("left");
  ctx.fillText(dates[0].slice(0, 7), padLeft, bottomY);
  if (dates.length >= 3) {
    const midDate = dates[Math.floor(dates.length / 2)];
    ctx.setTextAlign("center");
    ctx.fillText(midDate.slice(0, 7), padLeft + plotW / 2, bottomY);
  }
  if (dates.length >= 2) {
    ctx.setTextAlign("right");
    ctx.fillText(dates[dates.length - 1].slice(0, 7), padLeft + plotW, bottomY);
  }

  // 5. 选中日期十字准线与圆点
  if (selectedDate.value && dateIndexMap.has(selectedDate.value)) {
    const selIdx = dateIndexMap.get(selectedDate.value)!;
    const selX = xOfIndex(selIdx);
    ctx.beginPath();
    ctx.setLineWidth(1);
    ctx.setStrokeStyle("rgba(255,224,138,0.55)");
    ctx.setLineDash([3, 3], 0);
    ctx.moveTo(selX, padTop);
    ctx.lineTo(selX, padTop + plotH);
    ctx.stroke();
    ctx.setLineDash([], 0);

    for (const s of props.series) {
      const hit = s.points.find((p) => p.date === selectedDate.value);
      if (!hit) continue;
      const bounds = s.axis === "secondary" ? secondaryBounds : primaryBounds;
      const selY = yOfValue(hit.value, bounds);
      ctx.beginPath();
      ctx.setFillStyle(s.color);
      ctx.arc(selX, selY, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.setLineWidth(1.5);
      ctx.setStrokeStyle("#1b1b1d");
      ctx.arc(selX, selY, 4.5, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  ctx.draw();
}

function selectByClientX(localX: number) {
  const dates = allDates.value;
  if (dates.length === 0) return;
  const { padLeft, plotW } = layoutMetrics(canvasWidth.value, props.height);
  const clampedRatio = Math.min(Math.max((localX - padLeft) / Math.max(plotW, 1), 0), 1);
  const idx = Math.round(clampedRatio * (dates.length - 1));
  const targetDate = dates[idx];
  selectedDate.value = targetDate;

  const values: Record<string, number | null> = {};
  for (const s of props.series) {
    const exact = s.points.find((p) => p.date === targetDate);
    values[s.key] = exact ? exact.value : null;
  }
  emit("select", { date: targetDate, values });
  drawChart();
}

function extractTouchX(event: unknown): number | null {
  const ev = event as {
    touches?: Array<{ x?: number; clientX?: number }>;
    changedTouches?: Array<{ x?: number; clientX?: number }>;
    detail?: { x?: number };
    currentTarget?: { offsetLeft?: number };
  };
  const touch = ev.touches?.[0] ?? ev.changedTouches?.[0];
  if (touch && typeof touch.x === "number") return touch.x;
  if (touch && typeof touch.clientX === "number") {
    const offsetLeft = ev.currentTarget?.offsetLeft ?? 0;
    return touch.clientX - offsetLeft;
  }
  if (typeof ev.detail?.x === "number") {
    const offsetLeft = ev.currentTarget?.offsetLeft ?? 0;
    return ev.detail.x - offsetLeft;
  }
  return null;
}

function handleTap(event: unknown) {
  const x = extractTouchX(event);
  if (x === null) return;
  selectByClientX(x);
}

function handleTouchMove(event: unknown) {
  const x = extractTouchX(event);
  if (x === null) return;
  selectByClientX(x);
}

onMounted(() => {
  void measureWidth().then(drawChart);
});

watch(
  () => props.series,
  () => {
    selectedDate.value = null;
    emit("select", null);
    void measureWidth().then(drawChart);
  },
  { deep: true },
);
</script>

<template>
  <view class="line-chart-wrap">
    <canvas
      v-if="hasData"
      :canvas-id="canvasId"
      :id="canvasId"
      class="line-chart-canvas"
      :style="{ height: `${height}px` }"
      @tap="handleTap"
      @touchmove="handleTouchMove"
    />
    <view v-else class="line-chart-empty">
      <text class="line-chart-empty-text">{{ emptyText }}</text>
    </view>
  </view>
</template>

<style scoped>
.line-chart-wrap {
  width: 100%;
}

.line-chart-canvas {
  width: 100%;
  display: block;
}

.line-chart-empty {
  width: 100%;
  min-height: 220rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  border-radius: var(--gold-radius-sm);
  padding: var(--gold-space-24);
}

.line-chart-empty-text {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
  text-align: center;
}
</style>
