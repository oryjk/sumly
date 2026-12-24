<script setup lang="ts">
/**
 * 记金月历网格组件。
 * 标记每日购入/卖出/赠送事件与当日购入克重，支持点选具体日期与切月。
 */
import { computed } from "vue";
import { formatVaultGrams } from "@/utils/holdings/vault";
import type { CalendarDayCell } from "@/utils/holdings/calendar";

const props = defineProps<{
  year: number;
  month: number;
  cells: CalendarDayCell[];
  selectedKey: string;
  hideAmounts: boolean;
}>();

const emit = defineEmits<{
  (e: "select-day", dateMs: number): void;
  (e: "prev-month"): void;
  (e: "next-month"): void;
  (e: "today"): void;
}>();

const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"] as const;

const monthTitle = computed(() => `${props.year}年${String(props.month).padStart(2, "0")}月`);

function cellGramLabel(cell: CalendarDayCell): string {
  if (cell.buyGrams > 0) {
    return props.hideAmounts ? "••" : `+${formatVaultGrams(cell.buyGrams)}`;
  }
  if (cell.soldGrams > 0) {
    return props.hideAmounts ? "••" : `-${formatVaultGrams(cell.soldGrams)}`;
  }
  if (cell.giftGrams > 0) {
    return "赠";
  }
  return "";
}
</script>

<template>
  <view class="gold-card grid-card">
    <view class="grid-header">
      <view class="grid-nav">
        <view class="grid-nav-btn" hover-class="grid-btn-hover" @tap="emit('prev-month')">
          <text class="grid-nav-arrow">‹</text>
        </view>
        <text class="grid-month-title">{{ monthTitle }}</text>
        <view class="grid-nav-btn" hover-class="grid-btn-hover" @tap="emit('next-month')">
          <text class="grid-nav-arrow">›</text>
        </view>
      </view>
      <view class="grid-today-btn" hover-class="grid-btn-hover" @tap="emit('today')">
        <text class="grid-today-text">今天</text>
      </view>
    </view>

    <view class="grid-weekdays">
      <text v-for="day in WEEKDAYS" :key="day" class="grid-weekday">{{ day }}</text>
    </view>

    <view class="grid-days">
      <view
        v-for="cell in cells"
        :key="cell.key"
        class="grid-cell"
        :class="{
          'grid-cell-muted': !cell.inCurrentMonth,
          'grid-cell-today': cell.isToday,
          'grid-cell-selected': cell.key === selectedKey,
          'grid-cell-active': cell.totalEvents > 0,
        }"
        @tap="emit('select-day', cell.dateMs)"
      >
        <text class="grid-day-num">{{ cell.day }}</text>
        <text v-if="cell.totalEvents > 0" class="grid-day-grams">{{ cellGramLabel(cell) }}</text>
        <view v-if="cell.totalEvents > 0" class="grid-dots">
          <view v-if="cell.buyCount > 0" class="grid-dot grid-dot-buy" />
          <view v-if="cell.soldCount > 0" class="grid-dot grid-dot-sold" />
          <view v-if="cell.giftCount > 0" class="grid-dot grid-dot-gift" />
        </view>
      </view>
    </view>

    <view class="grid-legend">
      <view class="grid-legend-item">
        <view class="grid-dot grid-dot-buy" />
        <text class="grid-legend-text">购入</text>
      </view>
      <view class="grid-legend-item">
        <view class="grid-dot grid-dot-sold" />
        <text class="grid-legend-text">卖出</text>
      </view>
      <view class="grid-legend-item">
        <view class="grid-dot grid-dot-gift" />
        <text class="grid-legend-text">赠送</text>
      </view>
    </view>
  </view>
</template>

<style scoped>
.grid-card {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-16);
}

.grid-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.grid-nav {
  display: flex;
  align-items: center;
  gap: var(--gold-space-16);
}

.grid-nav-btn {
  width: 56rpx;
  height: 56rpx;
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-surface-elevated);
  border: var(--gold-border-card);
  display: flex;
  align-items: center;
  justify-content: center;
}

.grid-nav-arrow {
  font-size: var(--gold-font-34);
  color: var(--gold-color-text-primary);
  line-height: var(--gold-leading-none);
}

.grid-month-title {
  font-size: var(--gold-font-30);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
}

.grid-today-btn {
  padding: var(--gold-space-8) var(--gold-space-18);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-accent-bg);
  border: var(--gold-border-width) solid var(--gold-color-accent-border);
}

.grid-today-text {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-accent-soft);
}

.grid-btn-hover {
  opacity: 0.78;
}

.grid-weekdays {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: var(--gold-space-6);
}

.grid-weekday {
  text-align: center;
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
}

.grid-days {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: var(--gold-space-6);
}

.grid-cell {
  min-height: 94rpx;
  padding: var(--gold-space-8) var(--gold-space-4);
  border-radius: var(--gold-radius-xs);
  background: transparent;
  border: var(--gold-border-width) solid transparent;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--gold-space-4);
}

.grid-cell-muted {
  opacity: 0.48;
}

.grid-cell-active {
  background: var(--gold-color-surface-elevated);
  border-color: var(--gold-color-border);
}

.grid-cell-today {
  border-color: var(--gold-color-accent-border);
}

.grid-cell-selected {
  background: var(--gold-color-accent-bg);
  border-color: var(--gold-color-accent);
}

.grid-day-num {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
  line-height: var(--gold-leading-tight);
}

.grid-cell-selected .grid-day-num {
  color: var(--gold-color-accent);
  font-weight: var(--gold-weight-extrabold);
}

.grid-day-grams {
  font-size: var(--gold-font-20);
  color: var(--gold-color-accent-soft);
  line-height: var(--gold-leading-none);
}

.grid-dots {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--gold-space-4);
}

.grid-dot {
  width: 8rpx;
  height: 8rpx;
  border-radius: var(--gold-radius-round);
}

.grid-dot-buy {
  background: var(--gold-color-accent);
}

.grid-dot-sold {
  background: var(--gold-color-up);
}

.grid-dot-gift {
  background: var(--gold-color-down);
}

.grid-legend {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--gold-space-20);
}

.grid-legend-item {
  display: flex;
  align-items: center;
  gap: var(--gold-space-6);
}

.grid-legend-text {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-faint);
}
</style>
