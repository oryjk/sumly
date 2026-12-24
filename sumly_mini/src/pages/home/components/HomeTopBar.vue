<script setup lang="ts">
import GoldIcon from "@/components/GoldIcon/GoldIcon.vue";
/**
 * HomeTopBar —— 首页顶栏三段布局（对齐 iOS 1.0.11）：
 * 左侧「温度计入口胶囊」、中间「国内金 / 伦敦金」胶囊切换、右侧「算一算胶囊」。
 */
import { computed } from "vue";
import type { MacroTemperatureReport } from "@/types/macro";
import type { MarketBasis } from "@/types/market";

const props = withDefaults(
  defineProps<{
    basis: MarketBasis;
    switching?: boolean;
    temperature?: MacroTemperatureReport | null;
  }>(),
  { switching: false, temperature: null },
);

const emit = defineEmits<{
  (e: "open-macro"): void;
  (e: "switch-basis", basis: MarketBasis): void;
  (e: "open-calculator"): void;
}>();

const hasTemperatureScore = computed(() => {
  const report = props.temperature;
  return Boolean(report && Number.isFinite(report.score) && !report.degraded);
});

const temperatureLabel = computed(() => {
  const report = props.temperature;
  if (!report || !Number.isFinite(report.score)) return "温度";
  return `${Math.round(Math.min(100, Math.max(0, report.score)))}°`;
});

const temperatureToneClass = computed(() => {
  const level = props.temperature?.level;
  if (!hasTemperatureScore.value || !level) return "top-pill-temp-default";
  return `top-pill-temp-${level}`;
});

function onSelectBasis(next: MarketBasis) {
  if (props.switching || next === props.basis) return;
  emit("switch-basis", next);
}
</script>

<template>
  <view class="home-top-bar">
    <view
      class="top-pill top-pill-left"
      :class="temperatureToneClass"
      hover-class="top-pill-hover"
      @tap="emit('open-macro')"
    >
      <GoldIcon name="thermometer" />
      <text class="top-pill-text">{{ temperatureLabel }}</text>
    </view>

    <view class="basis-segment" :class="{ 'basis-segment-busy': switching }">
      <view
        class="basis-option"
        :class="{ 'basis-option-active': basis === 'domestic' }"
        @tap="onSelectBasis('domestic')"
      >
        <text class="basis-option-text">国内金</text>
      </view>
      <view
        class="basis-option"
        :class="{ 'basis-option-active': basis === 'international' }"
        @tap="onSelectBasis('international')"
      >
        <text class="basis-option-text">伦敦金</text>
      </view>
    </view>

    <view
      class="top-pill top-pill-right"
      hover-class="top-pill-hover"
      @tap="emit('open-calculator')"
    >
      <GoldIcon name="calculator" /><text class="top-pill-text">算一算</text>
    </view>
  </view>
</template>

<style scoped>
.home-top-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-12);
  padding: 0 0 var(--gold-space-18);
}

.top-pill {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--gold-space-6);
  height: 74rpx;
  padding: 0 var(--gold-space-14);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-surface);
  border: var(--gold-border-card);
  flex-shrink: 0;
}

.top-pill-right {
  border-color: var(--gold-color-accent-border);
  color: var(--gold-color-accent-soft);
}

.top-pill-hover {
  opacity: 0.78;
}

.top-pill-dot {
  width: 12rpx;
  height: 12rpx;
  border-radius: var(--gold-radius-round);
  background: currentColor;
}

.top-pill-text {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-semibold);
  line-height: var(--gold-leading-none);
  white-space: nowrap;
}

.top-pill-temp-default {
  color: var(--gold-color-accent-soft);
}

.top-pill-temp-freezing {
  color: var(--gold-color-temp-freezing);
}

.top-pill-temp-cool {
  color: var(--gold-color-temp-cool);
}

.top-pill-temp-neutral {
  color: var(--gold-color-temp-neutral);
}

.top-pill-temp-warm {
  color: var(--gold-color-temp-warm);
}

.top-pill-temp-hot {
  color: var(--gold-color-temp-hot);
}

.basis-segment {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: var(--gold-space-4);
  padding: var(--gold-space-6);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-surface);
  border: var(--gold-border-card);
}

.basis-segment-busy {
  opacity: 0.72;
}

.basis-option {
  flex: 1;
  min-width: 0;
  height: 60rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 var(--gold-space-10);
  border-radius: var(--gold-radius-round);
  color: var(--gold-color-text-secondary);
}

.basis-option-active {
  background: var(--gold-color-accent);
  color: var(--gold-color-on-accent);
}

.basis-option-text {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-semibold);
  line-height: var(--gold-leading-none);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
