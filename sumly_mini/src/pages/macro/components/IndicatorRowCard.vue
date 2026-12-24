<script setup lang="ts">
/**
 * 宏观单指标卡片（供美国国债与宏观全景板块复用）。
 * 展示最新值、主周期变化、历史分位胶囊、纯 WXSS 迷你趋势条与白话解读，点击进入详情页。
 */
import { computed } from "vue";
import type { MacroIndicatorSummary } from "@/types/macro";
import {
  changeColorToken,
  changeLabel,
  formatDelta,
  formatValue,
  frequencyLabel,
  goldRelationLabel,
  normalizedSparkline,
  resolveDisplayedChanges,
  resolveDisplayedPercentile,
  temperatureBgTokenForScore,
  temperatureColorTokenForScore,
} from "@/utils/macro/presentation";

const props = defineProps<{
  summary: MacroIndicatorSummary;
}>();

const emit = defineEmits<{
  (e: "select", seriesId: string): void;
}>();

const primaryChange = computed(() => {
  if (props.summary.primary_change) return props.summary.primary_change;
  return resolveDisplayedChanges(props.summary)[0] ?? null;
});

const percentile = computed(() => resolveDisplayedPercentile(props.summary));

const sparkBars = computed(() => {
  const norm = normalizedSparkline(props.summary.sparkline ?? []);
  if (norm.length === 0) return [];
  // 收敛到最多 14 根细柱，保持微信小程序滚动流畅
  const maxBars = 14;
  if (norm.length <= maxBars) return norm;
  const sampled: number[] = [];
  for (let i = 0; i < maxBars; i += 1) {
    const idx = Math.round((i / (maxBars - 1)) * (norm.length - 1));
    sampled.push(norm[idx]);
  }
  return sampled;
});

const sparkColor = computed(() => {
  const token = changeColorToken(primaryChange.value?.value);
  return token === "var(--gold-color-text-muted)" ? "var(--gold-color-accent)" : token;
});

function handleTap() {
  emit("select", props.summary.series_id);
}
</script>

<template>
  <view
    class="indicator-card"
    hover-class="indicator-card-hover"
    @tap="handleTap"
  >
    <view class="indicator-top">
      <view class="indicator-title-col">
        <view class="indicator-title-row">
          <text class="indicator-name">{{ summary.name_zh || summary.series_id }}</text>
          <text class="indicator-relation">{{ goldRelationLabel(summary.gold_relation) }}</text>
        </view>
        <text class="indicator-meta">
          {{ summary.series_id }} · {{ frequencyLabel(summary.frequency) }}
        </text>
      </view>

      <view v-if="sparkBars.length >= 2" class="sparkline-box">
        <view
          v-for="(bar, idx) in sparkBars"
          :key="idx"
          class="sparkline-bar"
          :style="{
            height: `${Math.max(18, Math.round(bar * 100))}%`,
            backgroundColor: sparkColor,
          }"
        />
      </view>
      <text v-else class="sparkline-empty">趋势待同步</text>
    </view>

    <view class="indicator-value-row">
      <view class="indicator-value-left">
        <text class="indicator-value">{{ formatValue(summary.latest_value, summary.unit) }}</text>
        <text
          v-if="primaryChange"
          class="indicator-change"
          :style="{ color: changeColorToken(primaryChange.value) }"
        >
          {{ changeLabel(primaryChange.window, true) }} {{ formatDelta(primaryChange.value, summary.unit) }}
        </text>
      </view>

      <view class="indicator-value-right">
        <text
          v-if="percentile.value !== null"
          class="indicator-pct-pill"
          :style="{
            color: temperatureColorTokenForScore(percentile.value),
            backgroundColor: temperatureBgTokenForScore(percentile.value),
          }"
        >
          {{ percentile.label }}
        </text>
        <text class="indicator-arrow">›</text>
      </view>
    </view>

    <text v-if="summary.plain_note" class="indicator-note">{{ summary.plain_note }}</text>
  </view>
</template>

<style scoped>
.indicator-card {
  background: var(--gold-component-card-bg);
  border: var(--gold-component-card-border);
  border-radius: var(--gold-radius-sm);
  padding: var(--gold-space-24);
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-12);
}

.indicator-card-hover {
  opacity: 0.88;
}

.indicator-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--gold-space-16);
}

.indicator-title-col {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-4);
  flex: 1;
  min-width: 0;
}

.indicator-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--gold-space-8);
}

.indicator-name {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
}

.indicator-relation {
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-accent-soft);
  background: var(--gold-color-accent-bg);
  padding: var(--gold-space-2) var(--gold-space-10);
  border-radius: var(--gold-radius-2xs);
}

.indicator-meta {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-faint);
}

.sparkline-box {
  width: 112rpx;
  height: 44rpx;
  display: flex;
  align-items: flex-end;
  gap: var(--gold-space-4);
  flex-shrink: 0;
}

.sparkline-bar {
  flex: 1;
  border-radius: var(--gold-radius-2xs);
  opacity: 0.85;
}

.sparkline-empty {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-faint);
  flex-shrink: 0;
}

.indicator-value-row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: var(--gold-space-12);
}

.indicator-value-left {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: var(--gold-space-12);
}

.indicator-value {
  font-size: var(--gold-font-34);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
  font-variant-numeric: tabular-nums;
}

.indicator-change {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-semibold);
  font-variant-numeric: tabular-nums;
}

.indicator-value-right {
  display: flex;
  align-items: center;
  gap: var(--gold-space-8);
  flex-shrink: 0;
}

.indicator-pct-pill {
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-semibold);
  padding: var(--gold-space-4) var(--gold-space-12);
  border-radius: var(--gold-radius-round);
  font-variant-numeric: tabular-nums;
}

.indicator-arrow {
  font-size: var(--gold-font-32);
  color: var(--gold-color-text-faint);
  line-height: var(--gold-leading-none);
}

.indicator-note {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
  line-height: var(--gold-leading-normal);
}
</style>
