<script setup lang="ts">
/**
 * 持仓卡片：单条记录的品牌、克数、预计到手与盈亏。
 * 金额隐藏时统一显示占位符，盈亏按红涨绿跌。
 */
import { computed } from "vue";
import { calculateReturn, returnInput } from "@/utils/holdings/returns";
import { displayName } from "@/utils/holdings/selection";
import { formatGrams, formatMoney } from "@/utils/holdings/presentation";
import type { HoldingRecord } from "@/types/holdings";

const props = defineProps<{
  record: HoldingRecord;
  price: number | null;
  hidden: boolean;
  selected?: boolean;
  managing: boolean;
}>();

const emit = defineEmits<{
  (e: "select", id: string): void;
  (e: "detail", id: string): void;
  (e: "dispose", id: string): void;
}>();

const result = computed(() => calculateReturn(returnInput(props.record), props.price));

const trendClass = computed(() => {
  const profit = result.value?.profit;
  if (props.hidden || profit === null || profit === undefined || profit === 0) return "";
  return profit > 0 ? "gold-up" : "gold-down";
});

const dateText = computed(() => {
  const parsed = new Date(props.record.timestamp);
  if (Number.isNaN(parsed.getTime())) return "--";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(parsed.getMonth() + 1)}/${pad(parsed.getDate())}`;
});
</script>

<template>
  <view
    class="holding-card"
    :class="{ 'holding-card-selected': selected }"
    @tap="emit('detail', record.id)"
    @longpress="emit('select', record.id)"
  >
    <view v-if="selected" class="holding-card-check" @tap.stop="emit('select', record.id)">
      <text class="holding-card-check-mark">✓</text>
    </view>

    <view v-if="managing" class="holding-card-actions" @tap.stop>
      <view class="holding-card-action" @tap="emit('dispose', record.id)">
        <text class="holding-card-action-text">赠卖</text>
      </view>
    </view>

    <view class="holding-card-main">
      <text class="holding-card-name"
        >{{ displayName(record) }}{{ record.brand && record.assetType ? " · " + record.assetType : "" }}</text
      >
      <text class="holding-card-date">{{ dateText }} · {{ formatGrams(record.grams, hidden) }}</text>
    </view>

    <view class="holding-card-figures">
      <text class="holding-card-value">{{ formatMoney(result?.proceeds, hidden) }}</text>
      <text class="holding-card-profit" :class="trendClass">
        <template v-if="result?.profit !== null && result?.profit !== undefined">
          {{ formatMoney(result.profit, hidden, true) }}
        </template>
        <template v-else>暂无报价</template>
      </text>
    </view>
  </view>
</template>

<style scoped>
.holding-card {
  display: flex;
  align-items: center;
  gap: var(--gold-space-12);
  border-bottom: var(--gold-border-divider);
  padding: var(--gold-space-22) 0;
}
.holding-card-selected {
  background: var(--gold-color-accent-bg);
}
.holding-card-check,
.holding-card-action {
  color: var(--gold-accent);
  font-size: var(--gold-font-24);
}
.holding-card-main,
.holding-card-figures {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-6);
}
.holding-card-main {
  flex: 1;
  min-width: 0;
}
.holding-card-name {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.holding-card-figures {
  text-align: right;
}
.holding-card-value {
  font-size: var(--gold-font-30);
  font-weight: var(--gold-weight-semibold);
}
.holding-card-date,
.holding-card-profit {
  color: var(--gold-muted);
  font-size: var(--gold-font-24);
}
.gold-up {
  color: var(--gold-up);
}
.gold-down {
  color: var(--gold-down);
}
</style>
