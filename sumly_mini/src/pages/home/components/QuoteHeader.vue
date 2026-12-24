<script setup lang="ts">
/**
 * QuoteHeader —— 报价主视觉区：消费 quote.display.day / session 人民币涨跌额与涨跌幅，
 * 展示实时状态与报价时间（口径切换已上提至 HomeTopBar）。
 */
import { isMockEnabled } from "@/mock";
import { computed } from "vue";
import type { GoldQuote, MarketBasis, RealtimeState } from "@/types/market";
import { buildQuoteDisplayView, formatCnyDash, formatSignedNumber } from "@/utils/market/quoteDisplay";
import { formatQuoteSourceTime, realtimeCaption } from "@/utils/market/timing";

const props = defineProps<{
  quote: GoldQuote | null;
  basis: MarketBasis;
  status: RealtimeState;
  switching: boolean;
  error: string | null;
}>();

const view = computed(() => buildQuoteDisplayView(props.quote, props.basis));

const hasChange = computed(
  () => view.value.changeCny !== null || view.value.changePercent !== null,
);

const changePillClass = computed(() => {
  const change = view.value.changeCny ?? view.value.changePercent;
  if (change === null || change === 0) return "quote-change-neutral";
  return change > 0 ? "quote-change-up" : "quote-change-down";
});

const sourceTimeText = computed(() => formatQuoteSourceTime(props.quote?.source_time));
</script>

<template>
  <view class="quote-header">
    <text class="quote-eyebrow">黄金价格 · {{ view.basisTitle }}</text>

    <view class="quote-price-row">
      <text class="quote-price">{{ formatCnyDash(view.cnyPerGram, false) }}</text>
      <text class="quote-unit">元/克</text>
    </view>

    <view v-if="hasChange" class="quote-change-pill" :class="changePillClass">
      <text v-if="view.changeCny !== null" class="quote-change-text">
        {{ view.changeCny > 0 ? "↗" : view.changeCny < 0 ? "↘" : "" }} 今日 {{ formatSignedNumber(view.changeCny) }}
      </text>
      <text v-if="view.changePercent !== null" class="quote-change-text">
        ({{ formatSignedNumber(view.changePercent) }}%)
      </text>
    </view>

    <view class="quote-meta">
      <text class="quote-status" :class="{ 'quote-status-paused': status === 'paused' }">
        {{ isMockEnabled() ? "模拟行情" : realtimeCaption(status) }}
      </text>
      <text v-if="sourceTimeText" class="quote-meta-sep">·</text>
      <text v-if="sourceTimeText" class="quote-time">报价 {{ sourceTimeText }}</text>
    </view>

    <text v-if="switching" class="quote-feedback">正在切换行情口径…</text>
    <text v-else-if="error" class="quote-feedback quote-feedback-error">{{ error }}</text>
  </view>
</template>

<style scoped>
.quote-header {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: var(--gold-space-16) 0 var(--gold-space-30);
  gap: var(--gold-space-10);
}

.quote-eyebrow {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-medium);
  color: var(--gold-color-text-secondary);
  line-height: var(--gold-leading-snug);
}

.quote-price-row {
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: var(--gold-space-8);
}

.quote-price {
  font-size: var(--gold-font-display);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-accent);
  line-height: var(--gold-leading-tight);
}

.quote-unit {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-secondary);
}

.quote-change-pill {
  display: inline-flex;
  align-items: center;
  gap: var(--gold-space-10);
  padding: var(--gold-space-6) var(--gold-space-20);
  border-radius: var(--gold-radius-round);
}

.quote-change-up {
  color: var(--gold-color-up);
  background: var(--gold-color-up-bg);
}

.quote-change-down {
  color: var(--gold-color-down);
  background: var(--gold-color-down-bg);
}

.quote-change-neutral {
  color: var(--gold-color-text-secondary);
  background: var(--gold-color-surface);
}

.quote-change-text {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-semibold);
  line-height: var(--gold-leading-snug);
}

.quote-meta {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: var(--gold-space-8);
}

.quote-status {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-secondary);
}

.quote-status-paused {
  color: var(--gold-color-text-secondary);
}

.quote-meta-sep {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-faint);
}

.quote-time {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-faint);
}

.quote-feedback {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
}

.quote-feedback-error {
  color: var(--gold-color-up);
}
</style>
