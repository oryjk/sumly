<script setup lang="ts">
/**
 * PurchaseMarkerSheet —— 走势图买入红点明细弹框（底部 Sheet）。
 * 不在子组件内写 page-meta，由父页面 home/index.vue 统一控制页面级滚动锁。
 */
import { computed } from "vue";
import { formatGrams, formatMoney } from "@/utils/holdings/presentation";
import {
  formatMarkerSpread,
  markerAnchorExplanation,
  type ResolvedHoldingMarker,
} from "@/utils/market/holdingOverlay";
import { formatUtcFullDateZh } from "@/utils/market/timing";

const props = withDefaults(
  defineProps<{
    resolved: ResolvedHoldingMarker | null;
    hideAmounts?: boolean;
  }>(),
  { hideAmounts: false },
);

const emit = defineEmits<{
  (e: "close"): void;
  (e: "open-detail", holdingId: string): void;
}>();

const dateTitle = computed(() =>
  props.resolved ? formatUtcFullDateZh(props.resolved.marker.dateMs) : "",
);

const statusBadge = computed(() => {
  if (!props.resolved) return "";
  if (props.resolved.isPendingCloseAnchor) return "休市/待收盘 · 参考最近收盘";
  if (props.resolved.isInterpolatedMarketAnchor) return "休市 · 参考临近交易日";
  return "";
});

const spread = computed(() => {
  if (!props.resolved) return null;
  return formatMarkerSpread(
    props.resolved.marker.averageUnitPrice,
    props.resolved.marketAnchorPrice,
    props.resolved.isInterpolatedMarketAnchor,
    props.resolved.isPendingCloseAnchor,
  );
});

const explanation = computed(() =>
  props.resolved
    ? markerAnchorExplanation(
        props.resolved.isInterpolatedMarketAnchor,
        props.resolved.isPendingCloseAnchor,
      )
    : "",
);

const spreadClass = computed(() => {
  if (!spread.value) return "";
  if (spread.value.sentiment === "favorable") return "spread-favorable";
  if (spread.value.sentiment === "unfavorable") return "spread-unfavorable";
  return "spread-neutral";
});
</script>

<template>
  <view
    v-if="resolved"
    class="sheet-mask"
    @tap="emit('close')"
    @touchmove.stop.prevent
  >
    <view class="sheet-body" @tap.stop @touchmove.stop>
      <view class="sheet-header">
        <view class="sheet-title-group">
          <text class="sheet-title">{{ dateTitle }} 买入明细</text>
          <text v-if="statusBadge" class="sheet-status-badge">{{ statusBadge }}</text>
        </view>
        <view class="sheet-close" @tap="emit('close')">
          <text class="sheet-close-text">关闭</text>
        </view>
      </view>

      <view class="summary-card">
        <view class="summary-row">
          <text class="summary-label">买入笔数 / 总克重</text>
          <text class="summary-value">
            {{ resolved.marker.count }} 笔 · {{ formatGrams(resolved.marker.totalGrams, hideAmounts) }}
          </text>
        </view>
        <view class="summary-row">
          <text class="summary-label">实际买入综合均价</text>
          <text class="summary-value summary-accent">
            ¥{{ resolved.marker.averageUnitPrice.toFixed(2) }}/g
          </text>
        </view>
        <view v-if="resolved.marketAnchorPrice !== null" class="summary-row">
          <text class="summary-label">
            {{ resolved.isPendingCloseAnchor ? "最近收盘参考价" : "当日大盘参考价" }}
          </text>
          <text class="summary-value">
            ¥{{ resolved.marketAnchorPrice.toFixed(2) }}/g
          </text>
        </view>
        <view v-if="spread" class="spread-pill" :class="spreadClass">
          <text class="spread-pill-text">{{ spread.capsuleText }}</text>
        </view>
      </view>

      <scroll-view scroll-y class="item-list">
        <view
          v-for="item in resolved.marker.items"
          :key="item.id"
          class="item-card"
          hover-class="item-card-hover"
          @tap="emit('open-detail', item.id)"
        >
          <view class="item-top">
            <text class="item-name">{{ item.displayName }}</text>
            <text class="item-unit">¥{{ item.effectiveUnitCost.toFixed(2) }}/g</text>
          </view>
          <view class="item-sub">
            <text class="item-meta">
              {{ formatGrams(item.grams, hideAmounts) }} · 实付 ¥{{ formatMoney(item.totalCost, hideAmounts) }}
            </text>
            <text v-if="item.laborFee > 0" class="item-fee">
              含工费 {{ hideAmounts ? "****" : `¥${item.laborFee.toFixed(2)}` }}
            </text>
          </view>
          <text v-if="item.note" class="item-note">{{ item.note }}</text>
        </view>
      </scroll-view>

      <text class="sheet-footnote">{{ explanation }}</text>
    </view>
  </view>
</template>

<style scoped>
.sheet-mask {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  background: var(--gold-color-overlay);
  z-index: 900;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
}

.sheet-body {
  background: var(--gold-color-surface);
  border-top: var(--gold-border-card);
  border-top-left-radius: var(--gold-radius-xl);
  border-top-right-radius: var(--gold-radius-xl);
  padding: var(--gold-space-28) var(--gold-space-28) calc(var(--gold-space-28) + env(safe-area-inset-bottom, 0px));
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-20);
  max-height: 78vh;
}

.sheet-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--gold-space-16);
}

.sheet-title-group {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-6);
}

.sheet-title {
  font-size: var(--gold-font-32);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
}

.sheet-status-badge {
  font-size: var(--gold-font-22);
  color: var(--gold-color-accent-soft);
}

.sheet-close {
  padding: var(--gold-space-8) var(--gold-space-18);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-surface-elevated);
}

.sheet-close-text {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-secondary);
}

.summary-card {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-12);
  padding: var(--gold-space-20);
  border-radius: var(--gold-radius-sm);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
}

.summary-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-12);
}

.summary-label {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
}

.summary-value {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
}

.summary-accent {
  color: var(--gold-color-accent);
}

.spread-pill {
  align-self: flex-start;
  padding: var(--gold-space-6) var(--gold-space-16);
  border-radius: var(--gold-radius-round);
}

.spread-favorable {
  background: var(--gold-color-up-bg);
  color: var(--gold-color-up);
}

.spread-unfavorable {
  background: var(--gold-color-down-bg);
  color: var(--gold-color-down);
}

.spread-neutral {
  background: var(--gold-color-surface-elevated);
  color: var(--gold-color-text-secondary);
}

.spread-pill-text {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
}

.item-list {
  max-height: 360rpx;
}

.item-card {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-8);
  padding: var(--gold-space-20);
  border-radius: var(--gold-radius-sm);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  margin-bottom: var(--gold-space-12);
}

.item-card-hover {
  opacity: 0.78;
}

.item-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-12);
}

.item-name {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
}

.item-unit {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-accent-soft);
}

.item-sub {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-10);
}

.item-meta {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-secondary);
}

.item-fee {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-muted);
}

.item-note {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
}

.sheet-footnote {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-faint);
  line-height: var(--gold-leading-relaxed);
}
</style>
