<script setup lang="ts">
/**
 * IndicatorPanelChart —— 独立技术指标副图 Canvas（MACD / RSI / KDJ）。
 * - MACD：0 轴参考线 + 红绿柱状图 + DIF/DEA 双线；
 * - RSI：30 / 70 虚线参考线 + RSI14 曲线；
 * - KDJ：20 / 80 虚线参考线 + K/D/J 三线；
 * - 右上角展示 regime 语境徽章及指标科普入口。
 */
import { computed, getCurrentInstance, onMounted, ref, watch } from "vue";
import {
  TECHNICAL_SPECS,
  type IndicatorPlotData,
  type RegimeOscillatorBadge,
} from "@/utils/market/technicals";
import type { ChartWindow } from "@/utils/market/viewport";

const props = withDefaults(
  defineProps<{
    plot: IndicatorPlotData;
    window: ChartWindow;
    selectedTime?: number | null;
    regimeBadge?: RegimeOscillatorBadge | null;
    height?: number;
  }>(),
  { selectedTime: null, regimeBadge: null, height: 112 },
);

const emit = defineEmits<{
  (e: "open-knowledge", articleId: string): void;
}>();

const instance = getCurrentInstance();
const canvasWidth = ref<number>(Math.max(240, uni.getSystemInfoSync().windowWidth - 64));

const canvasId = computed(() => `indicator-panel-${props.plot.kind}`);
const knowledgeId = computed(() => TECHNICAL_SPECS[props.plot.kind].knowledgeId);

/* decorative: 副图指标曲线与柱体绘制色（对齐 iOS IndicatorPlot） */
const SERIES_COLORS = [
  "#56B4E9" /* decorative */,
  "#F59E0B" /* decorative */,
  "#48D5A0" /* decorative */,
];
const UP_COLOR = "#FF7474" /* decorative */;
const DOWN_COLOR = "#48D5A0" /* decorative */;
const REF_LINE_COLOR = "rgba(108, 108, 118, 0.55)" /* decorative */;
const CURSOR_COLOR = "rgba(255, 224, 138, 0.72)" /* decorative */;

function formatLegendValue(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return value.toFixed(2);
}

function legendToneClass(index: number, value: number | null): string {
  if (props.plot.kind === "MACD" && index === 2) {
    if (value === null) return "legend-val-muted";
    return value >= 0 ? "legend-val-up" : "legend-val-down";
  }
  if (index === 0) return "legend-val-s0";
  if (index === 1) return "legend-val-s1";
  return "legend-val-s2";
}

function badgeToneClass(tone: RegimeOscillatorBadge["tone"]): string {
  if (tone === "favorable") return "regime-badge-favorable";
  if (tone === "caution") return "regime-badge-caution";
  return "regime-badge-weak";
}

function measureWidth(callback?: () => void) {
  const query = instance ? uni.createSelectorQuery().in(instance) : uni.createSelectorQuery();
  query
    .select(`#${canvasId.value}`)
    .boundingClientRect((rect) => {
      const target = Array.isArray(rect) ? rect[0] : rect;
      if (target && typeof target.width === "number" && target.width > 20) {
        canvasWidth.value = target.width;
      }
      callback?.();
    })
    .exec();
}

function draw() {
  const ctx = instance
    ? uni.createCanvasContext(canvasId.value, instance)
    : uni.createCanvasContext(canvasId.value);
  const width = canvasWidth.value;
  const height = props.height;
  const padTop = 8;
  const padBottom = 8;
  const plotHeight = Math.max(1, height - padTop - padBottom);
  const timeSpan = Math.max(1, props.window.end - props.window.start);
  const { min, max } = props.plot.domain;
  const valSpan = Math.max(1e-6, max - min);

  const xOf = (time: number) => ((time - props.window.start) / timeSpan) * width;
  const yOf = (val: number) => padTop + ((max - val) / valSpan) * plotHeight;

  ctx.clearRect(0, 0, width, height);

  // 参考虚线（MACD: 0；RSI: 30/70；KDJ: 20/80）
  ctx.setLineWidth(1);
  ctx.setStrokeStyle(REF_LINE_COLOR);
  if (typeof ctx.setLineDash === "function") {
    ctx.setLineDash([3, 3], 0);
  }
  for (const level of props.plot.referenceLevels) {
    const y = yOf(level);
    if (y < 0 || y > height) continue;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  if (typeof ctx.setLineDash === "function") {
    ctx.setLineDash([], 0);
  }

  // 选中时间十字竖线
  if (
    props.selectedTime !== null &&
    props.selectedTime >= props.window.start &&
    props.selectedTime <= props.window.end
  ) {
    const cx = xOf(props.selectedTime);
    ctx.beginPath();
    ctx.setLineWidth(1);
    ctx.setStrokeStyle(CURSOR_COLOR);
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, height);
    ctx.stroke();
  }

  const rows = props.plot.rows;
  if (rows.length === 0) {
    ctx.draw();
    return;
  }

  // MACD 柱状图
  if (props.plot.kind === "MACD") {
    const zeroY = yOf(0);
    const barWidth = Math.min(4, Math.max(1, (width / Math.max(1, rows.length)) * 0.55));
    ctx.setLineWidth(barWidth);
    for (const row of rows) {
      const barVal = row.values[2];
      if (barVal === null || !Number.isFinite(barVal)) continue;
      const x = xOf(row.time);
      const y = yOf(barVal);
      ctx.beginPath();
      ctx.setStrokeStyle(barVal >= 0 ? UP_COLOR : DOWN_COLOR);
      ctx.moveTo(x, zeroY);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
  }

  // 折线（MACD 只画前两条 DIF/DEA；RSI 画 1 条；KDJ 画 3 条）
  const lineCount = props.plot.kind === "MACD" ? 2 : props.plot.names.length;
  for (let lineIdx = 0; lineIdx < lineCount; lineIdx += 1) {
    ctx.beginPath();
    ctx.setLineWidth(1.4);
    ctx.setStrokeStyle(SERIES_COLORS[lineIdx] ?? SERIES_COLORS[0]);
    let connected = false;
    for (const row of rows) {
      const v = row.values[lineIdx];
      if (v === null || !Number.isFinite(v)) {
        connected = false;
        continue;
      }
      const x = xOf(row.time);
      const y = yOf(v);
      if (connected) {
        ctx.lineTo(x, y);
      } else {
        ctx.moveTo(x, y);
      }
      connected = true;
    }
    ctx.stroke();
  }

  ctx.draw();
}

onMounted(() => {
  measureWidth(draw);
});

watch(
  () => [props.plot, props.window.start, props.window.end, props.selectedTime, canvasWidth.value],
  () => {
    draw();
  },
  { deep: false },
);
</script>

<template>
  <view class="indicator-panel">
    <view class="panel-header">
      <view class="panel-legend">
        <text v-if="plot.kind !== 'RSI'" class="panel-kind">{{ plot.kind }}</text>
        <text
          v-for="(name, idx) in plot.names"
          :key="name"
          class="panel-val"
          :class="legendToneClass(idx, plot.legendValues[idx] ?? null)"
        >
          {{ name }} {{ formatLegendValue(plot.legendValues[idx] ?? null) }}
        </text>
      </view>

      <view class="panel-right">
        <view
          v-if="regimeBadge"
          class="regime-badge"
          :class="badgeToneClass(regimeBadge.tone)"
          @tap="emit('open-knowledge', knowledgeId)"
        >
          <text class="regime-badge-text">{{ regimeBadge.text }}</text>
        </view>
        <view
          v-else
          class="panel-guide"
          @tap="emit('open-knowledge', knowledgeId)"
        >
          <text class="panel-guide-text">?</text>
        </view>
      </view>
    </view>

    <canvas
      :id="canvasId"
      :canvas-id="canvasId"
      class="panel-canvas"
      :style="{ height: `${height}px` }"
    />
  </view>
</template>

<style scoped>
.indicator-panel {
  border-top: var(--gold-border-divider);
  padding-top: var(--gold-space-14);
  margin-top: var(--gold-space-14);
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-8);
  margin-bottom: var(--gold-space-8);
}

.panel-legend {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--gold-space-10);
  min-width: 0;
}

.panel-kind {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
}

.panel-val {
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-medium);
}

.legend-val-s0 {
  color: var(--gold-color-chart-secondary);
}

.legend-val-s1 {
  color: var(--gold-color-chart-tertiary);
}

.legend-val-s2 {
  color: var(--gold-color-temp-cool);
}

.legend-val-up {
  color: var(--gold-color-up);
}

.legend-val-down {
  color: var(--gold-color-down);
}

.legend-val-muted {
  color: var(--gold-color-text-muted);
}

.panel-right {
  flex-shrink: 0;
  display: flex;
  align-items: center;
}

.regime-badge {
  padding: var(--gold-space-4) var(--gold-space-12);
  border-radius: var(--gold-radius-round);
}

.regime-badge-favorable {
  background: var(--gold-color-accent-bg);
  color: var(--gold-color-accent-soft);
}

.regime-badge-caution {
  background: var(--gold-color-warm-bg);
  color: var(--gold-color-temp-warm);
}

.regime-badge-weak {
  background: var(--gold-color-surface-elevated);
  color: var(--gold-color-text-secondary);
}

.regime-badge-text {
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-semibold);
  line-height: var(--gold-leading-snug);
  white-space: nowrap;
}

.panel-guide {
  width: 30rpx;
  height: 30rpx;
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-surface-elevated);
  border: var(--gold-border-card);
  display: flex;
  align-items: center;
  justify-content: center;
}

.panel-guide-text {
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-muted);
  line-height: var(--gold-leading-none);
}

.panel-canvas {
  width: 100%;
  display: block;
}
</style>
