<script setup lang="ts">
/**
 * 长期宏观正交五支柱卡（MacroRegimeCard）。
 * 展示长期宏观总分、状态胶囊、进度条、降级/陈旧警告与 5 支柱明细列表。
 */
import { computed } from "vue";
import type { MacroRegimeSummary } from "@/types/macro";
import type { MacroDualHorizonSummary } from "@/utils/macro/presentation";
import {
  clampedTemperatureScore,
  displayDay,
  formatPillarScore,
  formatPillarWeight,
  formatValue,
  isPillarStale,
  pillarDisplayName,
  regimeBgToken,
  regimeColorToken,
} from "@/utils/macro/presentation";

const props = defineProps<{
  regime: MacroRegimeSummary;
  dual: MacroDualHorizonSummary;
}>();

const clampedScore = computed(() => clampedTemperatureScore(props.dual.longTermScore));
const progressWidth = computed(() => `${Math.max(4, Math.round(clampedScore.value))}%`);
const tintColor = computed(() => regimeColorToken(props.dual.longTermRegime));
const tintBg = computed(() => regimeBgToken(props.dual.longTermRegime));
const hasWarnings = computed(
  () => Boolean(props.regime.degraded) || (props.regime.stale_pillars?.length ?? 0) > 0,
);
const pillars = computed(() => props.regime.pillars ?? []);
</script>

<template>
  <view class="gold-card regime-card">
    <view class="regime-header">
      <text class="regime-title">长期 · 宏观背景</text>
      <view
        class="regime-pill"
        :style="{ color: tintColor, backgroundColor: tintBg }"
      >
        <text class="regime-pill-text">{{ dual.longTermState }}</text>
      </view>
    </view>

    <view class="regime-score-row">
      <view class="regime-score-main">
        <text class="regime-score-num">{{ clampedScore.toFixed(1) }}</text>
        <text class="regime-score-unit">/ 100分</text>
      </view>
      <text class="regime-subtitle">美债 / 财政 / 央行购金 / 美元外储 / 实际利率</text>
    </view>

    <view class="regime-bar-track">
      <view
        class="regime-bar-fill"
        :style="{ width: progressWidth, backgroundColor: tintColor }"
      />
    </view>

    <view v-if="hasWarnings" class="regime-warning-row">
      <text v-if="regime.degraded" class="regime-warning-chip">部分支柱降级</text>
      <text v-if="(regime.stale_pillars?.length ?? 0) > 0" class="regime-warning-chip">含陈旧指标</text>
    </view>

    <view v-if="pillars.length > 0" class="pillar-list">
      <view
        v-for="pillar in pillars"
        :key="pillar.key"
        class="pillar-row"
      >
        <view class="pillar-left">
          <view class="pillar-name-row">
            <text class="pillar-name">{{ pillarDisplayName(pillar) }}</text>
            <text v-if="!pillar.available" class="pillar-tag-missing">暂缺</text>
            <text v-else-if="isPillarStale(pillar, regime)" class="pillar-tag-stale">陈旧</text>
          </view>
          <view class="pillar-meta-row">
            <text class="pillar-meta">{{ displayDay(pillar.as_of) }}</text>
            <text v-if="pillar.value !== null && pillar.value !== undefined" class="pillar-meta">
              · {{ formatValue(pillar.value, pillar.unit) }}
            </text>
          </view>
        </view>
        <view class="pillar-right">
          <text class="pillar-weight">{{ formatPillarWeight(pillar.weight) }}</text>
          <text class="pillar-score">{{ formatPillarScore(pillar) }}</text>
        </view>
      </view>
    </view>

    <text class="regime-note">{{ dual.longTermDetailNote }}</text>
  </view>
</template>

<style scoped>
.regime-card {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-16);
}

.regime-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--gold-space-12);
}

.regime-title {
  font-size: var(--gold-font-30);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-accent);
}

.regime-pill {
  padding: var(--gold-space-6) var(--gold-space-16);
  border-radius: var(--gold-radius-round);
}

.regime-pill-text {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
}

.regime-score-row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: var(--gold-space-12);
}

.regime-score-main {
  display: flex;
  align-items: baseline;
  gap: var(--gold-space-8);
}

.regime-score-num {
  font-size: var(--gold-font-44);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
  font-variant-numeric: tabular-nums;
}

.regime-score-unit {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
}

.regime-subtitle {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-faint);
  text-align: right;
  flex: 1;
}

.regime-bar-track {
  width: 100%;
  height: 12rpx;
  background: var(--gold-color-surface-elevated);
  border-radius: var(--gold-radius-round);
  overflow: hidden;
}

.regime-bar-fill {
  height: 100%;
  border-radius: var(--gold-radius-round);
}

.regime-warning-row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--gold-space-8);
}

.regime-warning-chip {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-medium);
  color: var(--gold-color-temp-warm);
  background: var(--gold-color-warm-bg);
  padding: var(--gold-space-4) var(--gold-space-14);
  border-radius: var(--gold-radius-round);
}

.pillar-list {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-10);
}

.pillar-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--gold-space-12);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  border-radius: var(--gold-radius-xs);
  padding: var(--gold-space-14) var(--gold-space-16);
}

.pillar-left {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-4);
  flex: 1;
  min-width: 0;
}

.pillar-name-row {
  display: flex;
  align-items: center;
  gap: var(--gold-space-8);
}

.pillar-name {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
}

.pillar-tag-stale {
  font-size: var(--gold-font-20);
  color: var(--gold-color-temp-warm);
  background: var(--gold-color-warm-bg);
  padding: var(--gold-space-2) var(--gold-space-10);
  border-radius: var(--gold-radius-round);
}

.pillar-tag-missing {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-faint);
  background: var(--gold-color-surface-elevated);
  padding: var(--gold-space-2) var(--gold-space-10);
  border-radius: var(--gold-radius-round);
}

.pillar-meta-row {
  display: flex;
  align-items: center;
  gap: var(--gold-space-6);
}

.pillar-meta {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-faint);
  font-variant-numeric: tabular-nums;
}

.pillar-right {
  display: flex;
  align-items: baseline;
  gap: var(--gold-space-14);
  flex-shrink: 0;
}

.pillar-weight {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-muted);
  font-variant-numeric: tabular-nums;
}

.pillar-score {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
  min-width: 68rpx;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.regime-note {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
  line-height: var(--gold-leading-relaxed);
}
</style>
