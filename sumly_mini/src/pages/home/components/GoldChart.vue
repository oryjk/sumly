<script setup lang="ts">
/**
 * GoldChart —— 行情主图 Canvas 容器与手势交互。
 * 实际 Canvas 绘制逻辑下沉至 src/utils/market/chartRenderer.ts。
 */
import { computed, getCurrentInstance, onMounted, ref, watch } from "vue";
import type { ChartPoint } from "@/types/market";
import { CHART_PAD_X, renderGoldChart } from "@/utils/market/chartRenderer";
import type { DailyOhlcBar } from "@/utils/market/conversion";
import {
  hitTestHoldingMarker,
  type HoldingMarkerScreenPoint,
  type ResolvedHoldingMarker,
} from "@/utils/market/holdingOverlay";
import { pointsForDrawing } from "@/utils/market/sampling";
import type { PriceDomain, PriceScaleKind } from "@/utils/market/scale";
import { windowStatistics } from "@/utils/market/statistics";
import type { IndicatorPlotData, RegimeBoxGeometry } from "@/utils/market/technicals";
import { formatChartPointTime } from "@/utils/market/timing";
import { nearestPoint, type ChartWindow } from "@/utils/market/viewport";

const props = withDefaults(
  defineProps<{
    points: ChartPoint[];
    window: ChartWindow;
    domain: PriceDomain;
    daily?: boolean;
    scaleKind?: PriceScaleKind;
    height?: number;
    referenceClose?: number | null;
    mainIndicator?: IndicatorPlotData | null;
    boxGeometry?: RegimeBoxGeometry | null;
    breakEvenPrice?: number | null;
    resolvedMarkers?: ResolvedHoldingMarker[];
    outOfViewportPurchaseCount?: number;
    showHoldingOverlay?: boolean;
    activeBar?: DailyOhlcBar | null;
  }>(),
  {
    daily: false,
    scaleKind: "linear",
    height: 204,
    referenceClose: null,
    mainIndicator: null,
    boxGeometry: null,
    breakEvenPrice: null,
    resolvedMarkers: () => [],
    outOfViewportPurchaseCount: 0,
    showHoldingOverlay: false,
    activeBar: null,
  },
);

const emit = defineEmits<{
  (e: "select", point: ChartPoint | null): void;
  (e: "window-change", window: ChartWindow): void;
  (e: "select-marker", marker: ResolvedHoldingMarker): void;
}>();

const canvasId = "gold-chart";
const instance = getCurrentInstance();
const canvasRect = ref<{ left: number; top: number; width: number; height: number }>({
  left: 0,
  top: 0,
  width: Math.max(240, uni.getSystemInfoSync().windowWidth - 64),
  height: props.height,
});

const selected = ref<ChartPoint | null>(null);
const gestureStart = ref<{ x: number; window: ChartWindow } | null>(null);
const markerScreenPoints = ref<HoldingMarkerScreenPoint[]>([]);

const visible = computed(() =>
  props.points.filter((point) => point.time >= props.window.start && point.time <= props.window.end),
);
const drawn = computed(() => pointsForDrawing(visible.value, props.daily));
const stats = computed(() => windowStatistics(visible.value));
const axis = computed(() => {
  const { start, end } = props.window;
  return Array.from({ length: props.daily ? 3 : 4 }, (_, i) => {
    const d = new Date(start + ((end - start) * i) / (props.daily ? 2 : 3));
    return props.daily
      ? d.toISOString().slice(0, 10)
      : [d.getHours(), d.getMinutes()].map((v) => String(v).padStart(2, "0")).join(":");
  });
});
const selectedTimeText = computed(() => (selected.value ? formatChartPointTime(selected.value) : ""));

function measureCanvas(callback?: () => void) {
  const query = instance ? uni.createSelectorQuery().in(instance) : uni.createSelectorQuery();
  query
    .select(`#${canvasId}`)
    .boundingClientRect((rect) => {
      const target = Array.isArray(rect) ? rect[0] : rect;
      if (target && typeof target.width === "number" && target.width > 20) {
        canvasRect.value = {
          left: target.left ?? 0,
          top: target.top ?? 0,
          width: target.width,
          height: target.height ?? props.height,
        };
      }
      callback?.();
    })
    .exec();
}

function draw() {
  const ctx = instance ? uni.createCanvasContext(canvasId, instance) : uni.createCanvasContext(canvasId);
  markerScreenPoints.value = renderGoldChart({
    ctx,
    width: canvasRect.value.width,
    height: props.height,
    points: drawn.value,
    window: props.window,
    domain: props.domain,
    daily: props.daily,
    scaleKind: props.scaleKind,
    referenceClose: props.referenceClose,
    mainIndicator: props.mainIndicator,
    boxGeometry: props.boxGeometry,
    breakEvenPrice: props.breakEvenPrice,
    resolvedMarkers: props.resolvedMarkers,
    showHoldingOverlay: props.showHoldingOverlay,
    selected: selected.value,
    stats: stats.value,
  });
}

function handleTouchStart(event: unknown) {
  const touch = (event as { touches?: { clientX: number }[] }).touches?.[0];
  if (!touch) return;
  gestureStart.value = { x: touch.clientX, window: { ...props.window } };
}

function handleTouchMove(event: unknown) {
  const touch = (event as { touches?: { clientX: number }[] }).touches?.[0];
  const start = gestureStart.value;
  if (!touch || !start) return;
  const width = Math.max(1, canvasRect.value.width);
  const span = start.window.end - start.window.start;
  const shift = ((start.x - touch.clientX) / width) * span;
  emit("window-change", {
    start: start.window.start + shift,
    end: start.window.start + shift + span,
  });
}

function handleTouchEnd() {
  gestureStart.value = null;
}

function handleTap(event: unknown) {
  const payload = event as {
    changedTouches?: { clientX: number; clientY: number }[];
    detail?: { x?: number; y?: number };
  };
  const touch = payload.changedTouches?.[0];
  const clientX = touch?.clientX ?? payload.detail?.x;
  const clientY = touch?.clientY ?? payload.detail?.y;
  if (clientX === undefined) {
    selected.value = null;
    emit("select", null);
    return;
  }

  const localX = clientX - canvasRect.value.left;
  const localY = clientY !== undefined ? clientY - canvasRect.value.top : canvasRect.value.height / 2;

  if (props.daily && props.showHoldingOverlay && markerScreenPoints.value.length > 0) {
    const hit = hitTestHoldingMarker(localX, localY, markerScreenPoints.value);
    if (hit) {
      selected.value = null;
      emit("select", null);
      emit("select-marker", hit);
      return;
    }
  }

  const plotWidth = Math.max(1, canvasRect.value.width - CHART_PAD_X * 2);
  const ratio = Math.min(1, Math.max(0, (localX - CHART_PAD_X) / plotWidth));
  const targetTime = props.window.start + ratio * (props.window.end - props.window.start);
  const point = nearestPoint(visible.value, targetTime);
  selected.value = point;
  emit("select", point);
}

function formatOverlayVal(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "—";
  return v.toFixed(2);
}

onMounted(() => {
  measureCanvas(draw);
});

watch(
  () => [
    drawn.value,
    props.window.start,
    props.window.end,
    props.domain.min,
    props.domain.max,
    props.scaleKind,
    props.referenceClose,
    props.mainIndicator,
    props.boxGeometry,
    props.breakEvenPrice,
    props.resolvedMarkers,
    props.showHoldingOverlay,
    selected.value,
    canvasRect.value.width,
  ],
  () => {
    draw();
  },
  { deep: false },
);

watch(
  () => props.daily,
  () => {
    selected.value = null;
    emit("select", null);
  },
);
</script>

<template>
  <view class="gold-chart">
    <view v-if="daily && mainIndicator" class="overlay-legend">
      <text
        v-for="(name, idx) in mainIndicator.names"
        :key="name"
        class="overlay-legend-item"
        :class="`overlay-s${idx}`"
      >
        {{ name }} {{ formatOverlayVal(mainIndicator.legendValues[idx] ?? null) }}
      </text>
    </view>

    <view v-if="daily && activeBar" class="ohlc-strip">
      <text class="ohlc-item">O {{ activeBar.open.toFixed(2) }}</text>
      <text class="ohlc-item">H {{ activeBar.high.toFixed(2) }}</text>
      <text class="ohlc-item">L {{ activeBar.low.toFixed(2) }}</text>
      <text class="ohlc-item">C {{ activeBar.close.toFixed(2) }}</text>
    </view>

    <view
      v-if="showHoldingOverlay && (breakEvenPrice || resolvedMarkers.length > 0 || outOfViewportPurchaseCount > 0)"
      class="holding-strip"
    >
      <text v-if="breakEvenPrice" class="holding-strip-be"> 保本 ¥{{ breakEvenPrice.toFixed(2) }} </text>
      <view v-if="daily && resolvedMarkers.length > 0" class="holding-strip-dot-row">
        <view class="holding-red-dot" />
        <text class="holding-strip-note">轻点红点查看买入明细</text>
      </view>
      <text v-else-if="daily && outOfViewportPurchaseCount > 0" class="holding-strip-note">
        视口外有 {{ outOfViewportPurchaseCount }} 笔买入
      </text>
    </view>

    <view class="canvas-wrap">
      <canvas
        :id="canvasId"
        :canvas-id="canvasId"
        class="gold-chart-canvas"
        :style="{ height: `${height}px` }"
        @touchstart="handleTouchStart"
        @touchmove.stop.prevent="handleTouchMove"
        @touchend="handleTouchEnd"
        @touchcancel="handleTouchEnd"
        @tap="handleTap"
      />
      <view v-if="selected" class="gold-chart-readout">
        <text class="gold-chart-readout-price">¥{{ selected.price.toFixed(2) }}</text>
        <text class="gold-chart-readout-time">{{ selectedTimeText }}</text>
      </view>
    </view>

    <view class="gold-row chart-tap-hint"
      ><text v-for="(label, i) in axis" :key="i">{{ label }}</text></view
    >
  </view>
</template>

<style scoped>
.gold-chart {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-8);
}

.overlay-legend {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--gold-space-14);
}

.overlay-legend-item {
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-medium);
}

.overlay-s0 {
  color: var(--gold-color-chart-secondary);
}

.overlay-s1 {
  color: var(--gold-color-chart-tertiary);
}

.overlay-s2 {
  color: var(--gold-color-temp-cool);
}

.ohlc-strip {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--gold-space-16);
}

.ohlc-item {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-muted);
}

.holding-strip {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--gold-space-14);
}

.holding-strip-be {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-medium);
  color: var(--gold-color-accent-soft);
}

.holding-strip-dot-row {
  display: flex;
  align-items: center;
  gap: var(--gold-space-6);
}

.holding-red-dot {
  width: 12rpx;
  height: 12rpx;
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-up);
}

.holding-strip-note {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-muted);
}

.canvas-wrap {
  position: relative;
  width: 100%;
}

.gold-chart-canvas {
  width: 100%;
  display: block;
}

.gold-chart-readout {
  position: absolute;
  top: var(--gold-space-8);
  left: var(--gold-space-8);
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-4);
  background: var(--gold-color-surface);
  border: var(--gold-border-card);
  border-radius: var(--gold-radius-xs);
  padding: var(--gold-space-10) var(--gold-space-16);
}

.gold-chart-readout-price {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-accent);
  line-height: var(--gold-leading-snug);
}

.gold-chart-readout-time {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-muted);
  line-height: var(--gold-leading-snug);
}

.chart-tap-hint {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-faint);
}
</style>
