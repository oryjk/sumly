<script setup lang="ts">
/**
 * 黄金温度计半圆弧仪表盘（Canvas 绘制 0–100° 刻度、五段冷热渐变弧与指针）。
 * 兼容微信小程序与 H5，不依赖任何浏览器 DOM API。
 */
import { computed, getCurrentInstance, onMounted, watch } from "vue";
import type { MacroTemperatureLevel } from "@/types/macro";
import {
  clampedTemperatureScore,
  temperatureBgToken,
  temperatureCanvasColor,
  temperatureColorToken,
  temperatureLevelLabel,
} from "@/utils/macro/presentation";

const props = withDefaults(
  defineProps<{
    score: number;
    level: MacroTemperatureLevel;
    levelLabel?: string;
    canvasId?: string;
  }>(),
  {
    levelLabel: "",
    canvasId: "macro-temp-gauge",
  },
);

const instance = getCurrentInstance();

const CANVAS_WIDTH = 240;
const CANVAS_HEIGHT = 152;
const CENTER_X = CANVAS_WIDTH / 2;
const CENTER_Y = 126;
const RADIUS = 92;
const LINE_WIDTH = 13;

// 半圆弧从左端 180°（PI）顺时针扫到右端 360°（2*PI）
const START_ANGLE = Math.PI;
const SWEEP_ANGLE = Math.PI;

const clamped = computed(() => clampedTemperatureScore(props.score));
const scoreText = computed(() => `${clamped.value.toFixed(1)}°`);
const resolvedLabel = computed(() => temperatureLevelLabel(props.level, props.levelLabel));
const accentColorToken = computed(() => temperatureColorToken(props.level));
const accentBgToken = computed(() => temperatureBgToken(props.level));

// 五段冷热过渡色（decorative，与 gold-tokens.css 温度语义色保持一致）
const GRADIENT_STOPS: ReadonlyArray<{ stop: number; color: string }> = [
  { stop: 0, color: "#56b4e9" },
  { stop: 0.25, color: "#3dd68c" },
  { stop: 0.5, color: "#ffe08a" },
  { stop: 0.75, color: "#f59e0b" },
  { stop: 1, color: "#ff5d5d" },
];

function lerpChannel(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function colorAtRatio(ratio: number): string {
  const t = Math.min(Math.max(ratio, 0), 1);
  for (let i = 0; i < GRADIENT_STOPS.length - 1; i += 1) {
    const cur = GRADIENT_STOPS[i];
    const next = GRADIENT_STOPS[i + 1];
    if (t <= next.stop) {
      const localT = (t - cur.stop) / Math.max(next.stop - cur.stop, 1e-6);
      const [r1, g1, b1] = parseHex(cur.color);
      const [r2, g2, b2] = parseHex(next.color);
      return `rgb(${lerpChannel(r1, r2, localT)},${lerpChannel(g1, g2, localT)},${lerpChannel(b1, b2, localT)})`;
    }
  }
  return GRADIENT_STOPS[GRADIENT_STOPS.length - 1].color;
}

function drawGauge() {
  const ctx = uni.createCanvasContext(props.canvasId, instance?.proxy);
  ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  // 1. 背景轨道
  ctx.beginPath();
  ctx.setLineWidth(LINE_WIDTH);
  ctx.setLineCap("round");
  ctx.setStrokeStyle("#34312f");
  ctx.arc(CENTER_X, CENTER_Y, RADIUS, START_ANGLE, START_ANGLE + SWEEP_ANGLE, false);
  ctx.stroke();

  // 2. 内侧刻度线（每 5° 一格，0/20/40/60/80/100 为主刻度）
  for (let v = 0; v <= 100; v += 5) {
    const angle = START_ANGLE + (v / 100) * SWEEP_ANGLE;
    const isMajor = v % 20 === 0;
    const outerR = RADIUS - LINE_WIDTH / 2 - 6;
    const innerR = outerR - (isMajor ? 8 : 4);
    ctx.beginPath();
    ctx.setLineWidth(isMajor ? 1.5 : 1);
    ctx.setLineCap("round");
    ctx.setStrokeStyle(isMajor ? "rgba(242,242,245,0.45)" : "rgba(163,163,163,0.28)");
    ctx.moveTo(CENTER_X + Math.cos(angle) * outerR, CENTER_Y + Math.sin(angle) * outerR);
    ctx.lineTo(CENTER_X + Math.cos(angle) * innerR, CENTER_Y + Math.sin(angle) * innerR);
    ctx.stroke();
  }

  // 3. 分段冷热渐变进度弧（全平台稳定，无 conicGradient 兼容差异）
  const progress = clamped.value / 100;
  const totalSteps = 48;
  const activeSteps = Math.max(1, Math.round(totalSteps * progress));
  for (let i = 0; i < activeSteps; i += 1) {
    const r0 = i / totalSteps;
    const r1 = Math.min((i + 1.2) / totalSteps, Math.max(progress, 0.015));
    const a0 = START_ANGLE + r0 * SWEEP_ANGLE;
    const a1 = START_ANGLE + r1 * SWEEP_ANGLE;
    ctx.beginPath();
    ctx.setLineWidth(LINE_WIDTH);
    ctx.setLineCap(i === 0 || i === activeSteps - 1 ? "round" : "butt");
    ctx.setStrokeStyle(colorAtRatio((r0 + r1) / 2));
    ctx.arc(CENTER_X, CENTER_Y, RADIUS, a0, a1, false);
    ctx.stroke();
  }

  // 4. 径向短指针 + 终点指示圆点
  const accentHex = temperatureCanvasColor(props.level);
  const pointerAngle = START_ANGLE + progress * SWEEP_ANGLE;
  const ptrBaseR = RADIUS - LINE_WIDTH / 2 - 20;
  const ptrTipR = RADIUS - 7;
  ctx.beginPath();
  ctx.setLineWidth(2.4);
  ctx.setLineCap("round");
  ctx.setStrokeStyle(accentHex);
  ctx.moveTo(CENTER_X + Math.cos(pointerAngle) * ptrBaseR, CENTER_Y + Math.sin(pointerAngle) * ptrBaseR);
  ctx.lineTo(CENTER_X + Math.cos(pointerAngle) * ptrTipR, CENTER_Y + Math.sin(pointerAngle) * ptrTipR);
  ctx.stroke();

  const dotX = CENTER_X + Math.cos(pointerAngle) * RADIUS;
  const dotY = CENTER_Y + Math.sin(pointerAngle) * RADIUS;
  ctx.beginPath();
  ctx.setFillStyle("#f2f2f5");
  ctx.arc(dotX, dotY, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.setLineWidth(3);
  ctx.setStrokeStyle(accentHex);
  ctx.arc(dotX, dotY, 7, 0, Math.PI * 2);
  ctx.stroke();

  ctx.draw();
}

onMounted(drawGauge);
watch([clamped, () => props.level, () => props.canvasId], drawGauge);
</script>

<template>
  <view class="gauge-wrap">
    <view class="gauge-stage">
      <canvas
        :canvas-id="canvasId"
        :id="canvasId"
        class="gauge-canvas"
      />
      <view class="gauge-center">
        <text class="gauge-score">{{ scoreText }}</text>
        <view
          class="gauge-badge"
          :style="{ color: accentColorToken, backgroundColor: accentBgToken }"
        >
          <text class="gauge-badge-text">{{ resolvedLabel }}</text>
        </view>
      </view>
    </view>
    <view class="gauge-axis-labels">
      <text class="gauge-axis-text">0° 极冷</text>
      <text class="gauge-axis-text">50° 中性</text>
      <text class="gauge-axis-text">100° 极热</text>
    </view>
  </view>
</template>

<style scoped>
.gauge-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.gauge-stage {
  position: relative;
  width: 240px;
  height: 152px;
  display: flex;
  justify-content: center;
  align-items: flex-end;
}

.gauge-canvas {
  width: 240px;
  height: 152px;
  display: block;
}

.gauge-center {
  position: absolute;
  left: 0;
  right: 0;
  bottom: var(--gold-space-8);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--gold-space-6);
  pointer-events: none;
}

.gauge-score {
  font-size: var(--gold-font-52);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
  line-height: var(--gold-leading-none);
  font-variant-numeric: tabular-nums;
}

.gauge-badge {
  padding: var(--gold-space-4) var(--gold-space-16);
  border-radius: var(--gold-radius-round);
}

.gauge-badge-text {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
}

.gauge-axis-labels {
  width: 240px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: var(--gold-space-4);
}

.gauge-axis-text {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-faint);
}
</style>
