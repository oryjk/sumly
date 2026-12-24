<script setup lang="ts">
/**
 * 记金日历区间统计卡片：
 * 展示当前有效总持仓克重/估值，以及选定周期内的购入/卖出/赠送笔数、克重、投入与实收。
 */
import { computed } from "vue";
import { formatGrams, formatMoney } from "@/utils/holdings/presentation";
import type { CalendarSummary } from "@/utils/holdings/calendar";

const props = defineProps<{
  summary: CalendarSummary;
  activeGrams: number;
  price: number | null;
  hideAmounts: boolean;
  headline: string;
}>();

const currentValuation = computed(() => {
  if (props.price === null || !Number.isFinite(props.price) || props.price <= 0) return null;
  if (!Number.isFinite(props.activeGrams) || props.activeGrams <= 0) return 0;
  return props.activeGrams * props.price;
});
</script>

<template>
  <view class="gold-card summary-card">
    <view class="summary-head">
      <text class="summary-title">{{ headline }} 区间统计</text>
      <text class="summary-holding">
        当前在持 {{ formatGrams(activeGrams, hideAmounts) }}
        <template v-if="currentValuation !== null">
          · 估值 ¥{{ formatMoney(currentValuation, hideAmounts) }}
        </template>
      </text>
    </view>

    <view class="summary-grid">
      <view class="summary-block">
        <view class="summary-block-head">
          <text class="summary-block-tag summary-tag-buy">购入</text>
          <text class="summary-block-count">{{ summary.purchases.count }} 笔</text>
        </view>
        <text class="summary-block-grams">{{ formatGrams(summary.purchases.grams, hideAmounts) }}</text>
        <text class="summary-block-meta">投入 ¥{{ formatMoney(summary.purchases.cost, hideAmounts) }}</text>
      </view>

      <view class="summary-block">
        <view class="summary-block-head">
          <text class="summary-block-tag summary-tag-sold">卖出</text>
          <text class="summary-block-count">{{ summary.sales.count }} 笔</text>
        </view>
        <text class="summary-block-grams">{{ formatGrams(summary.sales.grams, hideAmounts) }}</text>
        <text class="summary-block-meta">实收 ¥{{ formatMoney(summary.sales.proceeds, hideAmounts) }}</text>
      </view>

      <view class="summary-block">
        <view class="summary-block-head">
          <text class="summary-block-tag summary-tag-gift">赠送</text>
          <text class="summary-block-count">{{ summary.gifts.count }} 笔</text>
        </view>
        <text class="summary-block-grams">{{ formatGrams(summary.gifts.grams, hideAmounts) }}</text>
        <text class="summary-block-meta">成本 ¥{{ formatMoney(summary.gifts.cost, hideAmounts) }}</text>
      </view>
    </view>
  </view>
</template>

<style scoped>
.summary-card {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-18);
}

.summary-head {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-6);
}

.summary-title {
  font-size: var(--gold-font-30);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
}

.summary-holding {
  font-size: var(--gold-font-22);
  color: var(--gold-color-accent-soft);
}

.summary-grid {
  display: flex;
  gap: var(--gold-space-12);
}

.summary-block {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-8);
  padding: var(--gold-space-16) var(--gold-space-12);
  border-radius: var(--gold-radius-sm);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
}

.summary-block-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-6);
}

.summary-block-tag {
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-bold);
  padding: var(--gold-space-2) var(--gold-space-10);
  border-radius: var(--gold-radius-round);
}

.summary-tag-buy {
  background: var(--gold-color-accent-bg);
  color: var(--gold-color-accent);
}

.summary-tag-sold {
  background: var(--gold-color-up-bg);
  color: var(--gold-color-up);
}

.summary-tag-gift {
  background: var(--gold-color-down-bg);
  color: var(--gold-color-down);
}

.summary-block-count {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-faint);
}

.summary-block-grams {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
}

.summary-block-meta {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-muted);
}
</style>
