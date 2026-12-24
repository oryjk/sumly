<script setup lang="ts">
/**
 * 持仓洞察卡（对齐 iOS 1.0.11 HoldingsInsightsCard.swift）：
 * - 展示资产构成分布占比条（按品类 / 按品牌切换）；
 * - 加权平均成本与组合保本价对比；
 * - 盈亏分布摘要；
 * - 快捷入口：在行情图看保本线与买入点。
 */
import { computed, ref } from "vue";
import {
  summarizeHoldingsInsights,
  type AllocationGrouping,
} from "@/utils/holdings/insights";
import { formatMoney, formatSignedMoney } from "@/utils/holdings/presentation";
import { formatVaultGrams } from "@/utils/holdings/vault";
import type { HoldingRecord } from "@/types/holdings";

const props = defineProps<{
  records: HoldingRecord[];
  price: number | null;
  hideAmounts: boolean;
}>();

const emit = defineEmits<{
  (e: "open-market-overlay"): void;
}>();

const grouping = ref<AllocationGrouping>("assetType");

const summary = computed(() => summarizeHoldingsInsights(props.records, props.price));

const slices = computed(() =>
  grouping.value === "assetType"
    ? summary.value.allocationsByType
    : summary.value.allocationsByBrand,
);

const topSlices = computed(() => slices.value.slice(0, 5));

const SEGMENT_CLASSES = [
  "insights-seg-0",
  "insights-seg-1",
  "insights-seg-2",
  "insights-seg-3",
  "insights-seg-4",
];

function segmentClass(index: number): string {
  return SEGMENT_CLASSES[index % SEGMENT_CLASSES.length];
}

function shareWidth(share: number): string {
  return `${Math.max(4, Math.round(share * 100))}%`;
}

const priceGapClass = computed(() => {
  const diff = summary.value.priceVsBreakEven;
  if (diff === null || diff === 0) return "";
  return diff > 0 ? "insights-up" : "insights-down";
});
</script>

<template>
  <view v-if="summary.activeCount > 0" class="gold-card insights-card">
    <view class="insights-head">
      <view class="insights-title-group">
        <text class="insights-title">持仓洞察</text>
        <text class="insights-sub">共 {{ summary.activeCount }} 笔在持</text>
      </view>

      <view class="insights-toggle">
        <view
          class="insights-tab"
          :class="{ 'insights-tab-active': grouping === 'assetType' }"
          @tap="grouping = 'assetType'"
        >
          <text class="insights-tab-text">按品类</text>
        </view>
        <view
          class="insights-tab"
          :class="{ 'insights-tab-active': grouping === 'brand' }"
          @tap="grouping = 'brand'"
        >
          <text class="insights-tab-text">按品牌</text>
        </view>
      </view>
    </view>

    <view v-if="topSlices.length > 0" class="insights-allocation">
      <view class="insights-bar">
        <view
          v-for="(slice, index) in topSlices"
          :key="slice.id"
          class="insights-bar-seg"
          :class="segmentClass(index)"
          :style="{ width: shareWidth(slice.gramShare) }"
        />
      </view>

      <view class="insights-legend">
        <view v-for="(slice, index) in topSlices" :key="slice.id" class="insights-legend-row">
          <view class="insights-legend-left">
            <view class="insights-dot" :class="segmentClass(index)" />
            <text class="insights-legend-label">{{ slice.label }}</text>
          </view>
          <view class="insights-legend-right">
            <text class="insights-legend-share">
              {{ hideAmounts ? "••%" : `${Math.round(slice.gramShare * 100)}%` }}
            </text>
            <text class="insights-legend-grams">
              {{ hideAmounts ? "••g" : `${formatVaultGrams(slice.grams)}g` }}
            </text>
          </view>
        </view>
      </view>
    </view>

    <view class="insights-metrics">
      <view class="insights-metric-box">
        <text class="insights-metric-label">加权平均成本</text>
        <text class="insights-metric-value">
          {{ formatMoney(summary.weightedAvgCost, hideAmounts) }}
          <text class="insights-metric-unit">元/克</text>
        </text>
      </view>
      <view class="insights-metric-box">
        <text class="insights-metric-label">综合保本价</text>
        <text class="insights-metric-value insights-accent">
          {{ formatMoney(summary.breakEvenPrice, hideAmounts) }}
          <text class="insights-metric-unit">元/克</text>
        </text>
      </view>
    </view>

    <view class="insights-pnl-box">
      <template v-if="summary.referencePrice !== null">
        <view class="insights-pnl-row">
          <text class="insights-pnl-label">盈亏分布</text>
          <view class="insights-pnl-tags">
            <text class="insights-pnl-chip insights-chip-up">
              盈利 {{ summary.profitCount }} 笔{{ hideAmounts ? "" : ` · ${formatVaultGrams(summary.profitGrams)}g` }}
            </text>
            <text class="insights-pnl-chip insights-chip-down">
              亏损 {{ summary.lossCount }} 笔{{ hideAmounts ? "" : ` · ${formatVaultGrams(summary.lossGrams)}g` }}
            </text>
          </view>
        </view>
        <view v-if="summary.priceVsBreakEven !== null" class="insights-pnl-row">
          <text class="insights-pnl-label">现价较保本价</text>
          <text class="insights-pnl-gap" :class="priceGapClass">
            {{ formatSignedMoney(summary.priceVsBreakEven, hideAmounts) }} 元/克
          </text>
        </view>
      </template>
      <text v-else class="insights-no-quote">暂无实时报价，盈亏分布与价差待行情更新。</text>
    </view>

    <view
      class="insights-overlay-btn"
      hover-class="insights-overlay-hover"
      @tap="emit('open-market-overlay')"
    >
      <text class="insights-overlay-text">在行情图看保本线与买入点</text>
      <text class="insights-overlay-arrow">→</text>
    </view>
  </view>
</template>

<style scoped>
.insights-card {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-20);
}

.insights-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-12);
}

.insights-title-group {
  display: flex;
  align-items: baseline;
  gap: var(--gold-space-12);
}

.insights-title {
  font-size: var(--gold-font-30);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
}

.insights-sub {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
}

.insights-toggle {
  display: flex;
  align-items: center;
  gap: var(--gold-space-6);
  padding: var(--gold-space-4);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
}

.insights-tab {
  padding: var(--gold-space-6) var(--gold-space-16);
  border-radius: var(--gold-radius-round);
}

.insights-tab-active {
  background: var(--gold-color-accent);
}

.insights-tab-text {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-muted);
  font-weight: var(--gold-weight-medium);
}

.insights-tab-active .insights-tab-text {
  color: var(--gold-color-on-accent);
  font-weight: var(--gold-weight-bold);
}

.insights-allocation {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-14);
}

.insights-bar {
  display: flex;
  width: 100%;
  height: 16rpx;
  border-radius: var(--gold-radius-round);
  overflow: hidden;
  gap: var(--gold-space-4);
  background: var(--gold-color-bg);
}

.insights-bar-seg {
  height: 100%;
  border-radius: var(--gold-radius-2xs);
}

.insights-seg-0 {
  background: var(--gold-color-accent);
}

.insights-seg-1 {
  background: var(--gold-color-accent-soft);
}

.insights-seg-2 {
  background: var(--gold-color-chart-secondary);
}

.insights-seg-3 {
  background: var(--gold-color-chart-tertiary);
}

.insights-seg-4 {
  background: var(--gold-color-text-muted);
}

.insights-legend {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-10);
}

.insights-legend-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-12);
}

.insights-legend-left {
  display: flex;
  align-items: center;
  gap: var(--gold-space-10);
  flex: 1;
  min-width: 0;
}

.insights-dot {
  width: 14rpx;
  height: 14rpx;
  border-radius: var(--gold-radius-round);
  flex-shrink: 0;
}

.insights-legend-label {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-primary);
}

.insights-legend-right {
  display: flex;
  align-items: baseline;
  gap: var(--gold-space-12);
  flex-shrink: 0;
}

.insights-legend-share {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-accent-soft);
}

.insights-legend-grams {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-muted);
}

.insights-metrics {
  display: flex;
  gap: var(--gold-space-16);
}

.insights-metric-box {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-6);
  padding: var(--gold-space-16);
  border-radius: var(--gold-radius-sm);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
}

.insights-metric-label {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-muted);
}

.insights-metric-value {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
}

.insights-accent {
  color: var(--gold-color-accent);
}

.insights-metric-unit {
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-normal);
  color: var(--gold-color-text-faint);
  margin-left: var(--gold-space-4);
}

.insights-pnl-box {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-12);
  padding: var(--gold-space-16);
  border-radius: var(--gold-radius-sm);
  background: var(--gold-color-surface-elevated);
  border: var(--gold-border-subtle);
}

.insights-pnl-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-12);
}

.insights-pnl-label {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
}

.insights-pnl-tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--gold-space-10);
}

.insights-pnl-chip {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
  padding: var(--gold-space-4) var(--gold-space-12);
  border-radius: var(--gold-radius-round);
}

.insights-chip-up {
  color: var(--gold-color-up);
  background: var(--gold-color-up-bg);
}

.insights-chip-down {
  color: var(--gold-color-down);
  background: var(--gold-color-down-bg);
}

.insights-pnl-gap {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
}

.insights-up {
  color: var(--gold-color-up);
}

.insights-down {
  color: var(--gold-color-down);
}

.insights-no-quote {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
}

.insights-overlay-btn {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--gold-space-18) var(--gold-space-24);
  border-radius: var(--gold-radius-sm);
  background: var(--gold-color-accent-bg);
  border: var(--gold-border-width) solid var(--gold-color-accent-border);
}

.insights-overlay-hover {
  opacity: 0.85;
}

.insights-overlay-text {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-accent-soft);
}

.insights-overlay-arrow {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-accent);
}
</style>
