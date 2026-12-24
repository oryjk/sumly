<script setup lang="ts">
/**
 * QuoteHeader —— 报价主视觉区：消费 quote.display.day / session 人民币涨跌额与涨跌幅，
 * 展示实时状态与报价时间。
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
  hasHoldings: boolean;
  overlay: boolean;
}>();

const emit = defineEmits<{
  (e: "switch-basis", basis: MarketBasis): void;
  (e: "toggle-overlay"): void;
}>();

function selectBasis(event: { detail: { value: string | number } }) {
  const next = Number(event.detail.value) === 0 ? "domestic" : "international";
  if (!props.switching && props.basis !== next) emit("switch-basis", next);
}
const view = computed(() => buildQuoteDisplayView(props.quote, props.basis));

const hasChange = computed(() => view.value.changeCny !== null || view.value.changePercent !== null);

const changePillClass = computed(() => {
  const change = view.value.changeCny ?? view.value.changePercent;
  if (change === null || change === 0) return "quote-change-neutral";
  return change > 0 ? "quote-change-up" : "quote-change-down";
});

const sourceTimeText = computed(() => formatQuoteSourceTime(props.quote?.source_time).slice(5).replace(".", "/"));
</script>

<template>
  <view class="quote-header">
    <view class="gold-row quote-meta">
      <picker
        :disabled="switching"
        :range="['国内金', '伦敦金']"
        :value="basis === 'domestic' ? 0 : 1"
        @change="selectBasis"
      >
        <text class="quote-basis">{{ basis === "domestic" ? "国内金" : "伦敦金" }} ﹀</text>
        {{ basis === "domestic" ? "Au99.99" : "XAU/USD" }}
      </picker>
      <text>{{sourceTimeText}}</text>
    </view>

    <view class="quote-price-row">
      <text class="quote-price">{{ formatCnyDash(view.cnyPerGram, false) }}</text>
      <text class="quote-unit">元/克</text>
    </view>

    <view class="gold-row change-row">
      <view v-if="hasChange" class="quote-change-pill" :class="changePillClass">
        <text v-if="view.changeCny !== null" class="quote-change-text">
          {{ view.changeCny > 0 ? "↗" : view.changeCny < 0 ? "↘" : "" }} {{ formatSignedNumber(view.changeCny) }}
        </text>
        <text v-if="view.changePercent !== null" class="quote-change-text">
          {{ formatSignedNumber(view.changePercent) }}%
        </text>
      </view>

      <view v-else>—</view>
      <view
        v-if="hasHoldings"
        class="overlay-toggle"
        :class="{ 'overlay-on': overlay }"
        @tap="emit('toggle-overlay')"
        >保本线</view
      >
    </view>
    <view class="quote-meta">
      <text class="quote-status" :class="{ 'quote-status-paused': status === 'paused' }">
        {{ isMockEnabled() ? "模拟行情" : realtimeCaption(status) }}
      </text>
    </view>

    <text v-if="switching" class="quote-feedback">正在切换行情口径…</text>
    <text v-else-if="error" class="quote-feedback quote-feedback-error">{{ error }}</text>
  </view>
</template>

<style scoped>
.quote-meta,
.quote-unit {
  color: var(--gold-muted);
  font-size: var(--gold-font-24);
}
.quote-basis {
  color: var(--gold-ink);
  font-weight: var(--gold-weight-semibold);
  font-size: var(--gold-font-30);
}
.quote-price-row {
  display: flex;
  align-items: baseline;
  gap: var(--gold-space-16);
  margin-top: var(--gold-space-18);
}
.quote-price {
  font-size: var(--gold-font-quote);
  line-height: var(--gold-leading-tight);
  font-weight: var(--gold-weight-semibold);
}
.change-row {
  min-height: 60rpx;
  margin-top: var(--gold-space-6);
}
.quote-change-pill {
  display: flex;
  gap: var(--gold-space-12);
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-medium);
}
.quote-change-up,
.quote-feedback-error {
  color: var(--gold-up);
}
.quote-change-down {
  color: var(--gold-down);
}
.overlay-toggle {
  color: var(--gold-muted);
  background: var(--gold-card);
  padding: var(--gold-space-12) var(--gold-space-18);
  border-radius: var(--gold-radius-sm);
  font-size: var(--gold-font-24);
}
.overlay-on {
  color: var(--gold-accent);
  background: var(--gold-color-accent-bg);
}

.quote-header {
  margin-bottom: var(--gold-space-14);
}
</style>
