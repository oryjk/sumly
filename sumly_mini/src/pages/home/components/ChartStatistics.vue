<script setup lang="ts">
import { computed } from "vue";
import type { ChartStatistics } from "@/utils/market/statistics";
import { formatHomePrice, formatHomeStatTime, homeTrendClass } from "../helpers";
const props = defineProps<{ statistics: ChartStatistics; dailyMode: boolean }>();
const statisticsRows = computed(() => {
  const stats = props.statistics;
  if (!stats.high) return [];
  return [
    { label: "最高", price: stats.high.price, time: stats.high.time },
    { label: "最低", price: stats.low?.price ?? null, time: stats.low?.time ?? null },
  ];
});
</script>
<template>
  <view class="chart-statistics">
    <view class="chart-statistics-row">
      <text class="gold-field-label">区间涨跌</text>
      <view class="chart-statistics-values">
        <text class="chart-statistics-change" :class="homeTrendClass(statistics.change)">
          {{
            statistics.change === null
              ? "—"
              : `${statistics.change >= 0 ? "+" : ""}${formatHomePrice(statistics.change)}`
          }}
        </text>
        <text class="chart-statistics-change" :class="homeTrendClass(statistics.percent)">
          {{
            statistics.percent === null
              ? "—"
              : `${statistics.percent >= 0 ? "+" : ""}${formatHomePrice(statistics.percent)}%`
          }}
        </text>
      </view>
    </view>
    <view v-for="row in statisticsRows" :key="row.label" class="chart-statistics-row">
      <text class="gold-field-label">{{ row.label }}</text>
      <text class="chart-statistics-extreme">
        ¥{{ formatHomePrice(row.price) }}
        <text class="chart-statistics-time">{{ formatHomeStatTime(row.time, dailyMode) }}</text>
      </text>
    </view>
  </view>
</template>
<style scoped>
.chart-statistics {
  margin-top: var(--gold-space-24);
  border-top: var(--gold-border-divider);
  padding-top: var(--gold-space-16);
}

.chart-statistics-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: var(--gold-space-10) 0;
}

.chart-statistics-values {
  display: flex;
  gap: var(--gold-space-20);
}

.chart-statistics-change {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-bold);
}

.chart-statistics-extreme {
  font-size: var(--gold-font-26);
  color: var(--gold-color-text-primary);
  font-weight: var(--gold-weight-semibold);
}

.chart-statistics-time {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
  margin-left: var(--gold-space-12);
  font-weight: var(--gold-weight-normal);
}

.gold-up {
  color: var(--gold-color-up);
}

.gold-down {
  color: var(--gold-color-down);
}
</style>
