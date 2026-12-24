<script setup lang="ts">
/**
 * 短长双周期状态对照卡（DualHorizonCard）。
 * 展示短长组合标签、双周期状态对比条、客观组合解读、200日均线偏离与上海金溢价。
 */
import type { MacroActionGuide } from "@/types/macro";
import type { MacroDualHorizonSummary } from "@/utils/macro/presentation";
import {
  changeColorToken,
  formatPercent,
  objectiveDomesticPremiumNote,
  objectiveMa200Note,
  temperatureColorToken,
} from "@/utils/macro/presentation";

defineProps<{
  dual: MacroDualHorizonSummary;
  guide: MacroActionGuide;
}>();
</script>

<template>
  <view class="gold-card dual-card">
    <view class="dual-header">
      <text class="dual-title">短长周期状态对照</text>
      <text class="dual-pattern">{{ dual.combinedPatternLabel }}</text>
    </view>

    <view class="dual-strip">
      <view class="dual-side">
        <view
          class="dual-dot"
          :style="{ backgroundColor: temperatureColorToken(dual.shortTermLevel) }"
        />
        <text class="dual-side-text">
          短期 {{ dual.shortTermScore.toFixed(1) }}° · {{ dual.shortTermState }}
        </text>
      </view>
      <text class="dual-cross">×</text>
      <view class="dual-side dual-side-right">
        <text class="dual-side-text">
          长期 {{ dual.longTermScoreText }} · {{ dual.longTermState }}
        </text>
      </view>
    </view>

    <text class="dual-summary">{{ dual.combinedSummary }}</text>

    <view class="cushion-row">
      <view class="cushion-tile">
        <text class="cushion-label">200日均线偏离</text>
        <text
          class="cushion-val"
          :style="{ color: changeColorToken(guide.ma200_deviation_pct) }"
        >
          {{ formatPercent(guide.ma200_deviation_pct, true) }}
        </text>
        <text class="cushion-note">{{ objectiveMa200Note(guide) }}</text>
      </view>
      <view class="cushion-tile">
        <text class="cushion-label">上海金溢价</text>
        <text
          class="cushion-val"
          :style="{ color: changeColorToken(guide.domestic_premium_pct) }"
        >
          {{ formatPercent(guide.domestic_premium_pct, true) }}
        </text>
        <text class="cushion-note">{{ objectiveDomesticPremiumNote(guide) }}</text>
      </view>
    </view>
  </view>
</template>

<style scoped>
.dual-card {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-16);
}

.dual-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--gold-space-12);
}

.dual-title {
  font-size: var(--gold-font-30);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-accent);
}

.dual-pattern {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-on-accent);
  background: var(--gold-color-accent);
  padding: var(--gold-space-6) var(--gold-space-16);
  border-radius: var(--gold-radius-round);
}

.dual-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-10);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  border-radius: var(--gold-radius-xs);
  padding: var(--gold-space-16);
}

.dual-side {
  display: flex;
  align-items: center;
  gap: var(--gold-space-8);
  flex: 1;
}

.dual-side-right {
  justify-content: flex-end;
}

.dual-dot {
  width: 12rpx;
  height: 12rpx;
  border-radius: var(--gold-radius-round);
  flex-shrink: 0;
}

.dual-side-text {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
}

.dual-cross {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
}

.dual-summary {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
  line-height: var(--gold-leading-relaxed);
}

.cushion-row {
  display: flex;
  gap: var(--gold-space-16);
}

.cushion-tile {
  flex: 1;
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  border-radius: var(--gold-radius-xs);
  padding: var(--gold-space-18);
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-8);
}

.cushion-label {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-muted);
}

.cushion-val {
  font-size: var(--gold-font-32);
  font-weight: var(--gold-weight-bold);
  font-variant-numeric: tabular-nums;
}

.cushion-note {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-muted);
  line-height: var(--gold-leading-normal);
}
</style>
