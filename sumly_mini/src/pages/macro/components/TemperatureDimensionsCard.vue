<script setup lang="ts">
/**
 * 短期五维温度明细卡（TemperatureDimensionsCard）。
 * 展示五维权重、得分进度条与客观摘要，支持点击展开/收起各维度细分指标。
 */
import { ref } from "vue";
import type { MacroTemperatureDimension } from "@/types/macro";
import {
  clampedTemperatureScore,
  dimensionDisplayName,
  dimensionDisplaySummary,
  dimensionMetricEntries,
  normalizeTemperatureLevel,
  temperatureColorToken,
} from "@/utils/macro/presentation";

defineProps<{
  dimensions: MacroTemperatureDimension[];
}>();

const expandedKey = ref<string | null>(null);

function toggleDimension(key: string) {
  expandedKey.value = expandedKey.value === key ? null : key;
}

function dimensionColor(status: string, available: boolean): string {
  if (!available) return "var(--gold-color-text-faint)";
  return temperatureColorToken(normalizeTemperatureLevel(status));
}

function dimensionBarWidth(score: number): string {
  return `${Math.max(4, Math.round(clampedTemperatureScore(score)))}%`;
}
</script>

<template>
  <view class="gold-card dim-card">
    <view class="dim-header">
      <text class="section-title">短期温度 · 五维拆解</text>
      <text class="dim-hint">点击维度展开细项</text>
    </view>

    <view v-if="dimensions.length === 0" class="empty-box">
      <text class="empty-text">暂无维度拆分数据</text>
    </view>
    <view v-else class="dim-list">
      <view
        v-for="dim in dimensions"
        :key="dim.key"
        class="dim-item"
        @tap="toggleDimension(dim.key)"
      >
        <view class="dim-top">
          <view class="dim-name-wrap">
            <text class="dim-name">{{ dimensionDisplayName(dim) }}</text>
            <text class="dim-weight">权重 {{ Math.round(dim.weight * 100) }}%</text>
          </view>
          <view class="dim-score-wrap">
            <text
              v-if="dim.available"
              class="dim-score"
              :style="{ color: dimensionColor(dim.status, dim.available) }"
            >
              {{ clampedTemperatureScore(dim.score).toFixed(1) }}°
            </text>
            <text v-else class="dim-missing">暂缺</text>
            <text class="dim-chevron">{{ expandedKey === dim.key ? "▴" : "▾" }}</text>
          </view>
        </view>

        <view class="dim-track">
          <view
            v-if="dim.available"
            class="dim-fill"
            :style="{
              width: dimensionBarWidth(dim.score),
              backgroundColor: dimensionColor(dim.status, dim.available),
            }"
          />
        </view>

        <text class="dim-summary">{{ dimensionDisplaySummary(dim) }}</text>

        <view v-if="expandedKey === dim.key" class="dim-metrics">
          <view
            v-for="entry in dimensionMetricEntries(dim)"
            :key="entry.key"
            class="dim-metric-row"
          >
            <text class="dim-metric-label">{{ entry.label }}</text>
            <text class="dim-metric-val">{{ entry.valueText }}</text>
          </view>
          <text v-if="dimensionMetricEntries(dim).length === 0" class="dim-metric-empty">
            当前维度暂无底层细分指标
          </text>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped>
.dim-card {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-16);
}

.dim-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--gold-space-12);
}

.section-title {
  font-size: var(--gold-font-30);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
}

.dim-hint {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
}

.empty-box {
  display: flex;
  justify-content: center;
  padding: var(--gold-space-24) 0;
}

.empty-text {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
}

.dim-list {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-14);
}

.dim-item {
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  border-radius: var(--gold-radius-xs);
  padding: var(--gold-space-18);
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-10);
}

.dim-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--gold-space-12);
}

.dim-name-wrap,
.dim-score-wrap {
  display: flex;
  align-items: center;
  gap: var(--gold-space-10);
}

.dim-name {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
}

.dim-weight,
.dim-chevron {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
}

.dim-score {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-bold);
  font-variant-numeric: tabular-nums;
}

.dim-missing {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-faint);
  background: var(--gold-color-surface-elevated);
  padding: var(--gold-space-2) var(--gold-space-10);
  border-radius: var(--gold-radius-2xs);
}

.dim-track {
  width: 100%;
  height: 10rpx;
  background: var(--gold-color-surface-elevated);
  border-radius: var(--gold-radius-round);
  overflow: hidden;
}

.dim-fill {
  height: 100%;
  border-radius: var(--gold-radius-round);
}

.dim-summary {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-muted);
  line-height: var(--gold-leading-normal);
}

.dim-metrics {
  border-top: var(--gold-border-divider);
  padding-top: var(--gold-space-12);
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-8);
}

.dim-metric-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.dim-metric-label,
.dim-metric-empty {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
}

.dim-metric-val {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
  font-variant-numeric: tabular-nums;
}
</style>
