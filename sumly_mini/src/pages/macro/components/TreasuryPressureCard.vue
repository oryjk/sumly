<script setup lang="ts">
/**
 * 美债财政压力 5 档卡与 10Y 实际利率 3 档卡（TreasuryPressureCard）。
 */
import { computed } from "vue";
import type { MacroTreasuryReport } from "@/types/macro";
import {
  buildTreasuryPressureDrivers,
  displayDay,
  fiscalLevelBgToken,
  fiscalLevelColorToken,
  fiscalLevelLabel,
  fiscalLevelNote,
  formatPercent,
  realYieldLevelBgToken,
  realYieldLevelColorToken,
  realYieldLevelLabel,
  realYieldLevelNote,
  resolveTreasuryFiscalScore,
} from "@/utils/macro/presentation";

const props = defineProps<{
  report: MacroTreasuryReport;
}>();

const emit = defineEmits<{
  (e: "open-knowledge", articleId: string): void;
}>();

const fiscalScore = computed(() => resolveTreasuryFiscalScore(props.report));
const fiscalLevel = computed(() => (fiscalScore.value === null ? null : props.report.summary.fiscal_level ?? null));
const fiscalDrivers = computed(() => buildTreasuryPressureDrivers(props.report));
const fiscalBarWidth = computed(() =>
  fiscalScore.value === null ? "0%" : `${Math.max(4, Math.round(fiscalScore.value))}%`,
);
</script>

<template>
  <view class="pressure-stack">
    <!-- 1. 美债财政压力 5 档卡 -->
    <view class="gold-card section-card">
      <view class="card-header">
        <view class="header-left">
          <view class="header-title-row">
            <text class="card-title">美债财政压力表</text>
            <text
              class="tier-pill"
              :style="{
                color: fiscalLevelColorToken(fiscalLevel),
                backgroundColor: fiscalLevelBgToken(fiscalLevel),
              }"
            >
              {{ fiscalLevelLabel(fiscalLevel) }}
            </text>
          </view>
          <text class="card-meta">
            截至 {{ displayDay(report.summary.fiscal_stress_as_of || report.as_of) }} · 综合付息 / 赤字 / 债务率
          </text>
        </view>
        <view
          class="help-btn"
          hover-class="action-hover"
          @tap="emit('open-knowledge', 'us-debt-fiscal')"
        >
          <text class="help-btn-text">?</text>
        </view>
      </view>

      <view class="score-line">
        <text class="score-big">{{ fiscalScore !== null ? fiscalScore.toFixed(1) : "—" }}</text>
        <text class="score-unit">/ 100</text>
      </view>

      <view class="pressure-track">
        <view
          class="pressure-fill"
          :style="{
            width: fiscalBarWidth,
            backgroundColor: fiscalLevelColorToken(fiscalLevel),
          }"
        />
      </view>

      <view class="driver-row">
        <view v-for="driver in fiscalDrivers" :key="driver.id" class="driver-tile">
          <text class="driver-label">{{ driver.title }}</text>
          <text class="driver-val">{{ driver.valueText }}</text>
          <text v-if="driver.asOf" class="driver-date">{{ driver.asOf.slice(0, 7) }}</text>
        </view>
      </view>

      <text class="card-note">{{ fiscalLevelNote(fiscalLevel) }}</text>
    </view>

    <!-- 2. 10Y 实际利率 3 档卡 -->
    <view class="gold-card section-card">
      <view class="card-header">
        <view class="header-left">
          <view class="header-title-row">
            <text class="card-title">10Y 美债实际利率</text>
            <text
              class="tier-pill"
              :style="{
                color: realYieldLevelColorToken(report.summary.real_yield_level),
                backgroundColor: realYieldLevelBgToken(report.summary.real_yield_level),
              }"
            >
              {{ realYieldLevelLabel(report.summary.real_yield_level) }}
            </text>
          </view>
          <text class="card-meta">扣除通胀后的无风险真实收益率 · 黄金持有机会成本锚</text>
        </view>
        <view
          class="help-btn"
          hover-class="action-hover"
          @tap="emit('open-knowledge', 'real-yield-10y')"
        >
          <text class="help-btn-text">?</text>
        </view>
      </view>

      <view class="driver-row">
        <view class="driver-tile">
          <text class="driver-label">10Y 实际利率</text>
          <text class="driver-val driver-val-accent">
            {{ formatPercent(report.summary.yield_10y_real_pct) }}
          </text>
        </view>
        <view class="driver-tile">
          <text class="driver-label">10Y 名义利率</text>
          <text class="driver-val">{{ formatPercent(report.summary.yield_10y_nominal_pct) }}</text>
        </view>
        <view class="driver-tile">
          <text class="driver-label">10Y 通胀预期</text>
          <text class="driver-val">{{ formatPercent(report.summary.breakeven_10y_pct) }}</text>
        </view>
      </view>

      <text class="card-note">
        {{ realYieldLevelNote(report.summary.real_yield_level, report.summary.yield_10y_real_pct) }}
      </text>
    </view>
  </view>
</template>

<style scoped>
.pressure-stack {
  display: flex;
  flex-direction: column;
}

.section-card {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-16);
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--gold-space-12);
}

.header-left {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-6);
  flex: 1;
}

.header-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--gold-space-10);
}

.card-title {
  font-size: var(--gold-font-30);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
}

.card-meta {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
}

.tier-pill {
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-semibold);
  padding: var(--gold-space-4) var(--gold-space-14);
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
  flex-shrink: 0;
}

.help-btn-text {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-secondary);
}

.action-hover {
  opacity: 0.8;
}

.score-line {
  display: flex;
  align-items: baseline;
  gap: var(--gold-space-8);
}

.score-big {
  font-size: var(--gold-font-48);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
  font-variant-numeric: tabular-nums;
}

.score-unit {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-faint);
}

.pressure-track {
  width: 100%;
  height: 12rpx;
  background: var(--gold-color-surface-elevated);
  border-radius: var(--gold-radius-round);
  overflow: hidden;
}

.pressure-fill {
  height: 100%;
  border-radius: var(--gold-radius-round);
}

.driver-row {
  display: flex;
  gap: var(--gold-space-12);
}

.driver-tile {
  flex: 1;
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  border-radius: var(--gold-radius-xs);
  padding: var(--gold-space-16);
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-6);
}

.driver-label {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-muted);
}

.driver-val {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
  font-variant-numeric: tabular-nums;
}

.driver-val-accent {
  color: var(--gold-color-accent-soft);
}

.driver-date {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-faint);
  font-variant-numeric: tabular-nums;
}

.card-note {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
  line-height: var(--gold-leading-relaxed);
}
</style>
