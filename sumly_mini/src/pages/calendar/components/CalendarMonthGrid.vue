<script setup lang="ts">
/**
 * 记金月历网格组件。
 * 展示个人盈亏、收盘价、后端温度与交易事件，支持点选具体日期与切月。
 */
import { computed, ref } from "vue";
import { formatMoney } from "@/utils/holdings/presentation";
import type { CalendarQuote } from "@/utils/holdings/calendarProfit";
import type { CalendarDayCell } from "@/utils/holdings/calendar";

const props = defineProps<{
  quotes: Record<string, CalendarQuote>;
  temperatures: Record<string, number>;
  temperatureLoading: boolean;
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
  (e: "temperature"): void;
}>();

const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"] as const;

const monthTitle = computed(() => `${props.year}年${String(props.month).padStart(2, "0")}月`);

const modes = ["盈亏", "大盘", "温度"];
const mode = ref(0);
function selectMode(i: number) {
  mode.value = i;
  if (i === 2) emit("temperature");
}
const profits = computed(() => Object.values(props.quotes).flatMap((q) => (q.profit === null ? [] : [q.profit])));
const gains = computed(() => profits.value.filter((n) => n > 0).length);
const losses = computed(() => profits.value.filter((n) => n < 0).length);
const units = ["元 (估算)", "元/克", "温度 °"];
const total = computed(() => (profits.value.length ? profits.value.reduce((sum, n) => sum + n, 0) : null));
const segments = computed(() => {
  if (props.hideAmounts) return [];
  let running = 0;
  const data = profits.value.map((n) => (running += n));
  if (data.length < 2) return [];
  const low = Math.min(...data);
  const range = Math.max(...data) - low || 1;
  const step = 240 / Math.max(1, data.length - 1);
  return data.slice(1).map((n, index) => {
    const delta = (-92 * (n - data[index])) / range;
    return {
      left: ((index * step) / 240) * 100 + "%",
      top: 94 - (82 * (data[index] - low)) / range + "%",
      width: ((Math.hypot(step, delta) + 2) / 240) * 100 + "%",
      transform: "rotate(" + Math.atan2(delta, step) + "rad)",
    };
  });
});
function trend(n: number | null | undefined) {
  if (props.hideAmounts || !n) return "";
  return n > 0 ? "up" : "down";
}
function label(key: string) {
  if (mode.value === 1) return props.quotes[key]?.close.toFixed(0) ?? "";
  if (mode.value === 2) return props.temperatures[key] != null ? Math.round(props.temperatures[key]) + "°" : "";
  const n = props.quotes[key]?.profit;
  if (n == null || props.hideAmounts) return "";
  const abs = Math.abs(n);
  return (
    (n < 0 ? "-" : n > 0 ? "+" : "") +
    (abs >= 1000000
      ? (abs / 1000000).toFixed(1) + "m"
      : abs >= 1000
        ? (abs / 1000).toFixed(1) + "k"
        : abs.toFixed(0))
  );
}
const selectedValue = computed(() => {
  const q = props.quotes[props.selectedKey];
  if (mode.value === 1) return formatMoney(q?.close, false);
  if (mode.value === 2) return props.temperatures[props.selectedKey]?.toFixed(1) ?? "—";
  return formatMoney(q?.profit, props.hideAmounts, true);
});
</script>
<template>
  <view>
    <view class="gold-row">
      <view class="gold-actions">
        <text class="arrow" aria-label="上月" @tap="emit('prev-month')">‹</text>
        <text class="month">{{ monthTitle }}</text>
        <text class="arrow" aria-label="下月" @tap="emit('next-month')">›</text>
      </view>
      <text class="today" @tap="emit('today')">今天</text>
    </view>
    <view class="gold-row summary">
      <view>
        <text class="muted">本月预计盈亏 (元)</text>
        <view class="total" :class="trend(total)">{{ formatMoney(total, hideAmounts, true) }}</view>
        <view v-if="!hideAmounts && profits.length" class="gold-actions muted">
          <text class="up">盈 {{ gains }} 天</text>
          <text class="down">亏 {{ losses }} 天</text>
        </view>
      </view>
      <view v-if="segments.length" class="spark" :class="trend(total)">
        <view v-for="(line, i) in segments" :key="i" class="line" :style="line" />
      </view>
    </view>
    <view class="gold-card calendar-grid">
      <view class="gold-actions">
        <text
          v-for="(item, i) in modes"
          :key="item"
          class="mode"
          :class="{ 'gold-segment-on': mode === i }"
          @tap="selectMode(i)"
          >{{ item }}</text
        >
      </view>
      <view class="grid">
        <text v-for="day in WEEKDAYS" :key="day" class="weekday">{{ day }}</text>
        <view
          v-for="cell in cells"
          :key="cell.key"
          class="day"
          :class="[
            mode === 0 ? trend(quotes[cell.key]?.profit) : '',
            { outside: !cell.inCurrentMonth, selected: cell.key === selectedKey, current: cell.isToday },
          ]"
          @tap="emit('select-day', cell.dateMs)"
        >
          <text>{{ cell.day }}</text>
          <text v-if="cell.inCurrentMonth && label(cell.key)" class="number">{{ label(cell.key) }}</text>
          <view v-if="cell.totalEvents" class="dot" />
        </view>
      </view>
      <view class="gold-row footer">
        <text class="legend">● 有记录</text>
        <text>{{ selectedKey.slice(5) }}　{{ selectedValue }}</text>
        <text>{{ units[mode] }}</text>
      </view>
      <text class="hint">{{
        mode === 2
          ? temperatureLoading
            ? "正在加载黄金温度…"
            : "仅显示已发布的黄金温度，缺失日期留空。"
          : mode === 1
            ? "按当前行情口径展示交易日收盘价。"
            : "按账本持仓及交易日收盘价估算，仅供记录参考。"
      }}</text>
    </view>
  </view>
</template>
<style scoped>
.arrow {
  font-size: var(--gold-font-44);
  width: 56rpx;
  text-align: center;
}
.month {
  font-size: var(--gold-font-32);
  font-weight: var(--gold-weight-semibold);
}
.today {
  padding: var(--gold-space-14) var(--gold-space-26);
  color: var(--gold-accent);
  background: var(--gold-card);
  border-radius: var(--gold-radius-sm);
  font-size: var(--gold-font-24);
}
.summary {
  margin: var(--gold-space-22) 0 var(--gold-space-24);
}
.muted {
  font-size: var(--gold-font-24);
  color: var(--gold-muted);
}
.total {
  font-size: var(--gold-font-52);
  font-weight: var(--gold-weight-semibold);
  overflow-wrap: anywhere;
}
.up {
  color: var(--gold-up);
}
.down {
  color: var(--gold-down);
}
.spark {
  position: relative;
  width: 240rpx;
  height: 112rpx;
  flex-shrink: 0;
}
.line {
  position: absolute;
  height: 3rpx;
  transform-origin: left center;
  background: currentColor;
}
.calendar-grid {
  padding: var(--gold-space-22);
}
.mode {
  padding: var(--gold-space-12) var(--gold-space-26);
  border-radius: var(--gold-radius-sm);
  color: var(--gold-muted);
}
.mode.gold-segment-on {
  color: var(--gold-accent);
}
.grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: var(--gold-space-8);
}
.weekday {
  padding: var(--gold-space-18) 0 var(--gold-space-10);
  color: var(--gold-faint);
  font-size: var(--gold-font-22);
  text-align: center;
}
.day {
  background: var(--gold-cell);
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 90rpx;
  border-radius: var(--gold-radius-sm);
  color: var(--gold-muted);
}
.day.up {
  background: var(--gold-color-up-bg);
  color: var(--gold-up);
}
.day.down {
  background: var(--gold-color-down-bg);
  color: var(--gold-down);
}
.day.current {
  border: var(--gold-hairline) solid var(--gold-accent);
}
.day.selected {
  background: var(--gold-accent);
  color: var(--gold-on-accent);
}
.outside {
  visibility: hidden;
}
.number,
.footer,
.hint {
  font-size: var(--gold-font-20);
}
.dot {
  width: 8rpx;
  height: 8rpx;
  position: absolute;
  top: 7rpx;
  right: 7rpx;
  background: var(--gold-accent);
  border-radius: var(--gold-radius-round);
}
.selected .dot {
  background: var(--gold-on-accent);
}
.footer {
  margin-top: var(--gold-space-24);
}
.legend {
  color: var(--gold-accent);
}
.hint {
  color: var(--gold-faint);
}
</style>
