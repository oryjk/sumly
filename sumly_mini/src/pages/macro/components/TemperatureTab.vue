<script setup lang="ts">
/**
 * Tab 1：黄金温度（半圆仪表盘、高波动预警、长期五支柱、短长双周期对照、温度/金价双轴历史图、短期五维明细）。
 */
import { computed, ref } from "vue";
import type {
  MacroHistoryRange,
  MacroTemperatureHistory,
  MacroTemperatureReport,
} from "@/types/macro";
import {
  MACRO_HISTORY_RANGES,
  changeColorToken,
  displayDay,
  dualHorizonSummaryForReport,
  factorDisplayName,
  formatSignedPoints,
  hasAvailableTemperatureData,
  objectiveDisclaimer,
  objectiveVolatilityNote,
  temperatureBgToken,
  temperatureColorToken,
} from "@/utils/macro/presentation";
import {
  buildTemperatureHistoryChartSeries,
  formatTemperatureReadout,
  type ChartHorizontalLine,
} from "../helpers";
import DualHorizonCard from "./DualHorizonCard.vue";
import MacroLineChart from "./MacroLineChart.vue";
import MacroRegimeCard from "./MacroRegimeCard.vue";
import TemperatureDimensionsCard from "./TemperatureDimensionsCard.vue";
import TemperatureGauge from "./TemperatureGauge.vue";

const props = defineProps<{
  report: MacroTemperatureReport | null;
  loading: boolean;
  error: string | null;
  history: MacroTemperatureHistory | null;
  historyRange: MacroHistoryRange;
  loadingHistory: boolean;
  historyError: string | null;
}>();

const emit = defineEmits<{
  (e: "retry-temperature"): void;
  (e: "retry-history"): void;
  (e: "select-range", range: MacroHistoryRange): void;
  (e: "open-knowledge", articleId: string): void;
}>();

const inspectedDate = ref<string | null>(null);

const hasData = computed(() => hasAvailableTemperatureData(props.report));
const dual = computed(() => (props.report ? dualHorizonSummaryForReport(props.report) : null));
const missingFactorNames = computed(() =>
  (props.report?.missing_factors ?? []).map(factorDisplayName).join("、"),
);

const chartBundle = computed(() =>
  buildTemperatureHistoryChartSeries(props.history?.points ?? []),
);

const inspectedReadout = computed(() => {
  if (!inspectedDate.value) return "";
  return formatTemperatureReadout(chartBundle.value.rawByDate[inspectedDate.value] ?? null);
});

const tempRefLines: ChartHorizontalLine[] = [
  { value: 80, color: "rgba(255,93,93,0.45)", label: "80°", axis: "primary" },
  { value: 20, color: "rgba(86,180,233,0.45)", label: "20°", axis: "primary" },
];

function handleChartSelect(payload: { date: string; values: Record<string, number | null> } | null) {
  inspectedDate.value = payload?.date ?? null;
}

function handleSelectRange(range: MacroHistoryRange) {
  inspectedDate.value = null;
  emit("select-range", range);
}
</script>

<template>
  <view class="tab-stack">
    <view v-if="loading && !report" class="gold-card state-card">
      <text class="state-title">正在计算黄金温度与市场状态…</text>
    </view>

    <view v-else-if="error && !report" class="gold-card state-card">
      <text class="state-title">黄金温度加载失败</text>
      <text class="state-desc">{{ error }}</text>
      <view class="state-action" hover-class="action-hover" @tap="emit('retry-temperature')">
        <text class="state-action-text">重新加载</text>
      </view>
    </view>

    <template v-else-if="report && hasData && dual">
      <!-- 1. 黄金温度 Hero 卡 -->
      <view class="gold-card hero-card">
        <view class="hero-top">
          <view class="hero-title-col">
            <view class="hero-title-row">
              <text class="hero-title">黄金短期热度</text>
              <text
                class="hero-tag"
                :style="{
                  color: temperatureColorToken(dual.shortTermLevel),
                  backgroundColor: temperatureBgToken(dual.shortTermLevel),
                }"
              >
                短期 · 交易热度
              </text>
              <view
                class="help-btn"
                hover-class="action-hover"
                @tap="emit('open-knowledge', 'gold-temperature')"
              >
                <text class="help-btn-text">?</text>
              </view>
            </view>
            <text class="hero-meta">
              截至 {{ displayDay(report.as_of) }} · 模型 {{ report.model_version || "v1" }}
            </text>
          </view>
          <text v-if="report.degraded" class="degraded-badge">降级模式</text>
        </view>

        <TemperatureGauge
          :score="report.score"
          :level="dual.shortTermLevel"
          :level-label="dual.shortTermLevelLabel"
        />

        <text class="hero-note">{{ dual.shortTermDetailNote }}</text>

        <view class="delta-row">
          <view class="delta-chip">
            <text class="delta-label">较前1日</text>
            <text class="delta-val" :style="{ color: changeColorToken(report.change_1d) }">
              {{ formatSignedPoints(report.change_1d) }}
            </text>
          </view>
          <view class="delta-chip">
            <text class="delta-label">较前5日</text>
            <text class="delta-val" :style="{ color: changeColorToken(report.change_5d) }">
              {{ formatSignedPoints(report.change_5d) }}
            </text>
          </view>
        </view>

        <view v-if="report.degraded && missingFactorNames" class="missing-box">
          <text class="missing-text">
            当前缺失因子：{{ missingFactorNames }}，已按其余可用维度权重等比归一化计算。
          </text>
        </view>
      </view>

      <!-- 2. 高波动预警卡 -->
      <view v-if="report.volatility_alert" class="alert-card">
        <text class="alert-title">高波动状态提示</text>
        <text class="alert-note">{{ objectiveVolatilityNote(report) }}</text>
      </view>

      <!-- 3. 长期宏观正交五支柱卡 -->
      <MacroRegimeCard :regime="report.macro_regime" :dual="dual" />

      <!-- 4. 短长双周期对比卡 -->
      <DualHorizonCard :dual="dual" :guide="report.action_guide" />

      <!-- 5. 温度与金价双轴历史曲线卡 -->
      <view class="gold-card chart-card">
        <view class="chart-header">
          <text class="section-title">金价 vs 黄金温度</text>
          <text v-if="inspectedReadout" class="chart-readout">{{ inspectedReadout }}</text>
          <view v-else class="legend-row">
            <view class="legend-item">
              <view class="legend-dot legend-dot-gold" />
              <text class="legend-text">国际金价</text>
            </view>
            <view class="legend-item">
              <view class="legend-dot legend-dot-sky" />
              <text class="legend-text">温度(0-100°)</text>
            </view>
          </view>
        </view>

        <view class="range-bar">
          <view
            v-for="item in MACRO_HISTORY_RANGES"
            :key="item.key"
            class="range-pill"
            :class="{ 'range-pill-active': historyRange === item.key }"
            @tap="handleSelectRange(item.key)"
          >
            <text class="range-pill-text">{{ item.label }}</text>
          </view>
        </view>

        <view v-if="loadingHistory && chartBundle.dates.length === 0" class="inline-state">
          <text class="state-desc">正在加载历史温度曲线…</text>
        </view>
        <view v-else-if="historyError && chartBundle.dates.length === 0" class="inline-state">
          <text class="state-desc">{{ historyError }}</text>
          <view class="state-action" @tap="emit('retry-history')">
            <text class="state-action-text">重试</text>
          </view>
        </view>
        <MacroLineChart
          v-else
          canvas-id="macro-temp-history-chart"
          :series="chartBundle.series"
          :height="200"
          primary-axis-kind="score"
          secondary-axis-kind="usd"
          :primary-fixed-range="[0, 100]"
          :reference-lines="tempRefLines"
          empty-text="暂无历史温度曲线数据，待首次回算完成后展示"
          @select="handleChartSelect"
        />

        <text class="chart-caption">虚线标注 20° 极冷 / 80° 极热 · 轻点或滑动图表查看历史读数</text>
      </view>

      <!-- 6. 短期五维温度明细卡 -->
      <TemperatureDimensionsCard :dimensions="report.dimensions" />

      <text class="disclaimer-text">{{ objectiveDisclaimer(report.action_guide) }}</text>
    </template>

    <view v-else class="gold-card state-card">
      <text class="state-title">黄金温度正在初始化同步</text>
      <text class="state-desc">
        后端首次同步宏观与黄金历史数据完成后会自动生成 0~100° 温度读数，当前不展示估算假数据。
      </text>
      <view class="state-action" hover-class="action-hover" @tap="emit('retry-temperature')">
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

.hero-card,
.chart-card {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-16);
}

.hero-top,
.chart-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--gold-space-12);
}

.hero-title-col {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-6);
  flex: 1;
}

.hero-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--gold-space-10);
}

.hero-title,
.section-title {
  font-size: var(--gold-font-30);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
}

.hero-tag {
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-semibold);
  padding: var(--gold-space-4) var(--gold-space-12);
  border-radius: var(--gold-radius-round);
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

.hero-meta,
.chart-caption {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
}

.degraded-badge {
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-temp-warm);
  background: var(--gold-color-warm-bg);
  padding: var(--gold-space-4) var(--gold-space-14);
  border-radius: var(--gold-radius-round);
  flex-shrink: 0;
}

.hero-note {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
  text-align: center;
  line-height: var(--gold-leading-relaxed);
}

.delta-row {
  display: flex;
  gap: var(--gold-space-16);
}

.delta-chip {
  flex: 1;
  display: flex;
  justify-content: center;
  align-items: baseline;
  gap: var(--gold-space-10);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  border-radius: var(--gold-radius-xs);
  padding: var(--gold-space-14) var(--gold-space-16);
}

.delta-label {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-muted);
}

.delta-val {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-bold);
  font-variant-numeric: tabular-nums;
}

.missing-box {
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  border-radius: var(--gold-radius-xs);
  padding: var(--gold-space-16);
}

.missing-text {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-muted);
  line-height: var(--gold-leading-relaxed);
}

.alert-card {
  background: var(--gold-color-up-bg);
  border: var(--gold-border-card);
  border-radius: var(--gold-component-card-radius);
  padding: var(--gold-space-24);
  margin-bottom: var(--gold-component-card-gap);
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-8);
}

.alert-title {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-up);
}

.alert-note {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-primary);
  line-height: var(--gold-leading-relaxed);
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
  gap: var(--gold-space-14);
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

.state-card,
.inline-state {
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

.disclaimer-text {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
  line-height: var(--gold-leading-relaxed);
  padding: 0 var(--gold-space-8) var(--gold-space-24);
}
</style>
