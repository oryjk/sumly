<script setup lang="ts">
/**
 * HomeMetricsCard —— 今日盘口参考卡（对齐 iOS HomeMarketMetricsCard）：
 * - 4 格人民币口径 今开 / 昨收 / 最高 / 最低（严格消费 quote.display，缺数显示 "—"，不补算）；
 * - 沪伦实时价差（国内溢价红 / 折价绿）及 `?` 科普按钮（emit open-knowledge("shanghai-premium")）；
 * - 伦敦金美元现货与汇率参考行。
 */
import { computed } from "vue";
import type { GoldQuote, MarketBasis } from "@/types/market";
import {
  buildQuoteDisplayView,
  formatCnyDash,
  formatSignedNumber,
} from "@/utils/market/quoteDisplay";

const props = withDefaults(
  defineProps<{
    quote: GoldQuote | null;
    basis: MarketBasis;
    fallbackSpreadQuote?: GoldQuote | null;
  }>(),
  { fallbackSpreadQuote: null },
);

const emit = defineEmits<{
  (e: "open-knowledge", articleId: string): void;
}>();

const view = computed(() =>
  buildQuoteDisplayView(props.quote, props.basis, props.fallbackSpreadQuote),
);

const cells = computed(() => [
  { label: "今开", value: formatCnyDash(view.value.openCny), tone: "default" },
  { label: "昨收", value: formatCnyDash(view.value.prevCloseCny), tone: "default" },
  { label: "最高", value: formatCnyDash(view.value.highCny), tone: "up" },
  { label: "最低", value: formatCnyDash(view.value.lowCny), tone: "down" },
]);

const spreadText = computed(() => {
  const spread = view.value.spread;
  if (!spread) return "";
  return `${spread.label} ${formatSignedNumber(spread.spreadCny)} 元/克 (${formatSignedNumber(spread.spreadPct)}%)`;
});

const referenceRowText = computed(() => {
  const usd = view.value.usdPerOz;
  const fx = view.value.usdCny;
  if (usd !== null && fx !== null) {
    return `$${usd.toFixed(2)}/oz · 汇率 ${fx.toFixed(4)}`;
  }
  if (usd !== null) {
    return `$${usd.toFixed(2)}/oz`;
  }
  if (fx !== null) {
    return `汇率 ${fx.toFixed(4)}`;
  }
  return "";
});

const referenceRowLabel = computed(() =>
  view.value.usdPerOz !== null ? "伦敦金现货" : "美元兑人民币汇率",
);
</script>

<template>
  <view class="metrics-card">
    <view class="metrics-header">
      <text class="metrics-title">今日盘口参考</text>
      <text class="metrics-subtitle">{{ view.basisTitle }} · 元/克</text>
    </view>

    <view class="metrics-grid">
      <view v-for="cell in cells" :key="cell.label" class="metric-cell">
        <text class="metric-label">{{ cell.label }}</text>
        <text
          class="metric-value"
          :class="{
            'metric-up': cell.tone === 'up' && cell.value !== '—',
            'metric-down': cell.tone === 'down' && cell.value !== '—',
          }"
        >
          {{ cell.value }}
        </text>
      </view>
    </view>

    <view v-if="view.spread" class="metrics-row metrics-row-divider">
      <view class="metrics-row-left">
        <text class="metrics-row-label">沪伦实时价差</text>
        <view
          class="guide-btn"
          hover-class="guide-btn-hover"
          @tap="emit('open-knowledge', 'shanghai-premium')"
        >
          <text class="guide-btn-text">?</text>
        </view>
      </view>
      <text
        class="metrics-spread-value"
        :class="view.spread.isPremium ? 'metric-up' : 'metric-down'"
      >
        {{ spreadText }}
      </text>
    </view>

    <view v-if="referenceRowText" class="metrics-row" :class="{ 'metrics-row-divider': !view.spread }">
      <text class="metrics-row-label">{{ referenceRowLabel }}</text>
      <text class="metrics-ref-value">{{ referenceRowText }}</text>
    </view>
  </view>
</template>

<style scoped>
.metrics-card {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-18);
  padding: var(--gold-space-28);
  border-radius: var(--gold-radius-md);
  background: var(--gold-color-surface);
  border: var(--gold-border-card);
  margin-bottom: var(--gold-space-card-gap);
}

.metrics-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-12);
}

.metrics-title {
  font-size: var(--gold-font-30);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
}

.metrics-subtitle {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-muted);
}

.metrics-grid {
  display: flex;
  align-items: stretch;
  justify-content: space-between;
  gap: var(--gold-space-12);
}

.metric-cell {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-6);
}

.metric-label {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-muted);
}

.metric-value {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
  white-space: nowrap;
}

.metric-up {
  color: var(--gold-color-up);
}

.metric-down {
  color: var(--gold-color-down);
}

.metrics-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-12);
}

.metrics-row-divider {
  border-top: var(--gold-border-divider);
  padding-top: var(--gold-space-16);
}

.metrics-row-left {
  display: flex;
  align-items: center;
  gap: var(--gold-space-8);
  flex-shrink: 0;
}

.metrics-row-label {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-secondary);
  white-space: nowrap;
}

.guide-btn {
  width: 34rpx;
  height: 34rpx;
  border-radius: var(--gold-radius-round);
  border: var(--gold-border-card);
  background: var(--gold-color-surface-elevated);
  display: flex;
  align-items: center;
  justify-content: center;
}

.guide-btn-hover {
  opacity: 0.7;
}

.guide-btn-text {
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-muted);
  line-height: var(--gold-leading-none);
}

.metrics-spread-value {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-semibold);
  text-align: right;
  white-space: nowrap;
}

.metrics-ref-value {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-medium);
  color: var(--gold-color-text-secondary);
  text-align: right;
  white-space: nowrap;
}
</style>
