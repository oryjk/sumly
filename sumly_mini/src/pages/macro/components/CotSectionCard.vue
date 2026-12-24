<script setup lang="ts">
/**
 * CFTC 黄金期货持仓专题卡（CotSectionCard）。
 * 展示最新净多头手数、折合公吨、周变动、3年拥挤度分档与历史双曲线。
 */
import { computed, ref } from "vue";
import type { MacroGoldCotReport, MacroHistoryRange } from "@/types/macro";
import {
  MACRO_HISTORY_RANGES,
  changeColorToken,
  cotCrowdingBgToken,
  cotCrowdingColorToken,
  cotCrowdingLabel,
  cotDisplayPercentile,
  cotWindowTitle,
  formatContracts,
  formatPercent,
  formatTonnes,
} from "@/utils/macro/presentation";
import {
  buildCotChartSeries,
  formatCotReadout,
  type ChartHorizontalLine,
} from "../helpers";
import MacroLineChart from "./MacroLineChart.vue";

const props = defineProps<{
  cot: MacroGoldCotReport | null;
  range: MacroHistoryRange;
  loading: boolean;
  error: string | null;
}>();

const emit = defineEmits<{
  (e: "retry"): void;
  (e: "select-range", range: MacroHistoryRange): void;
  (e: "open-knowledge", articleId: string): void;
}>();

const selectedDate = ref<string | null>(null);

const cotBundle = computed(() => buildCotChartSeries(props.cot?.points ?? []));
const activePoint = computed(() => {
  if (selectedDate.value && cotBundle.value.byDate[selectedDate.value]) {
    return cotBundle.value.byDate[selectedDate.value];
  }
  return props.cot?.latest ?? props.cot?.points[props.cot.points.length - 1] ?? null;
});
const cotPercentile = computed(() => cotDisplayPercentile(props.cot?.summary));
const cotReadout = computed(() =>
  selectedDate.value ? formatCotReadout(cotBundle.value.byDate[selectedDate.value] ?? null) : "",
);

const zeroRefLine: ChartHorizontalLine[] = [
  { value: 0, color: "rgba(163,163,163,0.5)", axis: "primary" },
];

function handleSelect(payload: { date: string; values: Record<string, number | null> } | null) {
  selectedDate.value = payload?.date ?? null;
}

function handleRangeSelect(next: MacroHistoryRange) {
  selectedDate.value = null;
  emit("select-range", next);
}
</script>

<template>
  <view class="gold-card cot-card">
    <view class="card-header">
      <view class="cot-title-wrap">
        <text class="card-title-gold">CFTC 黄金持仓（COT）</text>
        <view
          class="help-btn"
          hover-class="action-hover"
          @tap="emit('open-knowledge', 'cftc-cot')"
        >
          <text class="help-btn-text">?</text>
        </view>
      </view>
      <text v-if="activePoint" class="card-meta">{{ activePoint.date }}</text>
    </view>

    <view v-if="cot?.summary" class="cot-summary-row">
      <text
        class="crowding-pill"
        :style="{
          color: cotCrowdingColorToken(cot.summary.crowding_level),
          backgroundColor: cotCrowdingBgToken(cot.summary.crowding_level),
        }"
      >
        {{ cotWindowTitle(cot.summary.percentile_window) }}
        {{ cotPercentile !== null ? `${Math.round(cotPercentile)}%` : "—" }} ·
        {{ cotCrowdingLabel(cot.summary.crowding_level) }}
      </text>
      <text class="cot-tonnes">约 {{ formatTonnes(Math.abs(cot.summary.mm_net_tonnes)) }}</text>
    </view>

    <view v-if="cot?.summary && cot.summary.mm_net_change_1w !== null" class="cot-change-row">
      <text class="card-meta">管理基金净多周变动</text>
      <text
        class="cot-change-val"
        :style="{ color: changeColorToken(cot.summary.mm_net_change_1w) }"
      >
        {{ formatContracts(cot.summary.mm_net_change_1w, true) }}
      </text>
    </view>

    <view class="range-bar">
      <view
        v-for="item in MACRO_HISTORY_RANGES"
        :key="item.key"
        class="range-pill"
        :class="{ 'range-pill-active': range === item.key }"
        @tap="handleRangeSelect(item.key)"
      >
        <text class="range-pill-text">{{ item.label }}</text>
      </view>
    </view>

    <view v-if="loading && !activePoint" class="inline-state">
      <text class="state-desc">正在加载 CFTC 持仓周报…</text>
    </view>
    <view v-else-if="error && !activePoint" class="inline-state">
      <text class="state-desc">{{ error }}</text>
      <view class="state-action" @tap="emit('retry')">
        <text class="state-action-text">重试</text>
      </view>
    </view>
    <template v-else-if="activePoint">
      <view class="cot-metrics-grid">
        <view class="metric-cell">
          <text class="metric-label">管理基金净多</text>
          <text class="metric-val" :style="{ color: changeColorToken(activePoint.mm_net) }">
            {{ formatContracts(activePoint.mm_net, true) }}
          </text>
        </view>
        <view class="metric-cell">
          <text class="metric-label">Swap 净头寸</text>
          <text class="metric-val metric-val-sky">
            {{ formatContracts(activePoint.swap_net, true) }}
          </text>
        </view>
        <view class="metric-cell">
          <text class="metric-label">总持仓量</text>
          <text class="metric-val metric-val-accent">
            {{ formatContracts(activePoint.open_interest) }}
          </text>
        </view>
      </view>

      <view class="cot-ratio-row">
        <text class="card-meta">
          净多占比：{{ formatPercent(activePoint.mm_net_ratio_pct) }}
        </text>
        <text v-if="cotReadout" class="chart-readout">{{ cotReadout }}</text>
      </view>

      <MacroLineChart
        canvas-id="macro-cot-history-chart"
        :series="cotBundle.series"
        :height="180"
        primary-axis-kind="contracts"
        :include-zero="true"
        :reference-lines="zeroRefLine"
        empty-text="暂无 CFTC 黄金期货持仓数据"
        @select="handleSelect"
      />

      <text class="card-meta">
        1 手 = 100 盎司 ≈ 3.11 公斤。管理基金净多反映短期多头拥挤度，Swap 为机构对手盘。
      </text>
    </template>
    <view v-else class="inline-state">
      <text class="state-desc">暂无 CFTC 黄金期货持仓数据</text>
    </view>
  </view>
</template>

<style scoped>
.cot-card {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-16);
}

.card-header,
.cot-summary-row,
.cot-change-row,
.cot-ratio-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--gold-space-12);
}

.cot-title-wrap {
  display: flex;
  align-items: center;
  gap: var(--gold-space-10);
}

.card-title-gold {
  font-size: var(--gold-font-30);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-accent);
}

.help-btn {
  width: 40rpx;
  height: 40rpx;
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-surface-elevated);
  border: var(--gold-border-card);
  display: flex;
  align-items: center;
  justify-content: center;
}

.help-btn-text {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-secondary);
}

.action-hover {
  opacity: 0.8;
}

.card-meta {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
  line-height: var(--gold-leading-normal);
}

.crowding-pill {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
  padding: var(--gold-space-6) var(--gold-space-14);
  border-radius: var(--gold-radius-round);
}

.cot-tonnes {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-secondary);
  font-variant-numeric: tabular-nums;
}

.cot-change-val {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-bold);
  font-variant-numeric: tabular-nums;
}

.range-bar {
  display: flex;
  gap: var(--gold-space-10);
}

.range-pill {
  flex: 1;
  display: flex;
  justify-content: center;
  align-items: center;
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  border-radius: var(--gold-radius-round);
  padding: var(--gold-space-10) 0;
}

.range-pill-active {
  background: var(--gold-color-accent);
  border-color: var(--gold-color-accent);
}

.range-pill-text {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-muted);
}

.range-pill-active .range-pill-text {
  color: var(--gold-color-on-accent);
}

.cot-metrics-grid {
  display: flex;
  gap: var(--gold-space-12);
}

.metric-cell {
  flex: 1;
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  border-radius: var(--gold-radius-xs);
  padding: var(--gold-space-14);
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-6);
}

.metric-label {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-muted);
}

.metric-val {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
  font-variant-numeric: tabular-nums;
}

.metric-val-sky {
  color: var(--gold-color-chart-secondary);
}

.metric-val-accent {
  color: var(--gold-color-accent-soft);
}

.chart-readout {
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-accent-soft);
}

.inline-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--gold-space-14);
  padding: var(--gold-space-24);
}

.state-desc {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
  text-align: center;
}

.state-action {
  background: var(--gold-color-accent);
  padding: var(--gold-space-12) var(--gold-space-32);
  border-radius: var(--gold-radius-round);
}

.state-action-text {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-on-accent);
}
</style>
