<script setup lang="ts">
/**
 * 宏观指标详情页（普通分包 src/pages/macro/detail.vue）。
 * 展示指标中文名、最新观测值与日期、与黄金关系、白话解读、多周期变化胶囊、
 * 3y/10y/all 历史分位条、多区间历史走势 Canvas 图及同步状态。
 */
import { computed, ref } from "vue";
import { onLoad, onPullDownRefresh } from "@dcloudio/uni-app";
import type {
  MacroExtendedRange,
  MacroIndicatorDetail,
  MacroIndicatorSummary,
} from "@/types/macro";
import { useMacroStore } from "@/stores/macro";
import {
  MACRO_EXTENDED_RANGES,
  changeColorToken,
  changeLabel,
  displayDay,
  displaySyncedAt,
  formatDelta,
  formatValue,
  frequencyLabel,
  goldRelationLabel,
  percentileBadgeText,
  percentileWindowTitle,
  resolveDisplayedChanges,
  resolveDisplayedPercentile,
  sourceLabel,
  syncStatusColorToken,
  syncStatusLabel,
  temperatureColorTokenForScore,
  unitLabel,
} from "@/utils/macro/presentation";
import {
  buildIndicatorDetailSeries,
  computeSeriesMinMax,
  formatDetailReadout,
} from "./helpers";
import MacroLineChart from "./components/MacroLineChart.vue";

const store = useMacroStore();

const seriesId = ref("");
const range = ref<MacroExtendedRange>("5y");
const fallbackSummary = ref<MacroIndicatorSummary | null>(null);
const detail = ref<MacroIndicatorDetail | null>(null);
const loading = ref(false);
const errorMessage = ref<string | null>(null);
const readoutText = ref("");

let requestGen = 0;

const activeMeta = computed(() => detail.value ?? fallbackSummary.value);
const displayTitle = computed(() => activeMeta.value?.name_zh || seriesId.value || "指标详情");
const displayUnit = computed(() => activeMeta.value?.unit ?? "");
const displayGoldRelation = computed(() => activeMeta.value?.gold_relation ?? "");
const displayPlainNote = computed(() => activeMeta.value?.plain_note ?? "");
const displaySource = computed(() => activeMeta.value?.source ?? "");
const displayFrequency = computed(() => activeMeta.value?.frequency ?? "");
const latestValue = computed(() => activeMeta.value?.latest_value ?? null);
const latestDate = computed(() => activeMeta.value?.latest_date ?? null);

const percentileInfo = computed(() =>
  activeMeta.value ? resolveDisplayedPercentile(activeMeta.value) : { value: null, window: "", label: "—" },
);

const changePeriods = computed(() =>
  activeMeta.value ? resolveDisplayedChanges(activeMeta.value) : [],
);

const chartSeries = computed(() => buildIndicatorDetailSeries(detail.value?.observations ?? []));
const minMax = computed(() => computeSeriesMinMax(detail.value?.observations ?? []));

async function loadDetail() {
  const id = seriesId.value.trim();
  if (!id) {
    errorMessage.value = "缺少指标编号";
    return;
  }
  const gen = ++requestGen;
  loading.value = true;
  errorMessage.value = null;
  try {
    const result = await store.fetchIndicatorDetail(id, range.value);
    if (gen !== requestGen) return;
    detail.value = result;
    if (result.name_zh) {
      uni.setNavigationBarTitle({ title: result.name_zh });
    }
  } catch (cause) {
    if (gen !== requestGen) return;
    errorMessage.value = cause instanceof Error && cause.message ? cause.message : "指标详情加载失败";
  } finally {
    if (gen === requestGen) {
      loading.value = false;
    }
  }
}

function handleRangeSelect(next: MacroExtendedRange) {
  if (next === range.value && detail.value) return;
  range.value = next;
  readoutText.value = "";
  void loadDetail();
}

function handleChartSelect(payload: { date: string; values: Record<string, number | null> } | null) {
  readoutText.value = payload
    ? formatDetailReadout(payload.date, payload.values.indicator ?? null, displayUnit.value)
    : "";
}

function percentileBarWidth(val: number): string {
  const clamped = Math.min(Math.max(val, 0), 100);
  return `${Math.max(4, Math.round(clamped))}%`;
}

onLoad((options) => {
  const rawId = options?.series_id ?? options?.seriesId ?? "";
  const decoded = typeof rawId === "string" ? decodeURIComponent(rawId) : "";
  seriesId.value = decoded;
  fallbackSummary.value = store.findCachedIndicatorSummary(decoded);
  if (fallbackSummary.value?.name_zh) {
    uni.setNavigationBarTitle({ title: fallbackSummary.value.name_zh });
  }
  void loadDetail();
});

onPullDownRefresh(() => {
  void loadDetail().finally(() => {
    uni.stopPullDownRefresh();
  });
});
</script>

<template>
  <view class="page-container detail-page">
    <!-- 1. 头部摘要卡 -->
    <view class="gold-card detail-card">
      <view class="header-row">
        <view class="title-col">
          <text class="detail-title">{{ displayTitle }}</text>
          <text class="detail-series-id">{{ seriesId || "—" }}</text>
        </view>
        <text class="relation-pill">{{ goldRelationLabel(displayGoldRelation) }}</text>
      </view>

      <view class="value-row">
        <text class="latest-val">{{ formatValue(latestValue, displayUnit) }}</text>
        <view class="value-right">
          <text class="pct-summary">{{ percentileInfo.label }}</text>
          <text class="date-meta">最新日期 {{ displayDay(latestDate) }}</text>
        </view>
      </view>

      <text v-if="displayPlainNote" class="plain-note">{{ displayPlainNote }}</text>
    </view>

    <!-- 2. 多区间历史走势卡 -->
    <view class="gold-card detail-card">
      <view class="section-header">
        <text class="section-title">历史走势</text>
        <text v-if="readoutText" class="readout-text">{{ readoutText }}</text>
        <text v-else-if="detail && detail.observations.length > 0" class="date-meta">
          {{ detail.observations.length }} 个观测点
        </text>
      </view>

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

      <view v-if="loading && !detail" class="state-box">
        <text class="state-desc">正在加载历史曲线…</text>
      </view>
      <view v-else-if="errorMessage && !detail" class="state-box">
        <text class="state-desc">{{ errorMessage }}</text>
        <view class="retry-btn" @tap="loadDetail">
          <text class="retry-btn-text">重新加载</text>
        </view>
      </view>
      <template v-else>
        <MacroLineChart
          canvas-id="macro-detail-history-chart"
          :series="chartSeries"
          :height="210"
          primary-axis-kind="unit"
          :primary-unit="displayUnit"
          empty-text="当前区间暂无历史观测数据"
          @select="handleChartSelect"
        />

        <view v-if="minMax" class="minmax-row">
          <text class="minmax-up">
            区间最高 {{ formatValue(minMax.max.value, displayUnit) }}
          </text>
          <text class="minmax-down">
            区间最低 {{ formatValue(minMax.min.value, displayUnit) }}
          </text>
        </view>

        <view v-if="errorMessage" class="inline-err">
          <text class="inline-err-text">{{ errorMessage }}</text>
          <text class="inline-retry" @tap="loadDetail">重试</text>
        </view>
      </template>
    </view>

    <!-- 3. 多周期变化胶囊卡 -->
    <view class="gold-card detail-card">
      <text class="section-title">近期变化</text>
      <view v-if="changePeriods.length > 0" class="change-grid">
        <view
          v-for="period in changePeriods"
          :key="period.window"
          class="change-tile"
        >
          <text class="change-label">{{ period.label_zh || changeLabel(period.window) }}</text>
          <text
            class="change-val"
            :style="{ color: changeColorToken(period.value) }"
          >
            {{ formatDelta(period.value, displayUnit) }}
          </text>
        </view>
      </view>
      <text v-else class="date-meta">—</text>
    </view>

    <!-- 4. 多窗口历史分位（3y / 10y / all） -->
    <view class="gold-card detail-card">
      <view class="section-header">
        <text class="section-title">多窗口历史分位</text>
        <text class="date-meta">0% 历史最低 · 100% 历史最高</text>
      </view>

      <view v-if="detail && detail.percentiles.length > 0" class="pct-list">
        <view
          v-for="item in detail.percentiles"
          :key="item.window"
          class="pct-item"
        >
          <view class="pct-top">
            <view class="pct-left">
              <text class="pct-win">{{ percentileWindowTitle(item.window) }}</text>
              <text class="date-meta">({{ item.observation_count }} 点)</text>
            </view>
            <text
              class="pct-badge"
              :style="{ color: temperatureColorTokenForScore(item.percentile) }"
            >
              {{ percentileBadgeText(item.percentile) }}
            </text>
          </view>
          <view class="pct-track">
            <view
              class="pct-fill"
              :style="{
                width: percentileBarWidth(item.percentile),
                backgroundColor: temperatureColorTokenForScore(item.percentile),
              }"
            />
          </view>
        </view>
      </view>
      <text v-else class="date-meta">暂无足够历史样本计算分位数</text>
    </view>

    <!-- 5. 指标档案 -->
    <view class="gold-card detail-card">
      <text class="section-title">指标档案</text>
      <view class="meta-row">
        <text class="meta-label">数据来源</text>
        <text class="meta-val">{{ sourceLabel(displaySource) }}</text>
      </view>
      <view class="meta-row">
        <text class="meta-label">更新频率</text>
        <text class="meta-val">{{ frequencyLabel(displayFrequency) }}</text>
      </view>
      <view class="meta-row">
        <text class="meta-label">计量单位</text>
        <text class="meta-val">{{ unitLabel(displayUnit) }}</text>
      </view>
      <view class="meta-row">
        <text class="meta-label">黄金逻辑</text>
        <text class="meta-val">{{ goldRelationLabel(displayGoldRelation) }}</text>
      </view>
    </view>

    <!-- 6. 同步状态 -->
    <view class="gold-card sync-card">
      <view
        class="sync-dot"
        :style="{ backgroundColor: syncStatusColorToken(detail?.sync_status ?? 'pending') }"
      />
      <view class="sync-col">
        <text class="sync-title">
          同步状态：{{ syncStatusLabel(detail?.sync_status ?? "pending") }}
        </text>
        <text class="date-meta">最近同步：{{ displaySyncedAt(detail?.last_synced_at) }}</text>
      </view>
    </view>
  </view>
</template>

<style scoped>
.detail-page {
  padding-bottom: calc(var(--gold-space-48) + env(safe-area-inset-bottom, 0px));
}

.detail-card {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-16);
}

.header-row,
.value-row,
.section-header,
.minmax-row,
.pct-top,
.meta-row,
.inline-err {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--gold-space-12);
}

.title-col {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-4);
  flex: 1;
}

.detail-title {
  font-size: var(--gold-font-34);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
}

.detail-series-id,
.date-meta {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
  font-variant-numeric: tabular-nums;
}

.relation-pill {
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-accent-soft);
  background: var(--gold-color-accent-bg);
  padding: var(--gold-space-6) var(--gold-space-14);
  border-radius: var(--gold-radius-round);
  flex-shrink: 0;
}

.latest-val {
  font-size: var(--gold-font-48);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-accent);
  font-variant-numeric: tabular-nums;
}

.value-right {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: var(--gold-space-4);
}

.pct-summary {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
}

.plain-note {
  font-size: var(--gold-font-26);
  color: var(--gold-color-text-muted);
  line-height: var(--gold-leading-relaxed);
}

.section-title {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
}

.readout-text {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-accent-soft);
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

.minmax-up {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-up);
  font-variant-numeric: tabular-nums;
}

.minmax-down {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-down);
  font-variant-numeric: tabular-nums;
}

.inline-err-text {
  font-size: var(--gold-font-22);
  color: var(--gold-color-temp-warm);
}

.inline-retry {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-accent);
}

.change-grid {
  display: flex;
  flex-wrap: wrap;
  gap: var(--gold-space-12);
}

.change-tile {
  flex: 1;
  min-width: 140rpx;
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  border-radius: var(--gold-radius-xs);
  padding: var(--gold-space-16);
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-6);
}

.change-label {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-muted);
}

.change-val {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-bold);
  font-variant-numeric: tabular-nums;
}

.pct-list {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-16);
}

.pct-item {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-8);
}

.pct-left {
  display: flex;
  align-items: center;
  gap: var(--gold-space-8);
}

.pct-win {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
}

.pct-badge {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-semibold);
  font-variant-numeric: tabular-nums;
}

.pct-track {
  width: 100%;
  height: 10rpx;
  background: var(--gold-color-surface-elevated);
  border-radius: var(--gold-radius-round);
  overflow: hidden;
}

.pct-fill {
  height: 100%;
  border-radius: var(--gold-radius-round);
}

.meta-label {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
}

.meta-val {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
}

.sync-card {
  display: flex;
  align-items: center;
  gap: var(--gold-space-16);
}

.sync-dot {
  width: 16rpx;
  height: 16rpx;
  border-radius: var(--gold-radius-round);
  flex-shrink: 0;
}

.sync-col {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-4);
}

.sync-title {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
}

.state-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--gold-space-14);
  padding: var(--gold-space-32) 0;
}

.state-desc {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
  text-align: center;
}

.retry-btn {
  background: var(--gold-color-accent);
  padding: var(--gold-space-10) var(--gold-space-28);
  border-radius: var(--gold-radius-round);
}

.retry-btn-text {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-on-accent);
}
</style>
