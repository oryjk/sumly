<script setup lang="ts">
/**
 * Tab 2：美国国债（财政压力与实际利率分档卡、总览指标、多周期美债与利率曲线及核心指标列表）。
 */
import { computed, ref } from "vue";
import type { MacroExtendedRange, MacroTreasuryReport } from "@/types/macro";
import {
  MACRO_EXTENDED_RANGES,
  changeColorToken,
  formatPercent,
  formatTrillionUSD,
  formatValue,
  hasAnyTreasuryData,
} from "@/utils/macro/presentation";
import {
  buildDebtChartSeries,
  buildYieldChartSeries,
  formatDebtReadout,
  formatYieldReadout,
  type ChartHorizontalLine,
} from "../helpers";
import IndicatorRowCard from "./IndicatorRowCard.vue";
import MacroLineChart from "./MacroLineChart.vue";
import TreasuryPressureCard from "./TreasuryPressureCard.vue";

const props = defineProps<{
  report: MacroTreasuryReport | null;
  range: MacroExtendedRange;
  loading: boolean;
  error: string | null;
}>();

const emit = defineEmits<{
  (e: "retry"): void;
  (e: "select-range", range: MacroExtendedRange): void;
  (e: "select-indicator", seriesId: string): void;
  (e: "open-knowledge", articleId: string): void;
}>();

const debtReadout = ref("");
const yieldReadout = ref("");

const hasData = computed(() => hasAnyTreasuryData(props.report));
const debtSeries = computed(() => buildDebtChartSeries(props.report?.debt_series ?? []));
const yieldSeries = computed(() =>
  buildYieldChartSeries(props.report?.real_yield_series ?? [], props.report?.nominal_yield_series ?? []),
);

const zeroRefLine: ChartHorizontalLine[] = [
  { value: 0, color: "rgba(163,163,163,0.5)", label: "0%", axis: "primary" },
];

function handleRangeSelect(next: MacroExtendedRange) {
  debtReadout.value = "";
  yieldReadout.value = "";
  emit("select-range", next);
}

function handleDebtSelect(payload: { date: string; values: Record<string, number | null> } | null) {
  debtReadout.value = payload ? formatDebtReadout(payload.date, payload.values.debt ?? null) : "";
}

function handleYieldSelect(payload: { date: string; values: Record<string, number | null> } | null) {
  yieldReadout.value = payload
    ? formatYieldReadout(payload.date, payload.values.real ?? null, payload.values.nominal ?? null)
    : "";
}
</script>

<template>
  <view class="tab-stack">
    <view v-if="loading && !report" class="gold-card state-card">
      <text class="state-title">正在加载美国国债与利率专题…</text>
    </view>

    <view v-else-if="error && !report" class="gold-card state-card">
      <text class="state-title">美国国债数据加载失败</text>
      <text class="state-desc">{{ error }}</text>
      <view class="state-action" hover-class="action-hover" @tap="emit('retry')">
        <text class="state-action-text">重新加载</text>
      </view>
    </view>

    <template v-else-if="report && hasData">
      <!-- 1. 美债财政压力 5 档卡 + 10Y 实际利率 3 档卡 -->
      <TreasuryPressureCard
        :report="report"
        @open-knowledge="emit('open-knowledge', $event)"
      />

      <!-- 2. 美债核心指标总览卡 -->
      <view class="gold-card section-card">
        <view class="debt-hero">
          <view class="debt-hero-left">
            <text class="card-meta">美国联邦国债总规模</text>
            <text class="debt-total">{{ formatTrillionUSD(report.summary.total_debt_trillion_usd) }}</text>
          </view>
          <view class="debt-hero-right">
            <text class="card-meta">近1年净增</text>
            <text
              class="debt-yoy"
              :style="{ color: changeColorToken(report.summary.debt_change_yoy_trillion) }"
            >
              {{ formatTrillionUSD(report.summary.debt_change_yoy_trillion, true) }}
            </text>
          </view>
        </view>

        <view class="yield-grid">
          <view class="metric-cell">
            <text class="metric-label">2Y 名义利率</text>
            <text class="metric-val">{{ formatPercent(report.summary.yield_2y_nominal_pct) }}</text>
          </view>
          <view class="metric-cell">
            <text class="metric-label">10Y-2Y 利差</text>
            <text
              class="metric-val"
              :style="{ color: changeColorToken(report.summary.spread_10y_2y_pct) }"
            >
              {{ formatPercent(report.summary.spread_10y_2y_pct, true) }}
            </text>
          </view>
          <view class="metric-cell">
            <text class="metric-label">TLT 长债 ETF</text>
            <text class="metric-val">{{ formatValue(report.summary.tlt_price, "usd") }}</text>
          </view>
        </view>

        <view v-if="report.summary.gold_impact_note" class="impact-box">
          <text class="impact-text">{{ report.summary.gold_impact_note }}</text>
        </view>
      </view>

      <!-- 3. 区间选择与历史走势折线图 -->
      <view class="range-bar">
        <view
          v-for="item in MACRO_EXTENDED_RANGES"
          :key="item.key"
          class="range-pill"
          :class="{ 'range-pill-active': range === item.key }"
          @tap="handleRangeSelect(item.key)"
        >
          <text class="range-pill-text">{{ item.label }}</text>
        </view>
      </view>

      <view class="gold-card section-card">
        <view class="card-header">
          <text class="card-title">美债总规模走势（万亿美元）</text>
          <text v-if="debtReadout" class="chart-readout">{{ debtReadout }}</text>
        </view>
        <MacroLineChart
          canvas-id="macro-treasury-debt-chart"
          :series="debtSeries"
          :height="184"
          primary-axis-kind="trillion"
          empty-text="暂无美债总规模历史序列"
          @select="handleDebtSelect"
        />
      </view>

      <view class="gold-card section-card">
        <view class="card-header">
          <text class="card-title">10Y 实际利率 vs 名义利率（%）</text>
          <text v-if="yieldReadout" class="chart-readout">{{ yieldReadout }}</text>
          <view v-else class="legend-row">
            <view class="legend-item">
              <view class="legend-dot legend-dot-gold" />
              <text class="legend-text">实际</text>
            </view>
            <view class="legend-item">
              <view class="legend-dot legend-dot-sky" />
              <text class="legend-text">名义</text>
            </view>
          </view>
        </view>
        <MacroLineChart
          canvas-id="macro-treasury-yield-chart"
          :series="yieldSeries"
          :height="184"
          primary-axis-kind="percent"
          :include-zero="true"
          :reference-lines="zeroRefLine"
          empty-text="暂无 10Y 美债收益率历史数据"
          @select="handleYieldSelect"
        />
      </view>

      <!-- 4. 核心指标卡片列表（点击进入指标详情） -->
      <view v-if="report.cards.length > 0" class="cards-section">
        <text class="cards-heading">美债与长债 ETF 核心指标</text>
        <view class="cards-list">
          <IndicatorRowCard
            v-for="item in report.cards"
            :key="item.series_id"
            :summary="item"
            @select="emit('select-indicator', $event)"
          />
        </view>
      </view>
    </template>

    <view v-else class="gold-card state-card">
      <text class="state-title">美国国债数据正在同步中</text>
      <text class="state-desc">
        待美国财政部与美联储数据同步完成后，将自动展示美债总规模、实际利率与财政压力。
      </text>
      <view class="state-action" hover-class="action-hover" @tap="emit('retry')">
        <text class="state-action-text">刷新看看</text>
      </view>
    </view>
  </view>
</template>

<style scoped>
.tab-stack {
  display: flex;
  flex-direction: column;
}

.section-card {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-16);
}

.card-header,
.debt-hero {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--gold-space-12);
}

.debt-hero-left {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-6);
  flex: 1;
}

.debt-hero-right {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: var(--gold-space-6);
}

.card-title {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
}

.card-meta {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
}

.debt-total {
  font-size: var(--gold-font-44);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-accent);
  font-variant-numeric: tabular-nums;
}

.debt-yoy {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-bold);
  font-variant-numeric: tabular-nums;
}

.yield-grid {
  display: flex;
  gap: var(--gold-space-12);
}

.metric-cell {
  flex: 1;
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  border-radius: var(--gold-radius-xs);
  padding: var(--gold-space-16);
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-6);
}

.metric-label {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-muted);
}

.metric-val {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
  font-variant-numeric: tabular-nums;
}

.impact-box {
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  border-radius: var(--gold-radius-xs);
  padding: var(--gold-space-16);
}

.impact-text {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-primary);
  line-height: var(--gold-leading-relaxed);
}

.range-bar {
  display: flex;
  gap: var(--gold-space-10);
  margin-bottom: var(--gold-component-card-gap);
}

.range-pill {
  flex: 1;
  display: flex;
  justify-content: center;
  align-items: center;
  background: var(--gold-color-surface);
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

.chart-readout {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-accent-soft);
  font-variant-numeric: tabular-nums;
}

.legend-row {
  display: flex;
  align-items: center;
  gap: var(--gold-space-12);
}

.legend-item {
  display: flex;
  align-items: center;
  gap: var(--gold-space-6);
}

.legend-dot {
  width: 12rpx;
  height: 12rpx;
  border-radius: var(--gold-radius-round);
}

.legend-dot-gold {
  background: var(--gold-color-accent);
}

.legend-dot-sky {
  background: var(--gold-color-chart-secondary);
}

.legend-text {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-muted);
}

.cards-section {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-14);
  margin-bottom: var(--gold-space-24);
}

.cards-heading {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
}

.cards-list {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-16);
}

.state-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--gold-space-14);
  padding: var(--gold-space-32);
}

.state-title {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
}

.state-desc {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
  text-align: center;
  line-height: var(--gold-leading-relaxed);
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

.action-hover {
  opacity: 0.8;
}
</style>
